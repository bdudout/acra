// ─── Ajustements d'un plan d'action (« compléter » une action) — PUR ─────────
// docs/specs/plan-action-unique.md, R2 (ajustement), R4 (accord du responsable), R5 (référence externe).
// PROPOSE → RETENU | REFUSE (réponse du responsable, refus motivé) ; RETENU ↔ FAIT. Écritures : plan-action-ajustements.server.
// Testé : plan-action-ajustement.test.ts.
import { sanitizeLien, type PlanActionLien } from './plan-action'

export const AJUSTEMENT_STATUTS = ['PROPOSE', 'RETENU', 'FAIT', 'REFUSE'] as const
export type AjustementStatut = (typeof AJUSTEMENT_STATUTS)[number]

const texte = (v: unknown, max: number) => (typeof v === 'string' && v.trim() ? v.trim().slice(0, max) : null)

export interface SaisieAjustement { intitule: string; motif: string | null; echeanceSouhaitee: Date | null; lien: PlanActionLien | null }

/** Valide et normalise la saisie d'un ajustement. */
export function lireSaisieAjustement(brut: unknown): { ok: true; value: SaisieAjustement } | { ok: false; error: 'intitule_requis' | 'date_invalide' | 'lien_invalide' } {
  const o = (brut && typeof brut === 'object' ? brut : {}) as Record<string, unknown>
  const intitule = texte(o.intitule, 200)
  if (!intitule) return { ok: false, error: 'intitule_requis' }
  let echeanceSouhaitee: Date | null = null
  if (o.echeanceSouhaitee != null && o.echeanceSouhaitee !== '') {
    echeanceSouhaitee = typeof o.echeanceSouhaitee === 'string' ? new Date(o.echeanceSouhaitee) : null
    if (!echeanceSouhaitee || Number.isNaN(echeanceSouhaitee.getTime())) return { ok: false, error: 'date_invalide' }
  }
  const lien = o.lien == null ? null : sanitizeLien(o.lien)
  if (o.lien != null && !lien) return { ok: false, error: 'lien_invalide' }
  return { ok: true, value: { intitule, motif: texte(o.motif, 4000), echeanceSouhaitee, lien } }
}

/** Statut à la création : « proposé » seulement si l'organisation demande l'accord et qu'un responsable, autre que le demandeur, est désigné. */
export function statutInitialAjustement(o: { accord: boolean; porteur: string | null; demandeurEstResponsable: boolean }): 'PROPOSE' | 'RETENU' {
  return o.accord && !!o.porteur?.trim() && !o.demandeurEstResponsable ? 'PROPOSE' : 'RETENU'
}

export interface DroitsPlan {
  modifier: boolean; repondre: boolean
  /** Indiquer l'avancement de l'action, sans rien changer d'autre : le responsable désigné, ou qui peut la modifier. */
  avancer: boolean
}
export type DecisionAjustement =
  | { ok: true; statut: AjustementStatut; motifRefus: string | null }
  | { ok: false; status: number; error: string }

/** Changement de statut demandé : transition permise, droit, motif de refus. */
export function decisionAjustement(actuel: string, brut: unknown, droits: Pick<DroitsPlan, 'modifier' | 'repondre'>): DecisionAjustement {
  const o = (brut && typeof brut === 'object' ? brut : {}) as Record<string, unknown>
  const vers = o.statut as AjustementStatut
  if (!AJUSTEMENT_STATUTS.includes(vers)) return { ok: false, status: 400, error: 'statut_invalide' }
  // Droit d'abord : l'état d'un ajustement n'est pas révélé à qui ne peut rien en faire.
  const reponse = vers === 'REFUSE' || (vers === 'RETENU' && actuel !== 'FAIT')
  if (reponse ? !droits.repondre : !droits.repondre && !droits.modifier) return { ok: false, status: 403, error: 'forbidden' }
  const permise = reponse ? actuel === 'PROPOSE' : (actuel === 'RETENU' && vers === 'FAIT') || (actuel === 'FAIT' && vers === 'RETENU')
  if (!permise) return { ok: false, status: 409, error: 'transition_invalide' }
  const motifRefus = vers === 'REFUSE' ? texte(o.motifRefus, 2000) : null
  if (vers === 'REFUSE' && !motifRefus) return { ok: false, status: 400, error: 'motif_refus_requis' }
  return { ok: true, statut: vers, motifRefus }
}

export interface CompteAjustements { total: number; nouveaux: number; proposes: number }

/** Ajustement que le responsable n'a pas encore vu et qui l'attend toujours. */
export const estNouveau = (a: { statut: string; vuLe?: Date | string | null }) => !a.vuLe && (a.statut === 'PROPOSE' || a.statut === 'RETENU')

/** `nouveaux` ne compte que pour le compte désigné comme responsable (`estPorteur`) : un homonyme ou un gestionnaire n'en a pas. */
export function compterAjustements(l: readonly { statut: string; vuLe?: Date | string | null }[] | null | undefined, estPorteur = false): CompteAjustements {
  const a = l ?? []
  return { total: a.length, nouveaux: estPorteur ? a.filter(estNouveau).length : 0, proposes: a.filter(x => x.statut === 'PROPOSE').length }
}

interface LienDate { type: string; targetId: string; ref?: string | null; createdAt?: Date }
interface AjustementLie { statut: string; lienType?: string | null; lienTargetId?: string | null; lienRef?: string | null; createdAt?: Date }

const memeObjet = (l: LienDate, a: AjustementLie) => a.lienType === l.type && a.lienTargetId === l.targetId && (a.lienRef ?? null) === (l.ref ?? null)

/** L'ajustement a-t-il lui-même apporté ce lien ? Les deux sont alors écrits à la même date (même transaction). */
export function lienApportePar(l: LienDate, a: AjustementLie): boolean {
  return memeObjet(l, a) && !!l.createdAt && !!a.createdAt && l.createdAt.getTime() === a.createdAt.getTime()
}

/** Lien apporté par un ajustement encore proposé : l'action ne couvre pas l'objet tant que le responsable n'a pas accepté. */
export function lienEnAttente(l: LienDate, ajustements: readonly AjustementLie[] | null | undefined): boolean {
  const surObjet = (ajustements ?? []).filter(a => memeObjet(l, a))
  return surObjet.some(a => a.statut === 'PROPOSE' && lienApportePar(l, a)) && !surObjet.some(a => a.statut === 'RETENU' || a.statut === 'FAIT')
}

/**
 * Origines NATIVES : liens qu'aucun ajustement n'a apportés. La visibilité et la suppression d'une action en dépendent ;
 * compléter une action ne la cache à personne et ne l'ouvre à personne.
 */
export function liensNatifs<L extends LienDate>(liens: readonly L[] | null | undefined, ajustements: readonly AjustementLie[] | null | undefined): L[] {
  return (liens ?? []).filter(l => !(ajustements ?? []).some(a => lienApportePar(l, a)))
}

/** Action née sur ce seul objet et jamais complétée : « supprimer » depuis l'objet la supprime vraiment ; sinon elle sert ailleurs. */
export function propreAObjet<L>(liens: readonly L[], ajustements: readonly unknown[], surObjet: (l: L) => boolean): boolean {
  return liens.length > 0 && liens.every(surObjet) && !ajustements.length
}

/** Action lisible en entier : née sans origine, ou dont une origine native est lisible. */
export function planLisible<L extends LienDate>(p: { liens?: readonly L[] | null; ajustements?: readonly AjustementLie[] | null }, lisible: (l: L) => boolean): boolean {
  const natifs = liensNatifs(p.liens, p.ajustements)
  return !natifs.length || natifs.some(lisible)
}

/** Objets réellement couverts : sans les liens qui attendent l'accord du responsable. */
export const liensActifs = <L extends LienDate>(liens: readonly L[] | null | undefined, ajustements: readonly AjustementLie[] | null | undefined): L[] =>
  (liens ?? []).filter(l => !lienEnAttente(l, ajustements))

/**
 * Actions qui répondent vraiment à ces objets, chacune avec ses seuls liens retenus vers eux. À lire partout où une action
 * compte ou s'affiche sous un objet : un lien qui attend l'accord du responsable n'y compte pas encore.
 */
export function plansActifsSur<P extends { liens: readonly LienDate[]; ajustements?: readonly AjustementLie[] | null }>(plans: readonly P[], surObjet: (l: P['liens'][number]) => boolean): P[] {
  return plans.flatMap(p => {
    const liens = liensActifs(p.liens, p.ajustements).filter(surObjet)
    return liens.length ? [{ ...p, liens }] : []
  })
}

/** Colonnes d'ajustement nécessaires à ces règles (sélection Prisma). */
export const SELECT_AJUSTEMENT_LIEN = { statut: true, createdAt: true, lienType: true, lienTargetId: true, lienRef: true } as const
/** Liens et ajustements à charger avec une action pour appliquer ces règles. */
export const SELECT_LIENS_PLAN = { liens: { select: { type: true, targetId: true, ref: true, createdAt: true } }, ajustements: { select: SELECT_AJUSTEMENT_LIEN } } as const

export const LIEN_EXTERNE_MAX = 500

/** Lien vers l'outil de projet : https seulement, sans identifiants dans l'adresse ; vide = effacer. */
export function normaliserLienExterne(v: unknown): { ok: true; value: string | null } | { ok: false; error: 'lien_externe_invalide' } {
  const ko = { ok: false, error: 'lien_externe_invalide' } as const
  if (v === null) return { ok: true, value: null }
  if (typeof v !== 'string') return ko
  const s = v.trim()
  if (!s) return { ok: true, value: null }
  if (s.length > LIEN_EXTERNE_MAX || /\s/.test(s)) return ko
  try {
    const u = new URL(s)
    return u.protocol === 'https:' && u.hostname && !u.username && !u.password ? { ok: true, value: s } : ko
  } catch { return ko }
}
