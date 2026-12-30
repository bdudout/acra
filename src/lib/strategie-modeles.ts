// ─── Point de départ d'une stratégie (PUR) ───────────────────────────────────
// Stratégies types livrées (textes d'ACRA, 5 langues) et axes repris d'un référentiel actif de l'organisation : un axe par
// famille, objectifs = exigences sur demande. Tout reste modifiable tant que la stratégie n'est pas validée.
// Testé : strategie-modeles.test.ts.
import type { Locale } from './i18n'
import { CLES_MODELES, type CleModele } from './strategie-modeles-cles'
import { STRATEGIES_TYPES } from './i18n/strategies-types'

export { CLES_MODELES, type CleModele }
export const MAX_AXES_REFERENTIEL = 25
/** Au-delà, reprendre chaque exigence comme objectif rendrait la feuille de route illisible. */
export const MAX_EXIGENCES_OBJECTIFS = 150
const TITRE_MAX = 200

/** [titre, description, objectifs] */
export type AxeType = readonly [string, string, readonly string[]]
export interface StrategieType { nom: string; desc: string; axes: readonly AxeType[] }
export interface AxePropose { ordre: number; titre: string; description: string | null; referenceRef: string | null; objectifs: { titre: string; echeance?: Date | null }[] }

export const strategieTypes = (locale: Locale): Record<CleModele, StrategieType> => STRATEGIES_TYPES[locale] ?? STRATEGIES_TYPES.fr

export function axesDepuisModele(cle: CleModele, locale: Locale): AxePropose[] {
  return strategieTypes(locale)[cle].axes.map(([titre, description, objectifs], ordre) => ({ ordre, titre, description, referenceRef: null, objectifs: objectifs.map(o => ({ titre: o })) }))
}

/**
 * Propose une échéance à chaque objectif d'une stratégie type : fin de trimestre, étalée sur la période (les premiers objectifs
 * de chaque axe d'abord). Période absente ou incohérente : aucune date inventée.
 */
export function echelonnerObjectifs(axes: AxePropose[], debut?: Date | null, fin?: Date | null): (Omit<AxePropose, 'objectifs'> & { objectifs: { titre: string; echeance: Date | null }[] })[] {
  const rang = (d: Date) => d.getUTCFullYear() * 4 + Math.floor(d.getUTCMonth() / 3)
  const datable = !!debut && !!fin && fin >= debut
  const premier = datable ? rang(debut) : 0, nb = datable ? rang(fin) - premier + 1 : 0
  return axes.map((a, i) => ({ ...a, objectifs: a.objectifs.map((o, j) => {
    if (!datable) return { ...o, echeance: null }
    const q = premier + Math.min(nb - 1, Math.floor(((j + (i + 1) / (axes.length + 1)) / a.objectifs.length) * nb))
    const finTrimestre = Date.UTC(Math.floor(q / 4), (q % 4) * 3 + 3, 0)
    return { ...o, echeance: new Date(Math.min(finTrimestre, Date.UTC(fin.getUTCFullYear(), fin.getUTCMonth(), fin.getUTCDate()))) }
  }) }))
}

const borner = (s: string) => (s.length > TITRE_MAX ? `${s.slice(0, TITRE_MAX - 1)}…` : s)

export function axesDepuisReferentiel({ nom, version, exigences, categories, avecExigences }: {
  nom: string; version: string | null
  exigences: readonly { ref: string; nom: string; categorie?: string | null }[]
  categories: Record<string, { label: string }>
  avecExigences: boolean
}): AxePropose[] {
  const source = [nom, version].filter(Boolean).join(' ')
  const familles = new Map<string, typeof exigences[number][]>(Object.keys(categories).map(c => [c, []]))
  for (const e of exigences) { const c = e.categorie?.trim() ?? ''; familles.set(c, [...(familles.get(c) ?? []), e]) }
  const remplies = [...familles].filter(([, l]) => l.length > 0)
  const parFamille = remplies.length <= MAX_AXES_REFERENTIEL && remplies.every(([c]) => c !== '')
  const objectifs = (l: readonly { ref: string; nom: string }[]) =>
    avecExigences && exigences.length <= MAX_EXIGENCES_OBJECTIFS ? l.map(e => ({ titre: borner([e.ref, e.nom].filter(Boolean).join(' — ')) })) : []
  if (!parFamille) return [{ ordre: 0, titre: borner(nom), description: null, referenceRef: borner(source), objectifs: objectifs(exigences) }]
  return remplies.map(([c, l], ordre) => ({ ordre, titre: borner(categories[c]?.label ?? c), description: null, referenceRef: borner(`${source} — ${c}`), objectifs: objectifs(l) }))
}
