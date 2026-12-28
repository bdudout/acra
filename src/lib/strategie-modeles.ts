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
export interface AxePropose { ordre: number; titre: string; description: string | null; referenceRef: string | null; objectifs: { titre: string }[] }

export const strategieTypes = (locale: Locale): Record<CleModele, StrategieType> => STRATEGIES_TYPES[locale] ?? STRATEGIES_TYPES.fr

export function axesDepuisModele(cle: CleModele, locale: Locale): AxePropose[] {
  return strategieTypes(locale)[cle].axes.map(([titre, description, objectifs], ordre) => ({ ordre, titre, description, referenceRef: null, objectifs: objectifs.map(o => ({ titre: o })) }))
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
