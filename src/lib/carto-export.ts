// ─── Socle GRC — jeu de données d'export de la cartographie ──────────────────
// Construit, à partir des risques filtrés, le modèle commun aux exports XLSX et
// PDF : synthèse, grille de heat map (gravité × vraisemblance) et ventilations.
// Logique PURE (réutilise buildHeatmap/aggregateByDimension), testée.

import { buildHeatmap, aggregateByDimension, CARTO_MAX, type CartoRisk, type CartoMode } from './cartographie'
import { creerClasseur, type CompteNiveau, type ScaleConfig } from './risk-scale'

/** Risque enrichi pour l'export de la cartographie (CartoRisk + statut + provenance). */
export interface CartoExportRisk extends CartoRisk {
  statut: string
  provenance: string
  proprietaire: string | null
  niveauInherent: number | null
  niveauResiduel: number | null
}

/** Grille de heatmap gravité × vraisemblance (comptages par cellule) pour l'export et les cockpits. */
export interface HeatGrid {
  /** Lignes de gravité, de la plus forte (CARTO_MAX) à la plus faible (1). */
  gravites: number[]
  /** Colonnes de vraisemblance, de 1 à CARTO_MAX. */
  vraisemblances: number[]
  /** counts[gravite][vraisemblance] = nombre de risques (0 si cellule vide). */
  counts: Record<number, Record<number, number>>
  /** Couleur (#rrggbb) de CHAQUE cellule selon l'échelle de l'organisation. */
  couleurs: Record<number, Record<number, string>>
}

/** Jeu de données complet d'export de la cartographie (mode, totaux, grille, risques). */
export interface CartoExportData {
  mode: CartoMode
  total: number
  /** Un compteur par palier de l'échelle, du plus bas au plus haut. */
  niveaux: CompteNiveau[]
  nonCotes: number
  grid: HeatGrid
  /** `label` est résolu par l'appelant (libellé traduit de la taxonomie). */
  parCategorie: { key: string; label: string | null; count: number; maxNiveau: number | null }[]
  parProcessus: { key: string; label: string | null; count: number; maxNiveau: number | null }[]
  parEntite: { key: string; label: string | null; count: number; maxNiveau: number | null }[]
}

/**
 * Grille dense (toutes les cellules) à partir de la heat map creuse.
 * Chaque cellule reçoit la couleur de son palier (échelle de l'organisation, défaut livré sinon).
 */
export function buildHeatGrid(risks: CartoRisk[], mode: CartoMode, config?: Partial<ScaleConfig> | null): HeatGrid {
  const heat = buildHeatmap(risks, mode, config)
  const classer = creerClasseur(config)
  // Dimension de la grille FIDÈLE à l'échelle configurée (4 ou 5 niveaux) quand
  // une config est fournie — cohérence avec le registre et la cartographie (qui
  // utilisent buildRiskMatrixModel). Sans config : 5×5 par défaut (rétrocompat).
  const max = config?.nbNiveaux === 4 ? 4 : config?.nbNiveaux === 5 ? 5 : CARTO_MAX
  const gravites = Array.from({ length: max }, (_, i) => max - i)
  const vraisemblances = Array.from({ length: max }, (_, i) => i + 1)
  const counts: Record<number, Record<number, number>> = {}
  const couleurs: Record<number, Record<number, string>> = {}
  for (const g of gravites) {
    counts[g] = {}; couleurs[g] = {}
    for (const v of vraisemblances) {
      counts[g][v] = 0
      couleurs[g][v] = classer({ gravite: g, vraisemblance: v })!.couleur
    }
  }
  for (const cell of heat.cells) {
    // Ignore une cote hors de la grille configurée (données héritées d'une échelle
    // plus large) — évite d'écrire dans une cellule inexistante.
    if (counts[cell.gravite]?.[cell.vraisemblance] === undefined) continue
    counts[cell.gravite][cell.vraisemblance] = cell.risqueIds.length
  }
  return { gravites, vraisemblances, counts, couleurs }
}

/**
 * Modèle complet d'export pour un périmètre de risques déjà filtré.
 * `categorieLabel` (optionnel) résout le libellé traduit d'un code de taxonomie ;
 * sans lui, le code brut est conservé.
 */
export function buildCartoExport(
  risks: CartoExportRisk[],
  mode: CartoMode,
  categorieLabel?: (code: string) => string | null,
  config?: Partial<ScaleConfig> | null,
): CartoExportData {
  const heat = buildHeatmap(risks, mode, config)
  const strip = (b: { key: string; label: string | null; count: number; maxNiveau: number | null }) =>
    ({ key: b.key, label: b.label, count: b.count, maxNiveau: b.maxNiveau })
  return {
    mode,
    total: risks.length,
    niveaux: heat.niveaux,
    nonCotes: heat.totalNonCote,
    grid: buildHeatGrid(risks, mode, config),
    parCategorie: aggregateByDimension(risks, 'taxonomie', mode, config).map(b => ({
      key: b.key,
      label: b.key && categorieLabel ? categorieLabel(b.key) : null,
      count: b.count,
      maxNiveau: b.maxNiveau,
    })),
    parProcessus: aggregateByDimension(risks, 'processus', mode, config).map(strip),
    parEntite: aggregateByDimension(risks, 'entite', mode, config).map(strip),
  }
}
