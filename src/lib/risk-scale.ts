/**
 * risk-scale.ts — Source unique de calcul du niveau de risque (EBIOS RM).
 *
 * Remplace les logiques divergentes qui coexistaient :
 *  - RiskMatrix : moyenne additive (v+g)/2 codée en dur
 *  - trois ou quatre classes à seuils codés en dur (4/6/8/12) selon l'écran
 *  - des seuils et libellés recopiés dans les écrans et les exports
 *
 * Le modèle retenu (conforme à la configuration administrable) :
 *   score = gravité × vraisemblance, puis classement via les seuils de la matrice.
 *
 * Toutes les fonctions sont pures et pilotées par la `ScaleConfig` fournie par
 * l'administrateur (échelles + seuils), avec repli sur les valeurs par défaut.
 */

import {
  buildDefaultConfig,
  DEFAULT_SEUILS_MATRICE,
} from '@/lib/configuration-defaults'

/** Un niveau d'une échelle (gravité/vraisemblance) : rang, libellé, description, couleur. */
export interface EchelleNiveau {
  niveau: number
  label: string
  description?: string
  couleur: string
}

/** Seuil d'un palier de risque : score minimal + libellé/couleur associés. */
export interface Seuil {
  scoreMin: number
  scoreMax: number
  label: string
  couleur: string
}

/** Mode de la matrice des risques : quantitative (score = g × v) ou qualitative (niveau saisi par cellule). */
export type MatriceMode = 'QUANTITATIVE' | 'QUALITATIVE'

/** Niveau attribué manuellement à une case (mode qualitatif). */
export interface QualitativeCell {
  gravite: number
  vraisemblance: number
  seuilLabel: string
}

/** Configuration complète des échelles et de la matrice d'une organisation (niveaux, seuils, mode, couleurs). */
export interface ScaleConfig {
  nbNiveaux: number
  echelleGravite: EchelleNiveau[]
  echelleVraisemblance: EchelleNiveau[]
  seuilsMatrice: Seuil[]
  /** Mode d'évaluation : multiplication (quantitatif) ou matrice définie à la main (qualitatif) */
  matriceMode?: MatriceMode
  /** Niveaux attribués manuellement par case (utilisé si matriceMode=QUALITATIVE) */
  matriceQualitative?: QualitativeCell[] | null
}

/** Score de risque = gravité × vraisemblance (modèle EBIOS RM). */
export function computeRiskScore(gravite: number, vraisemblance: number): number {
  return gravite * vraisemblance
}

// ─── Classement d'un risque : point unique ────────────────────────────────────
// Écrans, filtres, compteurs et exports passent tous par `classerRisque` (ou un classeur réutilisable), avec l'échelle
// de l'organisation du risque. Aucun seuil ni libellé de niveau ailleurs.

/**
 * Teinte d'un palier : clé technique stable (contrats API/MCP, styles), jamais affichée. Le palier le plus haut est
 * « critique », le plus bas « faible », l'avant-dernier « eleve » dès 4 paliers, les autres « modere ».
 */
export type RiskTier = 'faible' | 'modere' | 'eleve' | 'critique'

/** Palier de l'échelle : rang (1 = le plus bas), nombre de paliers, libellé et couleur configurés, teinte. */
export interface NiveauDeRisque { rang: number; total: number; label: string; couleur: string; tier: RiskTier }

/** Cotation d'un risque : score, et couple gravité / vraisemblance quand il est connu (matrice qualitative). */
export interface RisqueCote { score?: number | null; gravite?: number | null; vraisemblance?: number | null }

export type Classeur = (r: RisqueCote) => NiveauDeRisque | null

function teinte(rang: number, total: number): RiskTier {
  if (total === 1) return 'modere'
  if (rang === total) return 'critique'
  if (rang === 1) return 'faible'
  return total >= 4 && rang === total - 1 ? 'eleve' : 'modere'
}

const seuilsTries = (config?: Partial<ScaleConfig> | null): Seuil[] =>
  [...resolveScaleConfig(config).seuilsMatrice].sort((a, b) => a.scoreMin - b.scoreMin)

/** Paliers de l'échelle, du plus bas au plus haut. */
export function niveauxDeRisque(config?: Partial<ScaleConfig> | null): NiveauDeRisque[] {
  return seuilsTries(config).map((s, i, l) => ({ rang: i + 1, total: l.length, label: s.label, couleur: s.couleur, tier: teinte(i + 1, l.length) }))
}

/** Prépare une échelle une fois pour classer beaucoup de risques. */
export function creerClasseur(config?: Partial<ScaleConfig> | null): Classeur {
  const cfg = resolveScaleConfig(config)
  const seuils = seuilsTries(cfg)
  const niveaux = niveauxDeRisque(cfg)
  const cases = new Map<string, number>(cfg.matriceMode === 'QUALITATIVE'
    ? (cfg.matriceQualitative ?? []).map(c => [`${c.gravite}:${c.vraisemblance}`, seuils.findIndex(s => s.label === c.seuilLabel)] as const)
    : [])
  return ({ score, gravite, vraisemblance }) => {
    const manuel = cases.get(`${gravite}:${vraisemblance}`)
    if (manuel != null && manuel >= 0) return niveaux[manuel]
    const n = score ?? (gravite != null && vraisemblance != null ? computeRiskScore(gravite, vraisemblance) : null)
    if (n == null) return null
    // Palier contenant le score ; dans un trou, le palier inférieur ; sous le minimum, le premier.
    let i = seuils.findIndex(s => n >= s.scoreMin && n <= s.scoreMax)
    if (i < 0) i = Math.max(0, seuils.filter(s => s.scoreMin <= n).length - 1)
    return niveaux[i] ?? null
  }
}

/** Palier d'un risque selon l'échelle de son organisation ; null si le risque n'est pas coté. */
export function classerRisque(r: RisqueCote, config?: Partial<ScaleConfig> | null): NiveauDeRisque | null {
  return creerClasseur(config)(r)
}

/** Classeur par organisation (vues consolidées) : chaque échelle est préparée une seule fois. */
export function classeurParOrganisation(echelleDe: (orgId: string | null) => Partial<ScaleConfig> | null | undefined): (orgId?: string | null) => Classeur {
  const memo = new Map<string | null, Classeur>()
  return orgId => {
    const cle = orgId ?? null
    let c = memo.get(cle)
    if (!c) { c = creerClasseur(echelleDe(cle)); memo.set(cle, c) }
    return c
  }
}

/** Risque portant ses deux cotations (registre) ; les couples sont facultatifs mais nécessaires à une matrice qualitative. */
export interface RisqueDeuxCotations {
  niveauInherent: number | null
  niveauResiduel: number | null
  graviteInherente?: number | null
  vraisemblanceInherente?: number | null
  graviteResiduelle?: number | null
  vraisemblanceResiduelle?: number | null
}

/** Cotation retenue pour la posture : la résiduelle si elle existe, sinon l'inhérente ; mode « inherent » : l'inhérente seule. */
export function cotationRetenue(r: RisqueDeuxCotations, mode: 'inherent' | 'residual' = 'residual'): RisqueCote {
  return mode === 'residual' && r.niveauResiduel != null
    ? { score: r.niveauResiduel, gravite: r.graviteResiduelle, vraisemblance: r.vraisemblanceResiduelle }
    : { score: r.niveauInherent, gravite: r.graviteInherente, vraisemblance: r.vraisemblanceInherente }
}

/** Vrai pour les paliers hauts (l'ancien « élevé et plus ») : Majeur et Critique par défaut. */
export function estNiveauHaut(n: NiveauDeRisque | null | undefined): boolean {
  return n?.tier === 'eleve' || n?.tier === 'critique'
}

/** Rang équivalent dans une échelle de `total` paliers (vue consolidée d'échelles différentes) : extrémités conservées. */
export function reporterRang(n: NiveauDeRisque, total: number): number {
  if (n.total === total || n.total <= 1) return Math.min(n.rang, total)
  return Math.round(((n.rang - 1) / (n.total - 1)) * (total - 1)) + 1
}

/** Échelle d'affichage : configuration, ou paliers déjà calculés (transmis par le serveur). */
export type EchelleAffichee = Partial<ScaleConfig> | NiveauDeRisque[] | null | undefined
const paliersDe = (e: EchelleAffichee): NiveauDeRisque[] => (Array.isArray(e) ? e : niveauxDeRisque(e))

export interface CompteNiveau extends NiveauDeRisque { nombre: number }

/** Un compteur par palier de l'échelle affichée, du plus bas au plus haut ; les non cotés (null) sont ignorés. */
export function compterNiveaux(classes: (NiveauDeRisque | null)[], affichage?: EchelleAffichee): CompteNiveau[] {
  const comptes = paliersDe(affichage).map(n => ({ ...n, nombre: 0 }))
  for (const n of classes) { const c = n && comptes[reporterRang(n, comptes.length) - 1]; if (c) c.nombre++ }
  return comptes
}

/**
 * Le risque répond-il au filtre `?niveau=` ? Valeur : rang du palier affiché (« 1 » … « N ») ou « nonCote ».
 * Anciens liens encore acceptés : faible → palier le plus bas ; moyen ou modere → paliers intermédiaires ; eleve →
 * paliers hauts (Majeur et Critique, comme l'ancien « Élevés ») ; critique → palier le plus haut.
 */
export function correspondNiveau(n: NiveauDeRisque | null, valeur: string, total: number): boolean {
  if (valeur === 'nonCote') return n === null
  if (!n) return false
  if (/^\d+$/.test(valeur)) return reporterRang(n, total) === Number(valeur)
  if (valeur === 'eleve') return estNiveauHaut(n)
  return n.tier === (valeur === 'moyen' ? 'modere' : valeur)
}

/** Valeur de `?niveau=` normalisée : rang de l'échelle, ancien mot-clé ou « nonCote » ; '' si inconnue. */
export function lireFiltreNiveau(v: string | null | undefined, total: number): string {
  const n = (v ?? '').trim().toLowerCase()
  if (n === 'noncote') return 'nonCote'
  if (/^\d+$/.test(n)) return Number(n) >= 1 && Number(n) <= total ? String(Number(n)) : ''
  return ['faible', 'moyen', 'modere', 'eleve', 'critique'].includes(n) ? n : ''
}

/** Libellé d'un palier : un libellé livré est traduit (`t.niveauxRisque`), un libellé personnalisé reste tel quel. */
export const traduirePalier = (label: string, trad?: Record<string, string>): string => trad?.[label] ?? label

/** Paliers hauts nommés ensemble : « Majeur / Critique » par défaut. */
export function libelleNiveauxHauts(echelle?: EchelleAffichee, trad?: Record<string, string>): string {
  return paliersDe(echelle).filter(estNiveauHaut).map(n => traduirePalier(n.label, trad)).join(' / ')
}

/** Libellé d'une valeur de `?niveau=` : le palier, ou les paliers réunis par un ancien mot-clé (« eleve » → « Majeur / Critique »). */
export function libelleFiltreNiveau(valeur: string, echelle?: EchelleAffichee, trad?: Record<string, string>): string {
  const paliers = paliersDe(echelle)
  return paliers.filter(n => correspondNiveau(n, valeur, paliers.length)).map(n => traduirePalier(n.label, trad)).join(' / ')
}

/** Seuil (bornes, libellé, couleur) d'un couple gravité × vraisemblance ; jamais null. */
export function getRiskLevel(gravite: number, vraisemblance: number, config?: Partial<ScaleConfig> | null): Seuil {
  return seuilsTries(config)[classerRisque({ gravite, vraisemblance }, config)!.rang - 1]
}

/** Complète une config partielle/absente avec les valeurs par défaut. */
export function resolveScaleConfig(config?: Partial<ScaleConfig> | null): ScaleConfig {
  const nbNiveaux = config?.nbNiveaux === 5 ? 5 : 4
  const defaults = buildDefaultConfig(nbNiveaux) as ScaleConfig
  return {
    nbNiveaux,
    echelleGravite:       config?.echelleGravite?.length       ? config.echelleGravite       : defaults.echelleGravite,
    echelleVraisemblance: config?.echelleVraisemblance?.length ? config.echelleVraisemblance : defaults.echelleVraisemblance,
    seuilsMatrice:        config?.seuilsMatrice?.length        ? config.seuilsMatrice        : (defaults.seuilsMatrice ?? DEFAULT_SEUILS_MATRICE),
    matriceMode:          config?.matriceMode === 'QUALITATIVE' ? 'QUALITATIVE' : 'QUANTITATIVE',
    matriceQualitative:   config?.matriceQualitative ?? null,
  }
}

/**
 * Génère une matrice qualitative initialisée sur les valeurs quantitatives
 * (une case par couple gravité × vraisemblance). Point de départ que
 * l'administrateur peut ensuite ajuster case par case.
 */
export function buildDefaultQualitativeMatrix(config?: Partial<ScaleConfig> | null): QualitativeCell[] {
  const cfg = resolveScaleConfig({ ...config, matriceMode: 'QUANTITATIVE' })
  const cells: QualitativeCell[] = []
  for (const g of cfg.echelleGravite) {
    for (const v of cfg.echelleVraisemblance) {
      cells.push({
        gravite: g.niveau,
        vraisemblance: v.niveau,
        seuilLabel: getRiskLevel(g.niveau, v.niveau, cfg).label,
      })
    }
  }
  return cells
}

/** Cellule de la matrice des risques : couple (gravité, vraisemblance) + niveau/couleur résolus. */
export interface MatrixCell {
  gravite: number
  vraisemblance: number
  score: number
  label: string
  couleur: string
}

/** Modèle de matrice prêt à afficher : dimensions + toutes les cellules résolues (niveau, couleur). */
export interface MatrixModel {
  nbNiveaux: number
  graviteLevels: EchelleNiveau[]       // colonnes (gravité croissante)
  vraisemblanceLevels: EchelleNiveau[] // niveaux de vraisemblance (croissants)
  cells: MatrixCell[][]                // cells[ligne][colonne], lignes triées vraisemblance décroissante
}

/**
 * Construit le modèle complet de la matrice des risques à partir de la config.
 * Lignes = vraisemblance (décroissante, plus probable en haut),
 * colonnes = gravité (croissante).
 */
export function buildRiskMatrixModel(config?: Partial<ScaleConfig> | null): MatrixModel {
  const cfg = resolveScaleConfig(config)
  const graviteLevels       = [...cfg.echelleGravite].sort((a, b) => a.niveau - b.niveau)
  const vraisemblanceLevels = [...cfg.echelleVraisemblance].sort((a, b) => a.niveau - b.niveau)

  const cells: MatrixCell[][] = [...vraisemblanceLevels]
    .sort((a, b) => b.niveau - a.niveau) // décroissant : haut = plus probable
    .map(v =>
      graviteLevels.map(g => {
        const score = computeRiskScore(g.niveau, v.niveau)
        const level = getRiskLevel(g.niveau, v.niveau, cfg)
        return {
          gravite: g.niveau,
          vraisemblance: v.niveau,
          score,
          label: level.label,
          couleur: level.couleur,
        }
      })
    )

  return { nbNiveaux: cfg.nbNiveaux, graviteLevels, vraisemblanceLevels, cells }
}

/** Score maximal affiché derrière une note : 16 (4 niveaux) ou 25 (5 niveaux). */
export function scoreMaximal(config?: Partial<ScaleConfig> | null): number {
  return config?.nbNiveaux === 5 ? 25 : 16
}

/**
 * Niveaux proposés dans les ateliers : ceux livrés pour une échelle à 4 niveaux,
 * ceux de l'organisation quand son échelle en compte 5 (libellés par défaut traduits par `trad`).
 */
export function niveauxAffiches<N extends { value: number; label: string; description: string; color: string; bg: string }>(
  livres: N[], config: Partial<ScaleConfig> | null | undefined, echelle: 'echelleGravite' | 'echelleVraisemblance', trad: (l: string) => string = l => l,
): (N | { value: number; label: string; description: string; color: string; bg: string })[] {
  if (config?.nbNiveaux !== 5) return livres
  return resolveScaleConfig(config)[echelle].slice(0, 5).map(n => ({
    value: n.niveau, label: trad(n.label), description: n.description ?? '',
    color: livres[Math.min(n.niveau, livres.length) - 1]?.color ?? '', bg: livres[Math.min(n.niveau, livres.length) - 1]?.bg ?? '',
  }))
}

/** Ajoute un palier au sommet en partageant la plage du plus haut (sans trou ni recouvrement) ; l'administrateur ajuste ensuite. */
export function ajouterPalier(seuils: Seuil[], scoreMaximal: number, label: string): Seuil[] {
  const tries = [...seuils].sort((a, b) => a.scoreMin - b.scoreMin)
  const haut = tries.pop()
  if (!haut) return [{ scoreMin: 1, scoreMax: scoreMaximal, label, couleur: '#22c55e' }]
  const fin = Math.min(haut.scoreMax, scoreMaximal)
  const debut = fin > haut.scoreMin ? Math.floor((haut.scoreMin + fin) / 2) + 1 : haut.scoreMax + 1
  return [...tries, { ...haut, scoreMax: debut - 1 }, { scoreMin: debut, scoreMax: Math.max(debut, haut.scoreMax), label, couleur: '#7f1d1d' }]
}
