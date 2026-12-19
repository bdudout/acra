// ─── Enveloppe commune des réponses (lot G5, PUR) ────────────────────────────
// Spec docs/specs/puits-donnees-golden-reporting.md §7.2 : { data, page, taille, total, asOf, qualite, source }.
// `qualite` est null quand le domaine ne porte pas de statut qualité ; `source.edition` désigne l'édition arrêtée
// (RapportEdition) dont proviennent les données, null pour une lecture en direct.
import { estStatutQualite } from '@/lib/qualite-donnee'

export const TAILLE_ENVELOPPE_MAX = 200

/** Ligne de comptage : un objet (n absent = 1) ou un groupe `groupBy` (n = effectif). */
export interface LigneQualiteComptee { statutQualite?: string | null; contestee?: boolean | null; n?: number }
export interface QualiteEnveloppe { brouillon: number; valide: number; valide4yeux: number; contestees: number }

export interface Enveloppe<T> {
  data: T
  page: number
  taille: number
  /** null quand la réponse est tronquée sans total connu (`tronque` vaut alors true). */
  total: number | null
  /** La liste renvoyée n'est pas complète (plafond atteint ou troncature signalée par l'outil). */
  tronque: boolean
  asOf: string
  qualite: QualiteEnveloppe | null
  source: { organisation: string; edition: string | null }
}

/** Répartition par statut qualité ; un statut absent ou inconnu compte comme brouillon ; les contestées à part. */
export function compterQualite(lignes: readonly LigneQualiteComptee[]): QualiteEnveloppe {
  const q: QualiteEnveloppe = { brouillon: 0, valide: 0, valide4yeux: 0, contestees: 0 }
  for (const l of lignes) {
    const n = typeof l.n === 'number' && Number.isFinite(l.n) ? Math.max(0, Math.floor(l.n)) : 1
    const s = estStatutQualite(l.statutQualite) ? l.statutQualite : 'BROUILLON'
    if (s === 'VALIDE_4_YEUX') q.valide4yeux += n
    else if (s === 'VALIDE') q.valide += n
    else q.brouillon += n
    if (l.contestee === true) q.contestees += n
  }
  return q
}

const entier = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) ? Math.floor(v) : null)

export function envelopper<T>(p: {
  data: T
  page?: number
  taille?: number
  total: number | null
  tronque?: boolean
  asOf: Date | string
  lignesQualite?: readonly LigneQualiteComptee[] | null
  organisation: string
  edition?: string | null
}): Enveloppe<T> {
  const total = p.total === null ? null : Math.max(0, entier(p.total) ?? 0)
  const taille = Math.min(TAILLE_ENVELOPPE_MAX, Math.max(1, entier(p.taille) ?? total ?? 1))
  return {
    data: p.data,
    page: Math.max(1, entier(p.page) ?? 1),
    taille,
    total,
    tronque: total === null || p.tronque === true,
    asOf: new Date(p.asOf).toISOString(),
    qualite: p.lignesQualite ? compterQualite(p.lignesQualite) : null,
    source: { organisation: p.organisation, edition: p.edition ?? null },
  }
}

const estObjet = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v)

/** Où lire, dans la réponse d'origine d'un outil list_, la liste, son total et sa troncature (registre domaines.ts). */
export interface ReponseListe {
  /** Clé de la liste renvoyée. */
  liste: string
  /** Clé numérique du total réel (quand l'outil le calcule au-delà de ce qu'il renvoie). */
  total?: string
  /** Clé booléenne signalant une liste tronquée sans total connu. */
  tronque?: string
  /** Plafond fixé par un argument (`limit`…) : atteint, le total réel est inconnu. */
  plafond?: { arg: string; defaut: number; max: number }
}

export interface MetaListe { page: number; taille: number; total: number | null; tronque: boolean }

/**
 * Pagination d'une réponse existante d'outil : `pagination` (paginer) si présente ; sinon les clés désignées par le
 * registre (`r`) ; objet introuvable (`found: false`) → 0, objet unique trouvé → 1. Sans registre : longueur du
 * premier tableau. Total inconnu (troncature signalée ou plafond atteint) → total null, tronque true.
 */
export function metaDepuisCharge(charge: unknown, r?: ReponseListe, args: Record<string, unknown> = {}): MetaListe {
  if (Array.isArray(charge)) return { page: 1, taille: charge.length, total: charge.length, tronque: false }
  if (!estObjet(charge)) return { page: 1, taille: 1, total: 1, tronque: false }
  const pg = charge.pagination
  if (estObjet(pg) && typeof pg.total === 'number') return { page: entier(pg.page) ?? 1, taille: entier(pg.taille) ?? pg.total, total: pg.total, tronque: false }
  if (charge.found === false) return { page: 1, taille: 1, total: 0, tronque: false }
  if (charge.found === true) return { page: 1, taille: 1, total: 1, tronque: false }
  const desigee = r ? charge[r.liste] : undefined
  // Liste désignée : tableau, ou objet de tableaux (ex. exemples par catégorie) → somme des longueurs.
  const groupee = estObjet(desigee) && Object.values(desigee).every(Array.isArray) ? Object.values(desigee).reduce<number>((k, v) => k + (v as unknown[]).length, 0) : null
  const liste = Array.isArray(desigee) ? desigee : groupee === null ? Object.values(charge).find(Array.isArray) : null
  const n = groupee ?? (liste ? liste.length : 1)
  const totalConnu = r?.total && typeof charge[r.total] === 'number' ? (charge[r.total] as number) : null
  const signale = !!r?.tronque && charge[r.tronque] === true
  if (totalConnu !== null) return { page: 1, taille: n, total: totalConnu, tronque: signale || totalConnu > n }
  const plafond = r?.plafond ? Math.min(r.plafond.max, Math.max(1, entier(args[r.plafond.arg]) ?? r.plafond.defaut)) : null
  if (signale || (plafond !== null && n >= plafond)) return { page: 1, taille: n, total: null, tronque: true }
  return { page: 1, taille: n, total: n, tronque: false }
}
