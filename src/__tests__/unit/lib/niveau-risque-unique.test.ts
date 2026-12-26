// Échelle unique de niveau de risque : une seule fonction classe un risque selon l'échelle de SON organisation.
import { describe, it, expect } from 'vitest'
import { classerRisque, niveauxDeRisque, creerClasseur, classeurParOrganisation, compterNiveaux, correspondNiveau, reporterRang, libelleNiveauxHauts, type ScaleConfig } from '@/lib/risk-scale'
import { buildDefaultConfig } from '@/lib/configuration-defaults'

const D4 = buildDefaultConfig(4) as ScaleConfig
const paliers = (...s: [number, number, string][]): ScaleConfig => ({ ...D4, seuilsMatrice: s.map(([scoreMin, scoreMax, label], i) => ({ scoreMin, scoreMax, label, couleur: `#00000${i}` })) })
const TROIS = paliers([1, 5, 'Bas'], [6, 11, 'Milieu'], [12, 25, 'Haut'])
const CINQ = paliers([1, 2, 'N1'], [3, 5, 'N2'], [6, 9, 'N3'], [10, 15, 'N4'], [16, 25, 'N5'])

describe('échelle par défaut', () => {
  it('quatre niveaux : Mineur 1-3, Modéré 4-7, Majeur 8-11, Critique 12+', () => {
    expect(niveauxDeRisque(null).map(n => [n.rang, n.label, n.tier])).toEqual([[1, 'Mineur', 'faible'], [2, 'Modéré', 'modere'], [3, 'Majeur', 'eleve'], [4, 'Critique', 'critique']])
    expect([1, 3, 4, 7, 8, 11, 12, 25].map(score => classerRisque({ score })?.label)).toEqual(['Mineur', 'Mineur', 'Modéré', 'Modéré', 'Majeur', 'Majeur', 'Critique', 'Critique'])
  })
  it('même échelle de risque pour 5 niveaux de cotation', () => {
    expect(niveauxDeRisque({ nbNiveaux: 5 })).toEqual(niveauxDeRisque({ nbNiveaux: 4 }))
  })
  it('sans cotation : null (non coté)', () => {
    expect(classerRisque({})).toBeNull()
    expect(classerRisque({ score: null, gravite: 3 })).toBeNull()
  })
})

describe('échelles réglées par l’administrateur', () => {
  it('suit les seuils, libellés et couleurs configurés, même saisis dans le désordre', () => {
    const cfg = { ...TROIS, seuilsMatrice: [...TROIS.seuilsMatrice].reverse() }
    expect(classerRisque({ score: 12 }, cfg)).toMatchObject({ rang: 3, total: 3, label: 'Haut', tier: 'critique' })
    expect(classerRisque({ gravite: 2, vraisemblance: 3 }, cfg)).toMatchObject({ rang: 2, label: 'Milieu', tier: 'modere' })
  })
  it('3 et 5 paliers : teinte haute au sommet, basse à la base', () => {
    expect(niveauxDeRisque(TROIS).map(n => n.tier)).toEqual(['faible', 'modere', 'critique'])
    expect(niveauxDeRisque(CINQ).map(n => n.tier)).toEqual(['faible', 'modere', 'modere', 'eleve', 'critique'])
  })
  it('score dans un trou : palier inférieur ; hors bornes : premier ou dernier', () => {
    const cfg = paliers([2, 3, 'A'], [8, 10, 'B'])
    expect([1, 5, 9, 20].map(score => classerRisque({ score }, cfg)?.label)).toEqual(['A', 'A', 'B', 'B'])
  })
  it('matrice qualitative : la case prime quand le couple est connu, sinon le score', () => {
    const cfg: ScaleConfig = { ...D4, matriceMode: 'QUALITATIVE', matriceQualitative: [{ gravite: 4, vraisemblance: 1, seuilLabel: 'Critique' }] }
    expect(classerRisque({ score: 4, gravite: 4, vraisemblance: 1 }, cfg)?.label).toBe('Critique')
    expect(classerRisque({ score: 4 }, cfg)?.label).toBe('Modéré')
  })
})

describe('plusieurs organisations', () => {
  it('chaque risque suit l’échelle de son organisation, chargée une seule fois', () => {
    let appels = 0
    const pour = classeurParOrganisation(org => { appels++; return org === 'b' ? CINQ : D4 })
    expect(pour('a')({ score: 10 })?.label).toBe('Majeur')
    expect(pour('b')({ score: 10 })?.label).toBe('N4')
    pour('a')({ score: 1 }); pour('b')({ score: 1 })
    expect(appels).toBe(2)
  })
  it('report d’un rang vers une échelle d’une autre taille : extrémités conservées', () => {
    const [n1, , n3, n4, n5] = niveauxDeRisque(CINQ)
    expect([n1, n3, n4, n5].map(n => reporterRang(n, 4))).toEqual([1, 3, 3, 4])
    expect(niveauxDeRisque(TROIS).map(n => reporterRang(n, 3))).toEqual([1, 2, 3])
  })
  it('compterNiveaux : un compteur par palier affiché', () => {
    const pour = creerClasseur(D4)
    const c = compterNiveaux([1, 5, 9, 9, 16].map(score => pour({ score })).concat(null), D4)
    expect(c.map(x => [x.label, x.nombre])).toEqual([['Mineur', 1], ['Modéré', 1], ['Majeur', 2], ['Critique', 1]])
  })
})

describe('filtre ?niveau=', () => {
  const n = (score: number) => classerRisque({ score })
  it('rang du palier', () => {
    expect([2, 6, 9, 16].map(s => correspondNiveau(n(s), '3', 4))).toEqual([false, false, true, false])
  })
  it('anciens liens du registre : faible, moyen, eleve (Majeur et Critique)', () => {
    expect([2, 6, 9, 16].map(s => correspondNiveau(n(s), 'faible', 4))).toEqual([true, false, false, false])
    expect([2, 6, 9, 16].map(s => correspondNiveau(n(s), 'moyen', 4))).toEqual([false, true, false, false])
    expect([2, 6, 9, 16].map(s => correspondNiveau(n(s), 'eleve', 4))).toEqual([false, false, true, true])
    expect([2, 6, 9, 16].map(s => correspondNiveau(n(s), 'critique', 4))).toEqual([false, false, false, true])
  })
  it('nonCote', () => {
    expect(correspondNiveau(null, 'nonCote', 4)).toBe(true)
    expect(correspondNiveau(null, '1', 4)).toBe(false)
  })
})

describe('libelleNiveauxHauts', () => {
  it('nomme les paliers hauts dans la langue', () => {
    expect(libelleNiveauxHauts(null)).toBe('Majeur / Critique')
    expect(libelleNiveauxHauts(TROIS)).toBe('Haut')
    expect(libelleNiveauxHauts(null, { Majeur: 'Major', Critique: 'Critical' })).toBe('Major / Critical')
  })
})
