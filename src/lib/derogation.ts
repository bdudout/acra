/**
 * derogation.ts — Logique PURE des dérogations (acceptation temporaire d'une
 * non-conformité au socle). Voir docs/derogations-spec.md.
 *
 * Aucune dépendance React/DB/i18n : machine à états du workflow, calcul de l'état
 * effectif (expiration), déclenchement des alertes, validation d'entrée et
 * garde-fous RBAC. Testé dans src/__tests__/unit/lib/derogation.test.ts.
 */
import { isAdminRole, exerceRole, type SessionUser, type OptionsStructure } from '@/lib/permissions'

// Une dérogation cible TOUJOURS une mesure de référentiel (contrôle) OU un risque —
// y compris au niveau organisation (« globale »). Le caractère global se traduit
// par l'absence d'analyse (analyseId null), pas par une portée « socle » abstraite.
export type DerogationPortee = 'CONTROLE' | 'RISQUE'
export const DEROGATION_PORTEES: DerogationPortee[] = ['CONTROLE', 'RISQUE']

/** Statuts persistés (colonne `statut`). Les états d'expiration sont CALCULÉS, pas stockés. */
export type DerogationStatut =
  | 'DEMANDEE'          // en attente d'avis RSSI
  | 'DOUBLE_REGARD'     // RSSI a demandé un second avis (RSSI groupe)
  | 'VALIDATION_METIER' // avis RSSI favorable, en attente de validation métier
  | 'ACTIVE'            // validée par le métier, en cours
  | 'REJETEE'           // refusée pendant la revue
  | 'CLOTUREE'          // clôturée (non-conformité résolue, preuves fournies)
  | 'REVOQUEE'          // révoquée alors qu'elle était active
  | 'RETIREE'           // retirée par le demandeur pendant la revue (conservée pour l'audit)
export const DEROGATION_STATUTS: DerogationStatut[] =
  ['DEMANDEE', 'DOUBLE_REGARD', 'VALIDATION_METIER', 'ACTIVE', 'REJETEE', 'CLOTUREE', 'REVOQUEE', 'RETIREE']

/** État effectif pour l'affichage : les statuts + les états d'expiration dérivés d'ACTIVE. */
export type DerogationEtat = DerogationStatut | 'EXPIRE_BIENTOT' | 'EXPIREE'

const JOUR_MS = 86_400_000

// ─── Dates & expiration ──────────────────────────────────────────────────────

/** Date de fin par défaut = début + durée (jours). */
export function calcDateFin(dateDebut: Date, dureeJours: number): Date {
  return new Date(dateDebut.getTime() + dureeJours * JOUR_MS)
}

/** Date butoir maximale admissible = début + délai max (jours). */
export function dateFinMax(dateDebut: Date, dureeMaxJours: number): Date {
  return calcDateFin(dateDebut, dureeMaxJours)
}

/**
 * Une date de fin dépasse-t-elle le délai maximal autorisé ?
 * Vrai si `dateFin` est strictement au-delà de `dateDebut + dureeMaxJours`.
 * Tolérance d'une journée pour absorber les décalages d'heure/fuseau. Pur, testé.
 */
export function depasseDelaiMax(dateDebut: Date | string, dateFin: Date | string, dureeMaxJours: number): boolean {
  const debut = typeof dateDebut === 'string' ? new Date(dateDebut) : dateDebut
  const fin = typeof dateFin === 'string' ? new Date(dateFin) : dateFin
  if (isNaN(debut.getTime()) || isNaN(fin.getTime()) || !(dureeMaxJours > 0)) return false
  const max = debut.getTime() + dureeMaxJours * JOUR_MS + JOUR_MS // +1 j de tolérance
  return fin.getTime() > max
}

/** Jours (entiers) restants avant `dateFin` ; négatif si déjà dépassée. */
export function joursAvantExpiration(dateFin: Date | string | null | undefined, now: Date = new Date()): number {
  if (!dateFin) return Infinity
  const fin = typeof dateFin === 'string' ? new Date(dateFin) : dateFin
  return Math.ceil((fin.getTime() - now.getTime()) / JOUR_MS)
}

/** Vue minimale d'une dérogation pour calculer son état effectif (statut + dates). */
export interface DerogationEtatSource {
  statut: DerogationStatut
  dateFin?: Date | string | null
}

/**
 * État effectif : pour une dérogation ACTIVE, dérive `EXPIREE` (dépassée) ou
 * `EXPIRE_BIENTOT` (dans la fenêtre d'alerte) ; sinon renvoie le statut brut.
 */
export function etatDerogation(d: DerogationEtatSource, alerteJours: number, now: Date = new Date()): DerogationEtat {
  if (d.statut !== 'ACTIVE') return d.statut
  const j = joursAvantExpiration(d.dateFin ?? null, now)
  if (j === Infinity) return 'ACTIVE'
  if (j < 0) return 'EXPIREE'
  if (j <= alerteJours) return 'EXPIRE_BIENTOT'
  return 'ACTIVE'
}

/** Dérogation enrichie de sa date de dernière alerte, pour décider s'il faut (re)notifier une expiration proche. */
export interface DerogationAlerteSource extends DerogationEtatSource {
  alerteeLe?: Date | string | null
}

/**
 * Vrai si une alerte individuelle d'expiration doit partir : dérogation ACTIVE,
 * jamais encore alertée, et dans la fenêtre d'alerte (ou déjà expirée).
 */
export function needsExpiryAlert(d: DerogationAlerteSource, alerteJours: number, now: Date = new Date()): boolean {
  if (d.statut !== 'ACTIVE' || d.alerteeLe) return false
  return joursAvantExpiration(d.dateFin ?? null, now) <= alerteJours
}

// ─── Digest périodique (crons) ───────────────────────────────────────────────

export interface DigestSource extends DerogationEtatSource {
  id: string
  intitule: string
}
/** Une dérogation dans le digest de notification (identité + échéance). */
export interface DigestItem {
  id: string
  intitule: string
  joursRestants: number
  etat: DerogationEtat
}
/** Digest périodique des dérogations : compteurs par état + items à relancer (expiration proche/dépassée). */
export interface DerogationDigest {
  active: number // ACTIVE non menacée
  expireBientot: number
  expiree: number
  aRisque: DigestItem[] // dérogations EXPIRE_BIENTOT ou EXPIREE, les plus urgentes d'abord
}

/**
 * Synthèse (digest) de l'état des dérogations d'un périmètre, pour l'e-mail
 * périodique. Ne compte que les dérogations ACTIVE (dérivées) ; la liste
 * `aRisque` (bientôt expirées + expirées) est triée du plus urgent (le plus en
 * retard) au moins urgent. Pur, testé.
 */
export function buildDerogationDigest(derogations: DigestSource[], alerteJours: number, now: Date = new Date()): DerogationDigest {
  const digest: DerogationDigest = { active: 0, expireBientot: 0, expiree: 0, aRisque: [] }
  for (const d of derogations) {
    if (d.statut !== 'ACTIVE') continue
    const etat = etatDerogation(d, alerteJours, now)
    if (etat === 'EXPIREE') { digest.expiree++; }
    else if (etat === 'EXPIRE_BIENTOT') { digest.expireBientot++; }
    else { digest.active++; continue }
    digest.aRisque.push({ id: d.id, intitule: d.intitule, joursRestants: joursAvantExpiration(d.dateFin ?? null, now), etat })
  }
  digest.aRisque.sort((a, b) => a.joursRestants - b.joursRestants)
  return digest
}

// ─── Validation d'entrée ─────────────────────────────────────────────────────

export interface DerogationInput {
  portee: string
  referentiel?: string | null
  ref?: string | null
  risqueId?: string | null
  intitule?: string | null
  motif?: string | null
  mesuresCompensatoires?: string | null
}

/** Code d'erreur de validation d'une dérogation (intitulé/motif/mesures compensatoires requis, etc.). */
export type DerogationInputError =
  | 'intitule_requis' | 'motif_requis' | 'mesures_requises'
  | 'portee_invalide' | 'controle_incomplet' | 'risque_manquant'

/** Valide une demande de dérogation AVANT écriture. Renvoie une clé d'erreur ou null. */
export function validateDerogationInput(input: DerogationInput): DerogationInputError | null {
  if (!input.intitule?.trim()) return 'intitule_requis'
  if (!input.motif?.trim()) return 'motif_requis'
  if (!input.mesuresCompensatoires?.trim()) return 'mesures_requises'
  if (!DEROGATION_PORTEES.includes(input.portee as DerogationPortee)) return 'portee_invalide'
  // Toujours une mesure de référentiel (contrôle) OU un risque.
  if (input.portee === 'CONTROLE' && !(input.referentiel?.trim() && input.ref?.trim())) return 'controle_incomplet'
  if (input.portee === 'RISQUE' && !input.risqueId?.trim()) return 'risque_manquant'
  return null
}

// ─── Machine à états (transitions PURES) ─────────────────────────────────────

/**
 * Niveau de workflow (réglage org) :
 *  - AUTONOME    : la dérogation est active dès sa création (startup, self-service) ;
 *  - RSSI        : validation par le RSSI, puis active ;
 *  - RSSI_METIER : validation RSSI puis Direction métier (défaut).
 */
export type DerogationWorkflow = 'AUTONOME' | 'RSSI' | 'RSSI_METIER'
export const DEROGATION_WORKFLOWS: DerogationWorkflow[] = ['AUTONOME', 'RSSI', 'RSSI_METIER']

/** Statut à la création selon le niveau (AUTONOME → active d'emblée, sinon en revue). */
export function statutInitial(workflow: DerogationWorkflow): DerogationStatut {
  return workflow === 'AUTONOME' ? 'ACTIVE' : 'DEMANDEE'
}

/** Après un avis favorable : validation métier si le niveau l'exige, sinon active. */
function statutSiFavorable(workflow: DerogationWorkflow): DerogationStatut {
  return workflow === 'RSSI_METIER' ? 'VALIDATION_METIER' : 'ACTIVE'
}

/**
 * Statut résultant de l'avis RSSI. Défavorable → rejet. Favorable : double regard
 * si demandé ET autorisé par la config ; sinon on suit le niveau (métier ou actif).
 */
export function statutApresAvisRssi(favorable: boolean, demandeDoubleRegard: boolean, workflow: DerogationWorkflow, doubleRegardActif: boolean): DerogationStatut {
  if (!favorable) return 'REJETEE'
  if (demandeDoubleRegard && doubleRegardActif) return 'DOUBLE_REGARD'
  return statutSiFavorable(workflow)
}

/** Statut résultant du double regard (2e RSSI) selon le niveau de workflow. */
export function statutApresDoubleRegard(favorable: boolean, workflow: DerogationWorkflow): DerogationStatut {
  return favorable ? statutSiFavorable(workflow) : 'REJETEE'
}

/** Statuts terminaux (plus aucune transition possible). */
export function estTerminale(statut: DerogationStatut): boolean {
  return statut === 'REJETEE' || statut === 'CLOTUREE' || statut === 'REVOQUEE' || statut === 'RETIREE'
}

/** Entrée d'historique de prolongation (pure). */
export function prolongationEntry(ancienneDateFin: Date | null, nouvelleDateFin: Date, motif: string, parUserId: string, now: Date = new Date()) {
  return {
    ancienneDateFin: ancienneDateFin ? ancienneDateFin.toISOString() : null,
    nouvelleDateFin: nouvelleDateFin.toISOString(),
    motif: motif.trim(),
    par: parUserId,
    le: now.toISOString(),
  }
}

// ─── Garde-fous RBAC (qui peut faire quoi, selon le rôle + l'état) ───────────

export interface DerogationRbacSource {
  statut: DerogationStatut
  demandeurId: string
  avisRssiPar?: string | null
}

/**
 * Avis RSSI : un RSSI, différent du demandeur (quatre-yeux), depuis DEMANDEE. Petite structure :
 * le gestionnaire des risques exerce aussi le rôle RSSI et le demandeur peut rendre l'avis (journalisé).
 */
export function canAvisRssiDerogation(user: SessionUser, d: DerogationRbacSource, opts?: OptionsStructure): boolean {
  return d.statut === 'DEMANDEE' && exerceRole(user.role, 'RSSI', opts) && (!!opts?.petiteStructure || user.id !== d.demandeurId)
}

/** Double regard : un RSSI DIFFÉRENT du premier (et du demandeur), depuis DOUBLE_REGARD. */
export function canDoubleRegardDerogation(user: SessionUser, d: DerogationRbacSource, opts?: OptionsStructure): boolean {
  if (opts?.petiteStructure) return d.statut === 'DOUBLE_REGARD' && exerceRole(user.role, 'RSSI', opts)
  return d.statut === 'DOUBLE_REGARD' && user.role === 'RSSI'
    && user.id !== d.avisRssiPar && user.id !== d.demandeurId
}

/**
 * Validation métier : DIRECTION_METIER (ou admin en secours), depuis VALIDATION_METIER.
 * Le DEMANDEUR ne peut jamais valider sa propre dérogation (séparation des tâches /
 * quatre-yeux, cohérent avec les gardes avis RSSI et double regard — cf. #122).
 */
export function canValiderDerogation(user: SessionUser, d: DerogationRbacSource, opts?: { secondeLigneActive?: boolean }): boolean {
  const base = d.statut === 'VALIDATION_METIER'
    && (user.role === 'DIRECTION_METIER' || isAdminRole(user.role))
  if (!base) return false
  // Mode « ligne unique » (2ᵉ ligne off) : le quatre-yeux (demandeur ≠ valideur)
  // est relâché ; sinon il reste imposé (CWE-863, #122).
  if (opts?.secondeLigneActive === false) return true
  return user.id !== d.demandeurId
}

/** Statuts « en revue » (avant décision finale). */
export const DEROGATION_STATUTS_REVUE: DerogationStatut[] = ['DEMANDEE', 'DOUBLE_REGARD', 'VALIDATION_METIER']

/**
 * La dérogation attend-elle une décision de `user` (avis RSSI, double regard ou validation métier) ? Règle UNIQUE du
 * badge, du registre et de « À traiter » (recette 2026-12-16, C-1) : mêmes gardes que les transitions du PATCH.
 */
export function canTrancherDerogation(user: SessionUser, d: DerogationRbacSource, opts?: { petiteStructure?: boolean; secondeLigneActive?: boolean }): boolean {
  const structure = { petiteStructure: !!opts?.petiteStructure }
  return canAvisRssiDerogation(user, d, structure)
    || canDoubleRegardDerogation(user, d, structure)
    || canValiderDerogation(user, d, { secondeLigneActive: opts?.secondeLigneActive })
}

/**
 * Date de fin à l'activation : l'échéance proposée à la demande (`dateFinDemandee`) est retenue pour une PREMIÈRE
 * activation si elle est future et sous le plafond ; sinon (absente, passée, hors plafond, période déjà ouverte),
 * `now + durée par défaut`.
 */
export function dateFinActivation(p: { dateDebut: Date | null; dateFinDemandee: Date | null }, now: Date, dureeDefautJours: number, dureeMaxJours: number): Date {
  const f = p.dateFinDemandee
  if (!p.dateDebut && f && !isNaN(f.getTime()) && f.getTime() > now.getTime() && !depasseDelaiMax(now, f, dureeMaxJours)) return f
  return calcDateFin(now, dureeDefautJours)
}

/**
 * Modification de la demande par son DEMANDEUR, tant que le RSSI n'a rendu aucun
 * avis (statut DEMANDEE, avisRssiPar vide) : le RSSI juge ainsi toujours la
 * version qu'il a lue.
 */
export function canModifierDerogation(user: SessionUser, d: DerogationRbacSource): boolean {
  return d.statut === 'DEMANDEE' && !d.avisRssiPar && user.id === d.demandeurId
}

/** Retrait de la demande par son DEMANDEUR, à toute étape de revue (statut RETIREE, pas de suppression). */
export function canRetirerDerogation(user: SessionUser, d: DerogationRbacSource): boolean {
  return DEROGATION_STATUTS_REVUE.includes(d.statut) && user.id === d.demandeurId
}

/** Révocation d'une dérogation ACTIVE : RSSI, métier ou admin. */
export function canRevoquerDerogation(user: SessionUser, d: DerogationRbacSource): boolean {
  return d.statut === 'ACTIVE'
    && (user.role === 'RSSI' || user.role === 'DIRECTION_METIER' || isAdminRole(user.role))
}

/**
 * Clôture d'une dérogation ACTIVE (non-conformité résolue, avec preuves) : le
 * porteur (éditeur de l'analyse), le RSSI ou un admin. `peutEditer` = résultat de
 * canEditAnalyse côté appelant (le porteur n'a pas de rôle dédié).
 */
export function canCloturerDerogation(user: SessionUser, d: DerogationRbacSource, peutEditer: boolean): boolean {
  return d.statut === 'ACTIVE' && (peutEditer || user.role === 'RSSI' || isAdminRole(user.role))
}
