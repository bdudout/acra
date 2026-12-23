// ─── Transitions de statut d'une analyse (hors circuit d'approbation) ────────
//
// Cycle : EN_COURS → SOUMIS → APPROUVE | REJETE → TERMINE (→ ARCHIVE).
// SOUMIS / APPROUVE / REJETE ne s'obtiennent que par /api/analyses/:id/approbation.
// Le PATCH de l'analyse ne gère que EN_COURS, TERMINE et ARCHIVE, selon ce tableau
// (recette 2026-12-16, KO-2 et KO-4) :
//  - TERMINE seulement depuis APPROUVE : la fin d'atelier ne contourne plus l'approbation
//    (TERMINE fait partie des statuts publiés, lisibles par le RSSI, l'auditeur…) ; réservé à qui peut approuver
//    (BAL-OBS-1 : toute transition depuis APPROUVE l'est, sinon 403 statut_approuvee_reserve) ;
//  - retour EN_COURS depuis APPROUVE (ou TERMINE / ARCHIVE d'une analyse approuvée) = annulation
//    d'approbation, réservée à qui peut approuver (`canApproveAnalyse`) et journalisée ;
//  - retour EN_COURS depuis SOUMIS / REJETE (retrait) et archivage d'une analyse non approuvée : ouverts à l'éditeur,
//    journalisés ;
//  - archivage d'une analyse approuvée (APPROUVE, ou TERMINE approuvée) : réservé à qui peut approuver (ADMIN compris),
//    sinon un simple éditeur la soustrait aux approbateurs (ARCHIVE n'est pas un statut publié ; recette N-1).

import { canApproveAnalyse, canAutoValidateAnalyse, canEditAnalyse, type AnalyseOwnership, type OptionsStructure, type SessionUser, type UserRole } from './permissions'

/** Statuts qu'un PATCH de l'analyse peut demander. */
export const STATUTS_PATCH = ['EN_COURS', 'TERMINE', 'ARCHIVE'] as const

export type AuditTransition = 'ANALYSE_APPROVAL_REVOKED' | 'ANALYSE_STATUS_CHANGED'

export type TransitionStatut =
  | { ok: true; changement: boolean; annuleApprobation: boolean; audit: AuditTransition | null }
  | { ok: false; status: 400 | 403; code: 'statut_transition_interdite' | 'annulation_approbation_reservee' | 'statut_approuvee_reserve' | 'forbidden' }

export interface ContexteTransition {
  /** L'utilisateur peut revenir sur l'approbation (`droitsApprobation().revenir`, sur son rôle effectif). */
  peutApprouver: boolean
  /** L'analyse porte une approbation (utile pour une analyse archivée). */
  approuvee: boolean
}

const INTERDITE = { ok: false, status: 400, code: 'statut_transition_interdite' } as const
const RESERVEE = { ok: false, status: 403, code: 'annulation_approbation_reservee' } as const
/** Code d'erreur (403) : action sur une analyse approuvée réservée à qui peut l'approuver (archivage, nouvelle version). */
export const STATUT_APPROUVEE_RESERVE = 'statut_approuvee_reserve' as const
const RESERVEE_APPROUVEE = { ok: false, status: 403, code: STATUT_APPROUVEE_RESERVE } as const

/** L'analyse porte-t-elle une approbation en vigueur (APPROUVE, ou TERMINE / ARCHIVE issue d'une approbation) ? */
export function estApprouvee(statut: string, approuvee: boolean): boolean {
  return statut === 'APPROUVE' || ((statut === 'TERMINE' || statut === 'ARCHIVE') && approuvee)
}

/** Décide si un PATCH peut faire passer l'analyse du statut `de` au statut `vers`. Fonction pure. */
export function transitionStatutPatch(de: string, vers: string, ctx: ContexteTransition): TransitionStatut {
  if (!(STATUTS_PATCH as readonly string[]).includes(vers)) {
    return de === vers ? { ok: true, changement: false, annuleApprobation: false, audit: null } : INTERDITE
  }
  if (de === vers) return { ok: true, changement: false, annuleApprobation: false, audit: null }

  if (vers === 'TERMINE') {
    if (de !== 'APPROUVE') return INTERDITE
    // BAL-OBS-1 (recette 2026-12-16) : toute transition depuis APPROUVE est réservée à qui peut approuver.
    return ctx.peutApprouver ? { ok: true, changement: true, annuleApprobation: false, audit: 'ANALYSE_STATUS_CHANGED' } : RESERVEE_APPROUVEE
  }
  if (vers === 'ARCHIVE') {
    if (estApprouvee(de, ctx.approuvee) && !ctx.peutApprouver) return RESERVEE_APPROUVEE
    return { ok: true, changement: true, annuleApprobation: false, audit: 'ANALYSE_STATUS_CHANGED' }
  }

  // vers EN_COURS : annulation d'une approbation, ou simple retrait d'une soumission / d'un rejet.
  const annulation = estApprouvee(de, ctx.approuvee)
  if (annulation) {
    return ctx.peutApprouver ? { ok: true, changement: true, annuleApprobation: true, audit: 'ANALYSE_APPROVAL_REVOKED' } : RESERVEE
  }
  return { ok: true, changement: true, annuleApprobation: true, audit: 'ANALYSE_STATUS_CHANGED' }
}

// ─── A7 (arbitrage 1.0.6) : une seule règle « qui a pu approuver » ──────────────────────────────────────
// Avant, la route /approbation décidait sur le rôle (RISK_MANAGER / RSSI sans partage restrictif, ADMIN, plus le
// refus de l'auto-approbation de l'org) mais le PATCH {statut} passait d'abord par `withAccess` en écriture : un
// RISK_MANAGER ou un RSSI sans partage EDITION approuvait, puis recevait 403 `forbidden` pour « Marquer comme
// terminée ». Désormais la route d'approbation, le PATCH, POST /revisions et l'interface lisent `peutApprouverAnalyse`,
// et le PATCH ne réclame le droit d'édition que pour les transitions qui ne relèvent pas de l'approbateur.

/** Options d'organisation utiles à la décision d'approbation (cf. `optionsStructure`). */
export interface OptionsApprobation extends OptionsStructure {
  /** `OrganizationConfig.interdireAutoApprobation` : l'auteur ne peut pas approuver sa propre analyse (hors petite structure). */
  interdireAutoApprobation?: boolean
}

/**
 * L'utilisateur peut-il approuver cette analyse (même règle que POST /approbation {APPROUVER}) ? `canApproveAnalyse`
 * (rôle EFFECTIF), puis refus de l'auto-approbation quand l'organisation l'interdit (hors petite structure). Un ADMIN
 * auteur qui peut s'auto-approuver (option éteinte) est compris : son approbation est journalisée `selfApproval`.
 */
export function peutApprouverAnalyse(user: SessionUser, analyse: AnalyseOwnership, opts: OptionsApprobation = {}): boolean {
  if (!canApproveAnalyse(user, analyse, opts)) return false
  if (analyse.userId === user.id && opts.interdireAutoApprobation && !opts.petiteStructure) return false
  return true
}

// ─── B2 (recette 2026-12-23) : ne pas coincer l'auteur quand personne d'autre ne peut valider ───────────
// Un ADMIN seul dans son organisation validait directement son analyse, puis ne pouvait plus la rouvrir. Règle : tant
// qu'un autre valideur éligible existe, le quatre yeux s'applique en entier ; sinon l'auteur (avec droit d'édition)
// peut revenir sur l'approbation — ce qui la retire, n'en accorde aucune — et l'action est journalisée
// (`sansAutreValideur`). Réglage : les options d'organisation existantes (quatre yeux, petite structure).

/**
 * Un autre membre que `userId` peut-il approuver l'analyse (rôle EFFECTIF, partage restrictif compris) ?
 * Liste vide = organisation illisible : par prudence, on suppose qu'il en existe un.
 */
export function autreValideurEligible(userId: string, analyse: AnalyseOwnership, membres: readonly { userId: string; role: UserRole }[], opts: OptionsApprobation = {}): boolean {
  if (membres.length === 0) return true
  return membres.some(m => m.userId !== userId && peutApprouverAnalyse({ id: m.userId, role: m.role }, analyse, opts))
}

export interface DroitsApprobation {
  /** Approuver une analyse soumise (`peutApprouverAnalyse`, inchangé). */
  approuver: boolean
  /** Valider directement sa propre analyse, sans soumission. */
  autoValider: boolean
  /** Revenir sur une approbation : rouvrir, annuler, nouvelle version, clôturer, archiver. */
  revenir: boolean
  /** `revenir` ne tient qu'à l'absence d'autre valideur : à journaliser. */
  revenirSansAutreValideur: boolean
  /** L'utilisateur est l'auteur et personne d'autre ne peut approuver : à annoncer avant de valider ou de soumettre. */
  sansAutreValideur: boolean
}

/** Décision unique (serveur et interface) sur l'approbation d'une analyse. Pure ; chargement : droits-approbation.server. */
export function droitsApprobation(
  user: SessionUser, analyse: AnalyseOwnership, ctx: { structure: OptionsApprobation; nbMembres: number; autreValideur: boolean },
): DroitsApprobation {
  const approuver = peutApprouverAnalyse(user, analyse, ctx.structure)
  const sansAutreValideur = analyse.userId === user.id && !ctx.autreValideur
  const revenirSansAutreValideur = !approuver && sansAutreValideur && canEditAnalyse(user, analyse)
  return {
    approuver,
    // Un valideur hérité d'une organisation parente n'est pas compté dans `nbMembres` : il ferme aussi l'auto-validation.
    autoValider: canAutoValidateAnalyse(user, analyse, ctx.nbMembres, ctx.structure) && (sansAutreValideur || ctx.structure.petiteStructure === true),
    revenir: approuver || revenirSansAutreValideur,
    revenirSansAutreValideur,
    sansAutreValideur,
  }
}

/** La transition relève-t-elle de l'approbateur (TERMINE, ou archivage / retour EN_COURS d'une analyse approuvée) ? */
export function transitionDApprobateur(de: string, vers: string, approuvee: boolean): boolean {
  if (de === vers) return false
  if (vers === 'TERMINE') return true
  return (vers === 'ARCHIVE' || vers === 'EN_COURS') && estApprouvee(de, approuvee)
}

/**
 * Décision complète d'un PATCH {statut} (A7). Les transitions d'approbateur se décident sur `peutApprouver` seul
 * (`transitionStatutPatch`) ; les autres (retrait d'une soumission, archivage d'une analyse non approuvée, statut
 * inchangé) exigent en plus le droit d'édition (`canEditAnalyse`), sinon 403 `forbidden` comme avant. Fonction pure.
 */
export function decisionStatutPatch(de: string, vers: string, ctx: ContexteTransition & { editable: boolean }): TransitionStatut {
  if (!transitionDApprobateur(de, vers, ctx.approuvee) && !ctx.editable) return { ok: false, status: 403, code: 'forbidden' }
  return transitionStatutPatch(de, vers, ctx)
}

/**
 * « Retirer la soumission » est-il permis (FIN-KO-2, rejeu final 2026-12-16) ? Même règle que le PATCH de l'analyse :
 * droit d'édition (`canEditAnalyse`, ex. partage EDITION d'un RSSI ou d'un RM) ET transition SOUMIS → EN_COURS
 * acceptée par `transitionStatutPatch`. L'interface l'utilise au lieu du seul droit de soumettre.
 */
export function peutRetirerSoumission(statut: string, ctx: ContexteTransition & { editable: boolean }): boolean {
  return statut === 'SOUMIS' && ctx.editable && transitionStatutPatch(statut, 'EN_COURS', ctx).ok
}

/**
 * L'analyse peut-elle être soumise pour approbation ? EN_COURS ou REJETE ; TERMINE seulement si elle n'a
 * jamais été approuvée (analyses passées « Terminée » par l'ancien bouton de fin d'atelier, KO-2).
 */
export function peutSoumettreDepuis(statut: string, approuveLe: Date | string | null | undefined): boolean {
  if (statut === 'EN_COURS' || statut === 'REJETE') return true
  return statut === 'TERMINE' && !approuveLe
}

// ─── Contenu figé par le statut (recette 2026-12-16 : KO-3, KO-7, KO-8) ─────────────────────────────
// SOUMIS : le contenu approuvé doit être celui qui a été soumis → figé pour tous ; le retrait (PATCH statut
// EN_COURS) le rouvre. APPROUVE : figé sauf pour l'ADMIN d'instance (règle historique de la route d'atelier).
// Réouverture = nouvelle version (POST /revisions) : elle repasse EN_COURS ; l'approbation de la version
// précédente reste tracée dans le journal (ANALYSE_APPROVED, ANALYSE_REVISED).

/** Code d'erreur stable (traduit par `t.apiErrors`) quand le statut fige le contenu de l'analyse. */
export type MotifVerrouStatut = 'ANALYSE_SOUMISE' | 'ANALYSE_APPROUVEE'

/** Approbation portée par l'analyse (`approuveLe` renseigné) : distingue une TERMINE / ARCHIVE issue d'une approbation. */
export interface EtatApprobation { approuvee: boolean }

/**
 * Le statut fige-t-il le contenu (ateliers, nom, métadonnées, risques, mesures, imports) ? `roleInstance` = rôle de session.
 * KO-A (recette v2 2026-12-16) : une analyse TERMINE ou ARCHIVE issue d'une approbation reste figée comme APPROUVE ;
 * seule la nouvelle version (POST /revisions, réservée à qui peut approuver) la rouvre.
 */
export function verrouStatut(statut: string, roleInstance: string, etat: EtatApprobation): MotifVerrouStatut | null {
  if (statut === 'SOUMIS') return 'ANALYSE_SOUMISE'
  if (estApprouvee(statut, etat.approuvee) && roleInstance !== 'ADMIN') return 'ANALYSE_APPROUVEE'
  return null
}

/** Champs d'un PATCH qui restent permis sur une analyse figée : le statut (tableau de transitions) et des préférences d'affichage. */
const CHAMPS_HORS_CONTENU = new Set(['statut', 'meteoProjet', 'demarcheFlash'])

/** Un PATCH touche-t-il le contenu d'une analyse figée par son statut ? */
export function patchBloqueParStatut(statut: string, roleInstance: string, body: Record<string, unknown>, etat: EtatApprobation): MotifVerrouStatut | null {
  const motif = verrouStatut(statut, roleInstance, etat)
  if (!motif) return null
  return Object.keys(body).some(k => !CHAMPS_HORS_CONTENU.has(k)) ? motif : null
}

/** Nouvelle version d'une analyse approuvée : champs remis pour une version EN_COURS, modifiable ; null = statut inchangé. */
export function reouvertureNouvelleVersion(statut: string, approuveLe: Date | string | null | undefined) {
  if (!estApprouvee(statut, !!approuveLe)) return null
  return { statut: 'EN_COURS' as const, approbateurId: null, approuveLe: null, commentaireApprobation: null, approbations: [] as never[] }
}

/**
 * Peut-on ouvrir une nouvelle version (POST /revisions, bouton « Nouvelle révision ») ? Sur une analyse approuvée, elle
 * remet l'analyse EN_COURS et efface l'approbation : réservé, comme l'annulation d'approbation, à qui peut approuver
 * (`canApproveAnalyse`, ADMIN compris). Sinon (analyse en cours, rejetée, seulement gelée…) : ouvert aux éditeurs.
 */
export function nouvelleVersionPermise(
  statut: string,
  approuveLe: Date | string | null | undefined,
  ctx: { editable: boolean; peutApprouver: boolean },
): boolean {
  return estApprouvee(statut, !!approuveLe) ? ctx.peutApprouver : ctx.editable
}

/**
 * Affichage des boutons « Nouvelle révision » et « Rouvrir en nouvelle version » (KO-B, recette v2 2026-12-16) : même
 * règle que POST /revisions (`nouvelleVersionPermise`), jamais pendant la soumission. Un auteur non approbateur d'une
 * analyse approuvée ne voit donc pas un bouton qui lui répondrait 403 `statut_approuvee_reserve`.
 */
export function peutOuvrirNouvelleVersion(
  statut: string,
  approuveLe: Date | string | null | undefined,
  ctx: { editable: boolean; peutApprouver: boolean },
): boolean {
  return statut !== 'SOUMIS' && nouvelleVersionPermise(statut, approuveLe, ctx)
}

/**
 * Affichage du bouton « Marquer comme terminée » (A3, A7) : même règle que PATCH /api/analyses/:id {statut:'TERMINE'}
 * — analyse non gelée (sinon 403 ANALYSE_GELEE) et `decisionStatutPatch` (réservée à qui peut approuver, sans exiger
 * de partage d'édition depuis A7 ; sinon 403 statut_approuvee_reserve).
 */
export function peutMarquerTerminee(statut: string, ctx: { editable: boolean; peutApprouver: boolean; gelee: boolean }): boolean {
  if (statut !== 'APPROUVE' || ctx.gelee) return false
  return decisionStatutPatch(statut, 'TERMINE', { peutApprouver: ctx.peutApprouver, editable: ctx.editable, approuvee: true }).ok
}

/**
 * A5 (recette 2026-12-17) : le bouton « Marquer comme terminée » est-il absent du seul fait du gel (risques résiduels
 * acceptés) ? Vrai seulement pour qui le verrait sans le gel : l'interface affiche alors une note explicative à sa place.
 */
export function termineeBloqueeParGel(statut: string, ctx: { editable: boolean; peutApprouver: boolean; gelee: boolean }): boolean {
  return ctx.gelee && peutMarquerTerminee(statut, { ...ctx, gelee: false })
}
