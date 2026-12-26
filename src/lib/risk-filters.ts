// ─── Socle GRC — filtres partagés (cartographie / pilotage / export) ─────────
// Logique PURE de filtrage du registre : une seule définition consommée par la
// cartographie, le pilotage et les exports CSV — garantit que ce qui est affiché
// est exactement ce qui est exporté.

import { classeurParOrganisation, correspondNiveau, cotationRetenue, creerClasseur, niveauxDeRisque, type Classeur, type RisqueDeuxCotations, type ScaleConfig } from './risk-scale'
import { perimetreEntite, resoudreEntite } from './entites-filtre'
import type { EntiteRef } from './entites'
import { isFamilleRisqueTic } from './famille-risque-tic'
import { RISK_PROVENANCES } from './risk-item'

/** Valeur du filtre « famille TIC » pour les risques sans famille renseignée. */
export const FAMILLE_TIC_NON_RENSEIGNEE = 'NONE'

/** Forme minimale d'un risque exposant les champs filtrables (taxonomie, entité, cotation…). */
export interface FilterableRisk extends RisqueDeuxCotations {
  /** Organisation du risque (vues consolidées : son échelle s'applique). */
  organizationId?: string | null
  taxonomieCode: string | null
  processusId: string | null
  entite: string | null
  /** Lien au référentiel des entités (consolidation des entités), s'il existe. */
  entiteId?: string | null
  statut: string
  /** Famille de risque TIC (RiskItem.familleRisqueTic) ; absente/null = non renseignée. */
  familleRisqueTic?: string | null
  /** Origine du risque (RiskItem.provenance : MANUEL, ACRA, INCIDENT, CONTROLE, AUDIT). */
  provenance?: string | null
}

/** Critères de filtre partagés des risques (taxonomie, entité, palier…) pour carto/pilotage/export. */
export interface RiskFilters {
  taxonomieCode?: string | null // '' / null = toutes
  processusId?: string | null
  entite?: string | null
  /** Entité du référentiel : lien du risque, à défaut texte identique ; sous-entités incluses sauf `sousEntites: false`. */
  entiteId?: string | null
  sousEntites?: boolean
  statut?: string | null
  /** Palier de niveau : rang (« 1 » = le plus bas) ou « nonCote » ; anciens mots-clés acceptés (cf. `correspondNiveau`). */
  niveau?: string | null
  /** Famille de risque TIC : code, ou 'NONE' pour « non renseignée ». */
  familleTic?: string | null
  /** Origine du risque (RISK_PROVENANCES). */
  provenance?: string | null
  /** Mode d'évaluation du palier (par défaut 'residual', repli inhérent). */
  mode?: 'inherent' | 'residual'
}

export const EMPTY_FILTERS: RiskFilters = {}

/** Référentiel des entités (texte libre, sous-entités) ; échelle affichée (filtre de niveau) et, en vue consolidée,
 *  classeur de l'organisation de chaque risque. */
export interface FilterContext { entites?: EntiteRef[]; echelle?: Partial<ScaleConfig> | null; classeurDe?: (orgId?: string | null) => Classeur }

/** Vrai si l'entité du risque est dans le périmètre demandé ; sans référentiel : égalité stricte du lien. */
function dansEntite(r: FilterableRisk, f: RiskFilters, ctx: FilterContext | undefined, perimetre?: Set<string>): boolean {
  if (!ctx?.entites?.length) return (r.entiteId ?? '') === f.entiteId
  const e = resoudreEntite(r.entiteId, r.entite, ctx.entites)
  return !!e && (perimetre ?? perimetreEntite(ctx.entites, f.entiteId!, f.sousEntites !== false)).has(e)
}

/** Vrai si le risque satisfait TOUS les critères renseignés (ET logique). */
export function matchesFilters(r: FilterableRisk, f: RiskFilters, ctx?: FilterContext, perimetre?: Set<string>): boolean {
  if (f.entiteId && !dansEntite(r, f, ctx, perimetre)) return false
  if (f.taxonomieCode) { if ((r.taxonomieCode ?? '') !== f.taxonomieCode) return false }
  if (f.processusId) { if ((r.processusId ?? '') !== f.processusId) return false }
  if (f.entite) { if ((r.entite ?? '') !== f.entite) return false }
  if (f.statut) { if (r.statut !== f.statut) return false }
  if (f.familleTic) {
    if (f.familleTic === FAMILLE_TIC_NON_RENSEIGNEE) { if (r.familleRisqueTic) return false }
    else if ((r.familleRisqueTic ?? '') !== f.familleTic) return false
  }
  if (f.provenance) { if ((r.provenance ?? '') !== f.provenance) return false }
  if (f.niveau) {
    const classer = ctx?.classeurDe?.(r.organizationId) ?? creerClasseur(ctx?.echelle)
    if (!correspondNiveau(classer(cotationRetenue(r, f.mode)), f.niveau, niveauxDeRisque(ctx?.echelle).length)) return false
  }
  return true
}

/** Applique les filtres partagés (entité, taxonomie, palier…) à une liste de risques ; cœur de carto/pilotage/export. */
export function applyFilters<T extends FilterableRisk>(risks: T[], f: RiskFilters, ctx?: FilterContext): T[] {
  // Périmètre de l'entité calculé une fois pour toute la liste.
  const perimetre = f.entiteId && ctx?.entites?.length ? perimetreEntite(ctx.entites, f.entiteId, f.sousEntites !== false) : undefined
  // Échelle préparée une fois pour toute la liste.
  const contexte = f.niveau && !ctx?.classeurDe ? { ...ctx, classeurDe: classeurParOrganisation(() => ctx?.echelle) } : ctx
  return risks.filter(r => matchesFilters(r, f, contexte, perimetre))
}

/** Nombre de critères actifs (pour afficher un badge « n filtres »). */
export function activeFilterCount(f: RiskFilters): number {
  return [f.taxonomieCode, f.processusId, f.entite, f.entiteId, f.statut, f.niveau, f.familleTic, f.provenance].filter(Boolean).length
}

/** Normalise des paramètres d'URL en filtres (ignore les valeurs vides). */
export function parseFilters(params: { get(k: string): string | null }): RiskFilters {
  const val = (k: string) => {
    const v = params.get(k)
    return v && v.trim() ? v.trim() : null
  }
  const mode = val('mode')
  const famille = val('familleTic')
  const provenance = val('provenance')
  return {
    taxonomieCode: val('taxonomieCode'),
    processusId: val('processusId'),
    entite: val('entite'),
    entiteId: val('entiteId'),
    sousEntites: val('sousEntites') !== '0',
    statut: val('statut'),
    niveau: val('niveau'),
    familleTic: famille === FAMILLE_TIC_NON_RENSEIGNEE || isFamilleRisqueTic(famille) ? famille : null,
    provenance: (RISK_PROVENANCES as readonly string[]).includes(provenance ?? '') ? provenance : null,
    mode: mode === 'inherent' ? 'inherent' : 'residual',
  }
}

/** Sérialise des filtres en query string (omet les critères vides). */
export function filtersToQuery(f: RiskFilters): string {
  const p = new URLSearchParams()
  if (f.taxonomieCode) p.set('taxonomieCode', f.taxonomieCode)
  if (f.processusId) p.set('processusId', f.processusId)
  if (f.entite) p.set('entite', f.entite)
  if (f.entiteId) { p.set('entiteId', f.entiteId); if (f.sousEntites === false) p.set('sousEntites', '0') }
  if (f.statut) p.set('statut', f.statut)
  if (f.niveau) p.set('niveau', f.niveau)
  if (f.familleTic) p.set('familleTic', f.familleTic)
  if (f.provenance) p.set('provenance', f.provenance)
  if (f.mode === 'inherent') p.set('mode', 'inherent')
  return p.toString()
}

/** Paramètres d'URL appartenant aux filtres (les seuls retirés lors d'une fusion). */
export const FILTER_PARAM_KEYS = ['taxonomieCode', 'processusId', 'entite', 'entiteId', 'sousEntites', 'statut', 'niveau', 'familleTic', 'provenance', 'mode'] as const

/** Fusionne les filtres dans une chaîne de paramètres d'URL : retire les anciens paramètres de filtre, conserve les autres. */
export function fusionnerFiltresDansParams(courants: string, f: RiskFilters): string {
  const p = new URLSearchParams(courants)
  for (const k of FILTER_PARAM_KEYS) p.delete(k)
  new URLSearchParams(filtersToQuery(f)).forEach((v, k) => p.set(k, v))
  return p.toString()
}

/** Valeurs d'entité distinctes présentes dans le registre (pour le sélecteur). */
export function distinctEntites(risks: FilterableRisk[]): string[] {
  return [...new Set(risks.map(r => r.entite).filter((e): e is string => !!e && e.trim() !== ''))].sort((a, b) => a.localeCompare(b))
}
