// Point de départ d'une stratégie (demande du 2026-12-28) : stratégie type livrée, ou axes repris d'un référentiel.
import { describe, expect, it } from 'vitest'
import { echelonnerObjectifs, CLES_MODELES, MAX_AXES_REFERENTIEL, MAX_EXIGENCES_OBJECTIFS, axesDepuisModele, axesDepuisReferentiel, strategieTypes } from '@/lib/strategie-modeles'
import { LOCALES, getT } from '@/lib/i18n'
import { axeSchema, objectifSchema, strategieCreateSchema } from '@/lib/strategie'
import { getFrameworkCategories, getFrameworkControles } from '@/lib/frameworks-data'

describe('stratégies types', () => {
  it('même structure dans les cinq langues, textes présents et enregistrables', () => {
    const forme = (l: (typeof LOCALES)[number]) => CLES_MODELES.map(c => strategieTypes(l)[c].axes.map(a => a[2].length))
    for (const l of LOCALES) {
      expect(forme(l), l).toEqual(forme('fr'))
      for (const c of CLES_MODELES) {
        expect(strategieTypes(l)[c].nom.trim()).not.toBe('')
        for (const a of axesDepuisModele(c, l)) {
          expect(axeSchema.safeParse(a).success).toBe(true)
          for (const o of a.objectifs) expect(objectifSchema.safeParse(o).success).toBe(true)
        }
      }
    }
  })
  it('les axes sont ordonnés à partir de 0', () => {
    expect(axesDepuisModele('CYBER', 'fr').map(a => a.ordre)).toEqual([0, 1, 2, 3, 4, 5])
  })
})

describe('reprise d’un référentiel', () => {
  const ex = [{ ref: 'A.1', nom: 'Un', categorie: 'A' }, { ref: 'B.1', nom: 'Deux', categorie: 'B' }, { ref: 'A.2', nom: 'Trois', categorie: 'A' }]
  it('un axe par famille, dans l’ordre du référentiel, avec sa référence ; objectifs sur demande', () => {
    const cat = { B: { label: 'Famille B' }, A: { label: 'Famille A' } }
    const sans = axesDepuisReferentiel({ nom: 'Cadre', version: '2.0', exigences: ex, categories: cat, avecExigences: false })
    expect(sans.map(a => [a.titre, a.referenceRef, a.objectifs.length])).toEqual([['Famille B', 'Cadre 2.0 — B', 0], ['Famille A', 'Cadre 2.0 — A', 0]])
    const avec = axesDepuisReferentiel({ nom: 'Cadre', version: '2.0', exigences: ex, categories: cat, avecExigences: true })
    expect(avec[1].objectifs.map(o => o.titre)).toEqual(['A.1 — Un', 'A.2 — Trois'])
  })
  it('sans familles, ou avec trop de familles : un seul axe au nom du référentiel', () => {
    const un = axesDepuisReferentiel({ nom: 'PSSI', version: null, exigences: ex.map(e => ({ ...e, categorie: '' })), categories: {}, avecExigences: true })
    expect(un.map(a => [a.titre, a.referenceRef, a.objectifs.length])).toEqual([['PSSI', 'PSSI', 3]])
    const trop = Array.from({ length: MAX_AXES_REFERENTIEL + 1 }, (_, i) => ({ ref: String(i), nom: 'x', categorie: `c${i}` }))
    expect(axesDepuisReferentiel({ nom: 'R', version: null, exigences: trop, categories: {}, avecExigences: false })).toHaveLength(1)
  })
  it('trop d’exigences pour devenir des objectifs : les axes seuls ; titres bornés à 200 caractères', () => {
    const beaucoup = Array.from({ length: MAX_EXIGENCES_OBJECTIFS + 1 }, (_, i) => ({ ref: String(i), nom: 'x', categorie: 'A' }))
    expect(axesDepuisReferentiel({ nom: 'R', version: null, exigences: beaucoup, categories: {}, avecExigences: true })[0].objectifs).toEqual([])
    const long = axesDepuisReferentiel({ nom: 'R', version: null, exigences: [{ ref: 'A', nom: 'x'.repeat(400), categorie: 'A' }], categories: {}, avecExigences: true })
    expect(long[0].objectifs[0].titre.length).toBeLessThanOrEqual(200)
  })
  it('NIST CSF livré : six fonctions, donc six axes', () => {
    const a = axesDepuisReferentiel({ nom: 'NIST CSF', version: '2.0', exigences: getFrameworkControles('NIST_CSF', undefined, 'fr'), categories: getFrameworkCategories('NIST_CSF', 'fr'), avecExigences: false })
    expect(a).toHaveLength(6)
  })
})

describe('création', () => {
  const base = { titre: 'S', type: 'CYBER' }
  it('point de départ facultatif et contrôlé', () => {
    expect(strategieCreateSchema.safeParse(base).success).toBe(true)
    expect(strategieCreateSchema.safeParse({ ...base, modele: { source: 'TYPE', cle: 'CYBER' } }).success).toBe(true)
    expect(strategieCreateSchema.safeParse({ ...base, modele: { source: 'TYPE', cle: 'INCONNU' } }).success).toBe(false)
    expect(strategieCreateSchema.safeParse({ ...base, modele: { source: 'REFERENTIEL', code: 'NIST_CSF', exigences: true } }).success).toBe(true)
  })
  it('chaque niveau proposé existe dans les cinq langues', () => {
    for (const l of LOCALES) expect(getT(l).strategie.depart.niveaux).toHaveLength(3)
  })
})

describe('échéances proposées aux objectifs d’une stratégie type', () => {
  const jour = (d: Date | null) => d?.toISOString().slice(0, 10)
  it.each(CLES_MODELES)('%s : chaque objectif a une échéance en fin de trimestre, dans la période, premiers objectifs d’abord', cle => {
    const debut = new Date('2027-01-01T00:00:00Z'), fin = new Date('2028-12-31T00:00:00Z')
    const axes = echelonnerObjectifs(axesDepuisModele(cle, 'fr'), debut, fin)
    for (const a of axes) {
      const d = a.objectifs.map(o => o.echeance!)
      expect(d.every(x => x >= debut && x <= fin && /-(03-31|06-30|09-30|12-31)$/.test(jour(x)!))).toBe(true)
      expect([...d].sort((x, y) => +x - +y)).toEqual(d)
    }
    expect(new Set(axes.flatMap(a => a.objectifs.map(o => jour(o.echeance)))).size).toBeGreaterThan(3)
  })
  it('période incomplète ou incohérente : aucune échéance inventée ; période courte : bornée à sa fin', () => {
    const m = axesDepuisModele('ESSENTIEL', 'fr'), d = new Date('2027-01-01T00:00:00Z')
    for (const [a, b] of [[null, d], [d, null], [d, new Date('2026-01-01T00:00:00Z')]] as const) expect(echelonnerObjectifs(m, a, b).flatMap(x => x.objectifs).every(o => o.echeance === null)).toBe(true)
    expect(new Set(echelonnerObjectifs(m, d, new Date('2027-02-15T00:00:00Z')).flatMap(x => x.objectifs.map(o => jour(o.echeance))))).toEqual(new Set(['2027-02-15']))
  })
})
