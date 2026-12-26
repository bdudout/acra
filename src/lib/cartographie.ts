// ─── Socle GRC — M1 Cartographie ─────────────────────────────────────────────
// Agrège les risques du registre canonique (RiskItem) en une cartographie :
//   • une heat map gravité × vraisemblance (position de chaque risque) ;
//   • une ventilation par dimension de la maille (taxonomie / processus / entité).
// Logique PURE et testable — l'UI ne fait que rendre le modèle produit ici.

// Le registre cote sur 1-5 (cf. cleanRiskItem/clamp). Le niveau de chaque risque vient du classement unique
// (lib/risk-scale), avec l'échelle de l'organisation.
import { compterNiveaux, creerClasseur, type CompteNiveau, type NiveauDeRisque, type ScaleConfig } from './risk-scale'

export const CARTO_MAX = 5

/** Mode de cotation affiché : risque inhérent ou résiduel. */
export type CartoMode = 'inherent' | 'residual'
/** Dimension d'agrégation de la cartographie : taxonomie, processus ou entité. */
export type CartoDimension = 'taxonomie' | 'processus' | 'entite'

/** Risque en entrée de la cartographie (cotations inhérentes/résiduelles + dimensions d'agrégation). */
export interface CartoRisk {
  id: string
  intitule: string
  taxonomieCode: string | null
  processusId: string | null
  processusNom: string | null
  entite: string | null
  graviteInherente: number | null
  vraisemblanceInherente: number | null
  graviteResiduelle: number | null
  vraisemblanceResiduelle: number | null
}

// Couple (gravité, vraisemblance) selon le mode ; null si la cotation est incomplète.
// En mode RÉSIDUEL, si le couple résiduel est incomplet, on ancre le risque sur son
// couple INHÉRENT complet (miroir du repli `niveauResiduel ?? niveauInherent` de
// risk-scale `cotationRetenue`) : un risque identifié mais non traité reste placé
// sur la carte à son exposition inhérente au lieu d'être compté « non coté » — la
// heat map, les filtres, le pilotage et l'export s'accordent alors (source unique, #123).
export function coupleFor(r: CartoRisk, mode: CartoMode): { g: number; v: number } | null {
  if (mode === 'residual' && r.graviteResiduelle != null && r.vraisemblanceResiduelle != null) {
    return { g: r.graviteResiduelle, v: r.vraisemblanceResiduelle }
  }
  // Inhérent : mode inhérent, OU résiduel incomplet (repli d'ancrage).
  if (r.graviteInherente == null || r.vraisemblanceInherente == null) return null
  return { g: r.graviteInherente, v: r.vraisemblanceInherente }
}

/** Cellule de la heatmap : couple (gravité, vraisemblance) et les risques qui l'occupent. */
export interface HeatCell {
  gravite: number
  vraisemblance: number
  niveau: number
  palier: NiveauDeRisque
  risqueIds: string[]
}
/** Heatmap complète : cellules non vides (triées) + total coté. */
export interface Heatmap {
  cells: HeatCell[] // uniquement les cellules non vides, triées g asc puis v asc
  totalCote: number
  totalNonCote: number
  /** Un compteur par palier de l'échelle, du plus bas au plus haut. */
  niveaux: CompteNiveau[]
}

// Place chaque risque coté dans sa cellule (gravité × vraisemblance).
export function buildHeatmap(risks: CartoRisk[], mode: CartoMode, config?: Partial<ScaleConfig> | null): Heatmap {
  const classer = creerClasseur(config)
  const map = new Map<string, HeatCell>()
  let totalCote = 0
  let totalNonCote = 0
  const classes: NiveauDeRisque[] = []

  for (const r of risks) {
    const c = coupleFor(r, mode)
    if (!c) { totalNonCote++; continue }
    totalCote++
    const key = `${c.g}:${c.v}`
    let cell = map.get(key)
    if (!cell) {
      const niveau = c.g * c.v
      cell = { gravite: c.g, vraisemblance: c.v, niveau, palier: classer({ score: niveau, gravite: c.g, vraisemblance: c.v })!, risqueIds: [] }
      map.set(key, cell)
    }
    cell.risqueIds.push(r.id)
    classes.push(cell.palier)
  }

  const cells = [...map.values()].sort((a, b) => a.gravite - b.gravite || a.vraisemblance - b.vraisemblance)
  return { cells, totalCote, totalNonCote, niveaux: compterNiveaux(classes, config) }
}

/** Agrégat par dimension : un « seau » (taxonomie/processus/entité) avec ses compteurs de risques. */
export interface CartoBucket {
  key: string // code taxonomie / id processus / libellé entité ; '' = non renseigné
  label: string | null // libellé lisible connu (processusNom) sinon null → résolu par l'UI
  count: number
  cote: number // risques cotés dans le mode courant
  maxNiveau: number | null // niveau max (produit) parmi les risques cotés
  /** Palier le plus élevé parmi les risques cotés. */
  pire: NiveauDeRisque | null
  risqueIds: string[]
}

// Ventile les risques selon une dimension de la maille, triés du plus critique
// (palier, puis maxNiveau décroissants) au moins critique ; le bucket « non renseigné » (key '')
// est toujours renvoyé en dernier.
export function aggregateByDimension(risks: CartoRisk[], dimension: CartoDimension, mode: CartoMode, config?: Partial<ScaleConfig> | null): CartoBucket[] {
  const classer = creerClasseur(config)
  const map = new Map<string, CartoBucket>()

  for (const r of risks) {
    const key = dimension === 'taxonomie' ? (r.taxonomieCode ?? '')
      : dimension === 'processus' ? (r.processusId ?? '')
      : (r.entite ?? '')
    const label = dimension === 'processus' ? (r.processusNom ?? null)
      : dimension === 'entite' ? (r.entite || null)
      : null
    let b = map.get(key)
    if (!b) { b = { key, label, count: 0, cote: 0, maxNiveau: null, pire: null, risqueIds: [] }; map.set(key, b) }
    b.count++
    b.risqueIds.push(r.id)
    const c = coupleFor(r, mode)
    if (c) {
      b.cote++
      const niveau = c.g * c.v
      const palier = classer({ score: niveau, gravite: c.g, vraisemblance: c.v })
      if (b.maxNiveau == null || niveau > b.maxNiveau) b.maxNiveau = niveau
      if (palier && palier.rang > (b.pire?.rang ?? 0)) b.pire = palier
    }
  }

  return [...map.values()].sort((a, b) => {
    if (a.key === '' && b.key !== '') return 1
    if (b.key === '' && a.key !== '') return -1
    return (b.pire?.rang ?? 0) - (a.pire?.rang ?? 0) || (b.maxNiveau ?? -1) - (a.maxNiveau ?? -1) || b.count - a.count
  })
}
