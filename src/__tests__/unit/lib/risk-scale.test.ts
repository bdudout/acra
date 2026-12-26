import { describe, it, expect } from 'vitest'
import {
  computeRiskScore,
  getRiskLevel, ajouterPalier, classerRisque,
  resolveScaleConfig,
  buildRiskMatrixModel,
  buildDefaultQualitativeMatrix,
  type ScaleConfig,
} from '@/lib/risk-scale'
import { buildDefaultConfig, DEFAULT_SEUILS_MATRICE } from '@/lib/configuration-defaults'

const DEFAULT4 = buildDefaultConfig(4) as ScaleConfig
const DEFAULT5 = buildDefaultConfig(5) as ScaleConfig

describe('risk-scale — calcul du niveau de risque (source unique)', () => {
  describe('computeRiskScore', () => {
    it('est le produit gravité × vraisemblance', () => {
      expect(computeRiskScore(3, 4)).toBe(12)
      expect(computeRiskScore(1, 1)).toBe(1)
      expect(computeRiskScore(5, 5)).toBe(25)
    })
  })

  describe('getRiskLevel', () => {
    it('combine score et seuils de la config', () => {
      expect(getRiskLevel(4, 4, DEFAULT4).label).toBe('Critique') // 16
      expect(getRiskLevel(3, 4, DEFAULT4).label).toBe('Critique') // 12
      expect(getRiskLevel(2, 4, DEFAULT4).label).toBe('Majeur')   // 8
      expect(getRiskLevel(2, 3, DEFAULT4).label).toBe('Modéré')   // 6
      expect(getRiskLevel(1, 1, DEFAULT4).label).toBe('Mineur')   // 1
    })

    it('a toujours un label et une couleur (jamais null)', () => {
      const lvl = getRiskLevel(0, 0, DEFAULT4)
      expect(lvl.label).toBeTruthy()
      expect(lvl.couleur).toMatch(/^#/)
    })
  })

  describe('mode QUALITATIVE — matrice définie manuellement', () => {
    it('utilise le niveau défini manuellement pour une case, même si la probabilité est faible', () => {
      // Cas métier : gravité critique (4) + vraisemblance minime (1) → score 4 = "Modéré"
      // en quantitatif, mais l'organisation veut "Critique" quoi qu'il arrive.
      const cfg: ScaleConfig = {
        ...DEFAULT4,
        matriceMode: 'QUALITATIVE',
        matriceQualitative: [
          { gravite: 4, vraisemblance: 1, seuilLabel: 'Critique' },
        ],
      }
      // Quantitatif : score 4 → Modéré
      expect(getRiskLevel(4, 1, DEFAULT4).label).toBe('Modéré')
      // Qualitatif : forcé à Critique
      expect(getRiskLevel(4, 1, cfg).label).toBe('Critique')
    })

    it('retombe sur le calcul quantitatif si la case n\'est pas définie manuellement', () => {
      const cfg: ScaleConfig = {
        ...DEFAULT4,
        matriceMode: 'QUALITATIVE',
        matriceQualitative: [{ gravite: 4, vraisemblance: 1, seuilLabel: 'Critique' }],
      }
      // (2,3)=6 non défini → quantitatif → Modéré
      expect(getRiskLevel(2, 3, cfg).label).toBe('Modéré')
    })

    it('buildRiskMatrixModel reflète la matrice qualitative', () => {
      const cfg: ScaleConfig = {
        ...DEFAULT4,
        matriceMode: 'QUALITATIVE',
        matriceQualitative: [{ gravite: 4, vraisemblance: 1, seuilLabel: 'Critique' }],
      }
      const m = buildRiskMatrixModel(cfg)
      const cell = m.cells.flat().find(c => c.gravite === 4 && c.vraisemblance === 1)!
      expect(cell.label).toBe('Critique')
    })

    it('buildDefaultQualitativeMatrix génère une case par couple gravité×vraisemblance', () => {
      const grid = buildDefaultQualitativeMatrix(DEFAULT4)
      expect(grid).toHaveLength(16) // 4×4
      // Initialisé sur les valeurs quantitatives : (4,4)=16 → Critique
      const top = grid.find(c => c.gravite === 4 && c.vraisemblance === 4)!
      expect(top.seuilLabel).toBe('Critique')
    })
  })

  describe('resolveScaleConfig', () => {
    it('complète une config partielle avec les défauts', () => {
      const r = resolveScaleConfig(null)
      expect(r.nbNiveaux).toBe(4)
      expect(r.echelleGravite).toHaveLength(4)
      expect(r.seuilsMatrice.length).toBeGreaterThan(0)
    })

    it('respecte nbNiveaux=5 pour les défauts manquants', () => {
      const r = resolveScaleConfig({ nbNiveaux: 5 })
      expect(r.echelleGravite).toHaveLength(5)
      expect(r.echelleVraisemblance).toHaveLength(5)
    })

    it('conserve les échelles fournies', () => {
      const custom = { nbNiveaux: 4, echelleGravite: DEFAULT4.echelleGravite, echelleVraisemblance: DEFAULT4.echelleVraisemblance, seuilsMatrice: DEFAULT_SEUILS_MATRICE }
      const r = resolveScaleConfig(custom)
      expect(r.echelleGravite[0].label).toBe(DEFAULT4.echelleGravite[0].label)
    })
  })

  describe('buildRiskMatrixModel', () => {
    it('produit une grille NxN selon nbNiveaux (4)', () => {
      const m = buildRiskMatrixModel(DEFAULT4)
      expect(m.graviteLevels).toHaveLength(4)
      expect(m.vraisemblanceLevels).toHaveLength(4)
      expect(m.cells).toHaveLength(4)        // lignes (vraisemblance)
      expect(m.cells[0]).toHaveLength(4)     // colonnes (gravité)
    })

    it('produit une grille 5x5 pour nbNiveaux=5', () => {
      const m = buildRiskMatrixModel(DEFAULT5)
      expect(m.graviteLevels).toHaveLength(5)
      expect(m.cells).toHaveLength(5)
      expect(m.cells[0]).toHaveLength(5)
    })

    it('chaque cellule porte score, label et couleur cohérents', () => {
      const m = buildRiskMatrixModel(DEFAULT4)
      // ligne du haut = vraisemblance=4, colonne gravité=4 → score 16 → Critique
      const cell = m.cells[0].find(c => c.gravite === 4)!
      expect(cell.vraisemblance).toBe(4)
      expect(cell.score).toBe(16)
      expect(cell.label).toBe('Critique')
      expect(cell.couleur).toMatch(/^#/)
    })

    it('ordonne les lignes par vraisemblance décroissante (haut = plus probable)', () => {
      const m = buildRiskMatrixModel(DEFAULT4)
      expect(m.cells[0][0].vraisemblance).toBe(4)
      expect(m.cells[3][0].vraisemblance).toBe(1)
    })
  })
})

describe('ajouterPalier — cinquième niveau de risque sur demande', () => {
  it('4 niveaux par défaut, dans les deux tailles d’échelle', () => {
    expect(buildDefaultConfig(4).seuilsMatrice.map(s => s.label)).toEqual(['Mineur', 'Modéré', 'Majeur', 'Critique'])
    expect(buildDefaultConfig(5).seuilsMatrice).toHaveLength(4)
  })
  it.each([[4, 14, 15, 16], [5, 18, 19, 25]])('échelle à %i : le palier haut est partagé, sans trou ni recouvrement', (nb, finCritique, debutNouveau, scoreMax) => {
    const l = ajouterPalier(buildDefaultConfig(nb).seuilsMatrice, scoreMax, 'Niveau 5')
    expect(l).toHaveLength(5)
    expect(l[3]).toMatchObject({ label: 'Critique', scoreMin: 12, scoreMax: finCritique })
    expect(l[4]).toMatchObject({ label: 'Niveau 5', scoreMin: debutNouveau, scoreMax: 25 })
    const cfg = { nbNiveaux: nb, seuilsMatrice: l }
    expect(classerRisque({ score: scoreMax }, cfg)).toMatchObject({ rang: 5, total: 5, tier: 'critique' })
    expect(classerRisque({ score: 12 }, cfg)).toMatchObject({ rang: 4, label: 'Critique' })
  })
  it('un palier d’un seul score n’est pas vidé', () => {
    const l = ajouterPalier([{ scoreMin: 1, scoreMax: 15, label: 'A', couleur: '#22c55e' }, { scoreMin: 16, scoreMax: 16, label: 'B', couleur: '#ef4444' }], 16, 'C')
    expect(l.map(s => [s.scoreMin, s.scoreMax])).toEqual([[1, 15], [16, 16], [17, 17]])
  })
})
