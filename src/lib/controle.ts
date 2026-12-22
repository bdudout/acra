// ─── Module M3 — Contrôle permanent ──────────────────────────────────────────
// Bibliothèque de contrôles rattachés à la maille (risque / processus), exécutés
// périodiquement : la 1ʳᵉ ligne exécute (niveau 1), la 2ᵉ ligne supervise
// (niveau 2). Chaque exécution est CONFORME, en ANOMALIE ou NON_APPLICABLE ;
// le taux de conformité observé alimente l'efficacité du contrôle, qui suggère
// une vraisemblance résiduelle (boucle RCSA). Logique PURE et testée.

import type { AccesResultats } from '@/lib/acces-resultats'

export const CONTROLE_NIVEAUX = ['N1', 'N2'] as const
/** Niveau d'un contrôle permanent : N1 (1ʳᵉ ligne) ou N2 (2ᵉ ligne). */
export type ControleNiveau = (typeof CONTROLE_NIVEAUX)[number]

export const PERIODICITES = ['HEBDOMADAIRE', 'MENSUEL', 'TRIMESTRIEL', 'SEMESTRIEL', 'ANNUEL'] as const
/** Périodicité d'exécution d'un contrôle : hebdomadaire → annuelle. */
export type Periodicite = (typeof PERIODICITES)[number]

export const RESULTATS = ['CONFORME', 'ANOMALIE', 'NON_APPLICABLE'] as const
/** Résultat d'une exécution de contrôle : conforme, anomalie ou non applicable. */
export type Resultat = (typeof RESULTATS)[number]

// ─── Checklist (points à vérifier) ───────────────────────────────────────────
// Un contrôle peut porter une liste de points à vérifier. À l'exécution, chaque
// point est coté OK / KO / NA, et le résultat global se DÉDUIT (anomalie si un KO).
export const CHECKLIST_STATUTS = ['OK', 'KO', 'NA'] as const
/** Statut d'un point de checklist de contrôle : OK, KO ou NA (non applicable). */
export type ChecklistStatut = (typeof CHECKLIST_STATUTS)[number]

/** Résultat d'un point à l'exécution (label dénormalisé → l'historique reste lisible). */
export interface ChecklistResultat {
  label: string
  statut: ChecklistStatut
  commentaire?: string | null
}

const CHECKLIST_MAX = 50

/** Normalise la checklist d'un contrôle : libellés trim, non vides, dédupliqués, plafonnés. */
export function cleanChecklist(v: unknown): string[] {
  if (!Array.isArray(v)) return []
  const out: string[] = []
  const seen = new Set<string>()
  for (const x of v) {
    const label = typeof x === 'string'
      ? x.trim()
      : (x && typeof x === 'object' && typeof (x as { label?: unknown }).label === 'string'
        ? String((x as { label: string }).label).trim() : '')
    if (!label || seen.has(label)) continue
    seen.add(label)
    out.push(label)
    if (out.length >= CHECKLIST_MAX) break
  }
  return out
}

/** Normalise les résultats de checklist d'une exécution (label + statut valides). */
export function cleanChecklistResultats(v: unknown): ChecklistResultat[] {
  if (!Array.isArray(v)) return []
  const out: ChecklistResultat[] = []
  for (const x of v) {
    if (!x || typeof x !== 'object') continue
    const o = x as { label?: unknown; statut?: unknown; commentaire?: unknown }
    const label = typeof o.label === 'string' ? o.label.trim() : ''
    if (!label) continue
    if (!CHECKLIST_STATUTS.includes(o.statut as ChecklistStatut)) continue
    const commentaire = typeof o.commentaire === 'string' && o.commentaire.trim() ? o.commentaire.trim() : null
    out.push({ label, statut: o.statut as ChecklistStatut, commentaire })
    if (out.length >= CHECKLIST_MAX) break
  }
  return out
}

/** Résultat déduit d'une checklist (résultat global + compteurs), pour proposer le résultat d'une exécution. */
export interface DeductionChecklist {
  resultat: Resultat
  anomaliesTrouvees: number
  tailleTestee: number
}

/**
 * Déduit le résultat global d'une exécution à partir des cotations de checklist :
 * ANOMALIE si au moins un KO ; NON_APPLICABLE si aucun point évalué (que des NA) ;
 * sinon CONFORME. `tailleTestee` = points effectivement évalués (OK + KO).
 * Retourne null si la checklist est vide (le résultat est alors saisi manuellement).
 */
export function deduireResultatChecklist(resultats: ChecklistResultat[]): DeductionChecklist | null {
  if (!resultats || resultats.length === 0) return null
  const ko = resultats.filter(r => r.statut === 'KO').length
  const ok = resultats.filter(r => r.statut === 'OK').length
  const resultat: Resultat = ko > 0 ? 'ANOMALIE' : (ok === 0 ? 'NON_APPLICABLE' : 'CONFORME')
  return { resultat, anomaliesTrouvees: ko, tailleTestee: ok + ko }
}

// ─── Filtrage de la bibliothèque (recherche + facettes) ──────────────────────
export interface ControleFiltre {
  q?: string                // texte : intitulé ou responsable
  niveau?: string           // N1 | N2 | '' (tous)
  etat?: string             // A_VENIR | DU | EN_RETARD | '' (tous)
  referentielCode?: string  // code de référentiel | '' (tous)
  actif?: string            // 'true' | 'false' | '' (tous)
}

const sansAccents = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLocaleLowerCase()

/** Filtre (ET logique) une liste de contrôles selon recherche + facettes. Pur, testé. */
export function filtrerControles<T extends {
  intitule: string; responsable: string | null; niveau: string
  etatEcheance: string | null; referentielCode: string | null; actif: boolean
}>(list: T[], f: ControleFiltre): T[] {
  const q = f.q ? sansAccents(f.q.trim()) : ''
  return list.filter(c => {
    if (q && !sansAccents(`${c.intitule} ${c.responsable ?? ''}`).includes(q)) return false
    if (f.niveau && c.niveau !== f.niveau) return false
    if (f.etat && c.etatEcheance !== f.etat) return false
    if (f.referentielCode && c.referentielCode !== f.referentielCode) return false
    if (f.actif === 'true' && !c.actif) return false
    if (f.actif === 'false' && c.actif) return false
    return true
  })
}

/** Nombre d'exécutions attendues par an, par périodicité. */
export const OCCURRENCES_PAR_AN: Record<Periodicite, number> = {
  HEBDOMADAIRE: 52, MENSUEL: 12, TRIMESTRIEL: 4, SEMESTRIEL: 2, ANNUEL: 1,
}

// Périodicités calculées en mois (échéance bornée au dernier jour du mois cible).
// L'hebdomadaire est traité à part, en jours (cf. prochaineEcheance).
const MOIS_PAR_PERIODE: Record<Exclude<Periodicite, 'HEBDOMADAIRE'>, number> = {
  MENSUEL: 1, TRIMESTRIEL: 3, SEMESTRIEL: 6, ANNUEL: 12,
}

// ─── Entrées ─────────────────────────────────────────────────────────────────

export interface ControleInput {
  intitule?: unknown
  description?: unknown
  niveau?: unknown
  periodicite?: unknown
  responsable?: unknown
  riskItemId?: unknown
  processusId?: unknown
  tailleEchantillon?: unknown
  actif?: unknown
  referentielCode?: unknown
  exigenceRefs?: unknown
  checklist?: unknown
  superviseIds?: unknown
}

/** Entrée d'un contrôle normalisée (niveau/périodicité typés, checklist nettoyée), prête pour la persistance. */
export interface CleanControle {
  intitule: string
  description: string | null
  niveau: ControleNiveau
  periodicite: Periodicite
  responsable: string | null
  riskItemId: string | null
  processusId: string | null
  tailleEchantillon: number | null
  actif: boolean
  referentielCode: string | null
  exigenceRefs: string[]
  checklist: string[]
  /** Contrôle du contrôle : identifiants des contrôles (N1) supervisés par ce contrôle (N2). */
  superviseIds: string[]
}

/** Normalise une liste de refs d'exigences : chaînes non vides, dédupliquées. */
export function cleanExigenceRefs(v: unknown): string[] {
  if (!Array.isArray(v)) return []
  const out: string[] = []
  const seen = new Set<string>()
  for (const x of v) {
    if (typeof x !== 'string') continue
    const s = x.trim()
    if (!s || seen.has(s)) continue
    seen.add(s)
    out.push(s)
  }
  return out
}

const txt = (v: unknown): string | null =>
  typeof v === 'string' && v.trim() ? v.trim() : null

/** Renvoie un code d'erreur i18n, ou null si l'entrée est valide. */
export function validateControleInput(body: ControleInput): string | null {
  if (typeof body.intitule !== 'string' || body.intitule.trim() === '') return 'intitule_requis'
  if (body.niveau != null && !CONTROLE_NIVEAUX.includes(body.niveau as ControleNiveau)) return 'niveau_invalide'
  if (body.periodicite != null && !PERIODICITES.includes(body.periodicite as Periodicite)) return 'periodicite_invalide'
  if (body.tailleEchantillon != null && body.tailleEchantillon !== '') {
    const n = Number(body.tailleEchantillon)
    if (!Number.isInteger(n) || n < 1) return 'echantillon_invalide'
  }
  return null
}

/** Normalise l'entrée d'un contrôle (niveau/périodicité typés, textes trim, checklist nettoyée). */
export function cleanControleInput(body: ControleInput): CleanControle {
  const niv = body.niveau as ControleNiveau
  const per = body.periodicite as Periodicite
  return {
    intitule: String(body.intitule).trim(),
    description: txt(body.description),
    niveau: CONTROLE_NIVEAUX.includes(niv) ? niv : 'N1',
    periodicite: PERIODICITES.includes(per) ? per : 'TRIMESTRIEL',
    responsable: txt(body.responsable),
    riskItemId: txt(body.riskItemId),
    processusId: txt(body.processusId),
    tailleEchantillon: body.tailleEchantillon == null || body.tailleEchantillon === ''
      ? null : Math.max(1, Math.round(Number(body.tailleEchantillon))),
    actif: body.actif === undefined ? true : body.actif !== false,
    referentielCode: txt(body.referentielCode),
    exigenceRefs: cleanExigenceRefs(body.exigenceRefs),
    checklist: cleanChecklist(body.checklist),
    superviseIds: cleanExigenceRefs(body.superviseIds),
  }
}

/** Entrée brute (non validée) d'une exécution de contrôle, telle que reçue de l'API. */
export interface ExecutionInput {
  resultat?: unknown
  dateRealisation?: unknown
  constat?: unknown
  tailleTestee?: unknown
  anomaliesTrouvees?: unknown
  independant?: unknown
}

/** Entrée d'une exécution normalisée (résultat typé, date, tailles ≥ 0), prête pour la persistance. */
export interface CleanExecution {
  resultat: Resultat
  dateRealisation: Date
  constat: string | null
  tailleTestee: number | null
  anomaliesTrouvees: number | null
  /** Exécutant indépendant de la 1ʳᵉ ligne (séparation des fonctions, contrôle N2). null = non renseigné. */
  independant: boolean | null
}

function parseDate(v: unknown): Date | null {
  if (v == null || v === '') return null
  const d = new Date(v as string)
  return Number.isNaN(d.getTime()) ? null : d
}

/** Valide l'entrée d'une exécution de contrôle (résultat connu, date valide, tailles ≥ 0) → code d'erreur ou null. */
export function validateExecutionInput(body: ExecutionInput): string | null {
  if (!RESULTATS.includes(body.resultat as Resultat)) return 'resultat_invalide'
  if (body.dateRealisation != null && body.dateRealisation !== '' && parseDate(body.dateRealisation) == null) return 'date_invalide'
  for (const champ of ['tailleTestee', 'anomaliesTrouvees'] as const) {
    const v = body[champ]
    if (v != null && v !== '') {
      const n = Number(v)
      if (!Number.isInteger(n) || n < 0) return 'nombre_invalide'
    }
  }
  const testee = body.tailleTestee == null || body.tailleTestee === '' ? null : Number(body.tailleTestee)
  const anos = body.anomaliesTrouvees == null || body.anomaliesTrouvees === '' ? null : Number(body.anomaliesTrouvees)
  if (testee != null && anos != null && anos > testee) return 'anomalies_superieures'
  // Une anomalie constatée exige un constat écrit (traçabilité pour l'auditeur).
  if (body.resultat === 'ANOMALIE' && !txt(body.constat)) return 'constat_requis'
  return null
}

/** Normalise l'entrée d'une exécution validée (résultat typé, date par défaut = maintenant, tailles arrondies ≥ 0). */
export function cleanExecutionInput(body: ExecutionInput, now: Date = new Date()): CleanExecution {
  return {
    resultat: body.resultat as Resultat,
    dateRealisation: parseDate(body.dateRealisation) ?? now,
    constat: txt(body.constat),
    tailleTestee: body.tailleTestee == null || body.tailleTestee === '' ? null : Math.max(0, Math.round(Number(body.tailleTestee))),
    anomaliesTrouvees: body.anomaliesTrouvees == null || body.anomaliesTrouvees === '' ? null : Math.max(0, Math.round(Number(body.anomaliesTrouvees))),
    independant: typeof body.independant === 'boolean' ? body.independant : null,
  }
}

// ─── Échéancier ──────────────────────────────────────────────────────────────

/** Ajoute `mois` mois à une date en bornant le jour au dernier jour du mois cible. */
function addMonths(d: Date, mois: number): Date {
  const jour = d.getUTCDate()
  const cible = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + mois, 1))
  const dernierJour = new Date(Date.UTC(cible.getUTCFullYear(), cible.getUTCMonth() + 1, 0)).getUTCDate()
  cible.setUTCDate(Math.min(jour, dernierJour))
  return cible
}

/** Ajoute `jours` jours à une date (UTC). */
function addDays(d: Date, jours: number): Date {
  return new Date(d.getTime() + jours * 86_400_000)
}

/**
 * Prochaine échéance d'un contrôle : dernière exécution + une période, ou la
 * date de création + une période si le contrôle n'a jamais été exécuté.
 * L'hebdomadaire avance de 7 jours ; les autres périodicités avancent en mois.
 */
export function prochaineEcheance(periodicite: Periodicite, derniereExecution: Date | string | null, creeLe: Date | string): Date {
  const base = derniereExecution ? new Date(derniereExecution) : new Date(creeLe)
  return periodicite === 'HEBDOMADAIRE' ? addDays(base, 7) : addMonths(base, MOIS_PAR_PERIODE[periodicite])
}

/** État d'échéance d'un contrôle vis-à-vis de sa périodicité : à venir, dû ou en retard. */
export type EtatEcheance = 'A_VENIR' | 'DU' | 'EN_RETARD'

/**
 * État d'échéance : EN_RETARD si dépassée, DU dans les `fenetreJours` qui
 * précèdent (défaut 7), sinon A_VENIR.
 */
export function etatEcheance(echeance: Date | string, now: Date = new Date(), fenetreJours = 7): EtatEcheance {
  const e = new Date(echeance).getTime()
  const t = now.getTime()
  if (e < t) return 'EN_RETARD'
  if (e - t <= fenetreJours * 86_400_000) return 'DU'
  return 'A_VENIR'
}

// ─── Efficacité observée (boucle RCSA) ───────────────────────────────────────

export interface ExecutionLite {
  resultat: string
  dateRealisation: Date | string
}

/** Efficacité agrégée d'un contrôle : conformes/anomalies, taux, et vraisemblance résiduelle suggérée. */
export interface ControleEfficacite {
  /** Exécutions retenues (NON_APPLICABLE exclues du calcul). */
  evaluees: number
  conformes: number
  anomalies: number
  /** Taux de conformité en % entier ; null si aucune exécution évaluable. */
  tauxConformite: number | null
  /** Efficacité qualitative dérivée du taux. */
  efficacite: 'FORTE' | 'MOYENNE' | 'FAIBLE' | null
  /** Vraisemblance résiduelle suggérée (1-5) d'après l'efficacité. */
  vraisemblanceSuggeree: number | null
}

/**
 * Efficacité d'un contrôle d'après ses exécutions. Les NON_APPLICABLE ne
 * comptent pas (le contrôle n'avait pas lieu de s'appliquer).
 * Barème : ≥95 % → FORTE (V1) ; ≥80 % → MOYENNE (V3) ; sinon FAIBLE (V5).
 * SUGGESTION destinée au risk manager, jamais appliquée d'office.
 */
export function evaluerEfficacite(executions: ExecutionLite[]): ControleEfficacite {
  const evaluables = executions.filter(e => e.resultat === 'CONFORME' || e.resultat === 'ANOMALIE')
  const conformes = evaluables.filter(e => e.resultat === 'CONFORME').length
  const anomalies = evaluables.length - conformes
  if (evaluables.length === 0) {
    return { evaluees: 0, conformes: 0, anomalies: 0, tauxConformite: null, efficacite: null, vraisemblanceSuggeree: null }
  }
  const taux = Math.round((conformes / evaluables.length) * 100)
  const efficacite = taux >= 95 ? 'FORTE' as const : taux >= 80 ? 'MOYENNE' as const : 'FAIBLE' as const
  const vraisemblanceSuggeree = efficacite === 'FORTE' ? 1 : efficacite === 'MOYENNE' ? 3 : 5
  return { evaluees: evaluables.length, conformes, anomalies, tauxConformite: taux, efficacite, vraisemblanceSuggeree }
}

/**
 * Même résultat qu'`evaluerEfficacite`, à partir des COMPTES calculés par la base (exécutions évaluées et conformes) :
 * les listes paginées n'ont plus à charger toutes les exécutions de tous les contrôles (mesures de charge du 03/11).
 */
export function efficaciteDepuisComptes(c: { evaluees: number; conformes: number }): ControleEfficacite {
  if (c.evaluees === 0) return { evaluees: 0, conformes: 0, anomalies: 0, tauxConformite: null, efficacite: null, vraisemblanceSuggeree: null }
  const taux = Math.round((c.conformes / c.evaluees) * 100)
  const efficacite = taux >= 95 ? 'FORTE' as const : taux >= 80 ? 'MOYENNE' as const : 'FAIBLE' as const
  return { evaluees: c.evaluees, conformes: c.conformes, anomalies: c.evaluees - c.conformes, tauxConformite: taux, efficacite, vraisemblanceSuggeree: efficacite === 'FORTE' ? 1 : efficacite === 'MOYENNE' ? 3 : 5 }
}

// ─── Efficacité établie (recette n° 36) ───
/** En dessous de 3 exécutions évaluées, l'efficacité n'est qu'indicative (pas de « 0 % · Faible » sur une seule exécution). */
export const SEUIL_EXECUTIONS_EFFICACITE = 3
export const efficaciteEtablie = (eff: Pick<ControleEfficacite, 'evaluees'>): boolean => eff.evaluees >= SEUIL_EXECUTIONS_EFFICACITE

/** Échantillon cumulé des exécutions : éléments testés et anomalies trouvées ; null si aucun échantillon n'a été saisi. */
export function echantillonTeste(executions: { tailleTestee?: number | null; anomaliesTrouvees?: number | null }[]): { testes: number; anomalies: number } | null {
  const avec = executions.filter(e => typeof e.tailleTestee === 'number')
  if (!avec.length) return null
  return { testes: avec.reduce((n, e) => n + (e.tailleTestee ?? 0), 0), anomalies: avec.reduce((n, e) => n + (e.anomaliesTrouvees ?? 0), 0) }
}

/** Libellé tant que l'efficacité n'est pas établie : exécutions, anomalies et, s'il est saisi, l'échantillon testé. */
export function resumeEfficaciteProvisoire(eff: { evaluees: number; anomalies: number; echantillon?: { testes: number; anomalies: number } | null }, g: { executions: string; echantillon: string }): string {
  const base = g.executions.replace('{e}', String(eff.evaluees)).replace('{a}', String(eff.anomalies))
  return eff.echantillon ? `${base} ${g.echantillon.replace('{a}', String(eff.echantillon.anomalies)).replace('{t}', String(eff.echantillon.testes))}` : base
}

/** Intitulé du plan d'action généré automatiquement sur anomalie. */
export function libelleActionAnomalie(intituleControle: string): string {
  return `Traiter l'anomalie : ${intituleControle}`
}

// ─── Visibilité d'un contrôle (liste ET exécution) ───────────────────────────
// Recette 2026-12-16 (rejeu droits, obs. 1) : une seule règle pour GET /api/controles et POST …/executions — la lecture
// globale du dispositif voit tout ; la 1re ligne et la lecture seule ne voient que les contrôles dont elles sont
// responsables (`acces.concerne(responsable)`).

/** Le contrôle est-il visible (donc exécutable, si le rôle le permet) pour cet accès ? */
export function controleVisible(controle: { responsable: string | null }, acces: AccesResultats): boolean {
  return acces.tout || acces.concerne(controle.responsable)
}

/** Filtre une liste de contrôles selon `controleVisible`. */
export function filtrerControlesVisibles<T extends { responsable: string | null }>(liste: T[], acces: AccesResultats): T[] {
  return acces.tout ? liste : liste.filter(c => controleVisible(c, acces))
}
