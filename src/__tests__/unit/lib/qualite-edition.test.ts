// Donnée golden (G2d) : une donnée validée modifiée sur un champ non neutre redescend en BROUILLON.
import { describe, expect, it } from 'vitest'
import { champsModifies, patchQualiteSurEdition } from '@/lib/double-validation'

const BROUILLON = { statutQualite: 'BROUILLON', qualiteValideurIds: [], qualiteValideLe: null }

describe('champsModifies', () => {
  it('ne retient que les clés du patch dont la valeur change réellement', () => {
    expect(champsModifies({ intitule: 'A', description: 'x' }, { intitule: 'B', description: 'x' })).toEqual(['intitule'])
  })
  it('ignore les clés absentes du patch et les valeurs undefined', () => {
    expect(champsModifies({ intitule: 'A', gravite: 2 }, { intitule: undefined })).toEqual([])
  })
  it('null et undefined sont équivalents', () => {
    expect(champsModifies({ description: null }, { description: null })).toEqual([])
    expect(champsModifies({ description: undefined }, { description: null })).toEqual([])
    expect(champsModifies({ description: null }, { description: 'x' })).toEqual(['description'])
  })
  it('compare les dates par leur instant (Date ou chaîne ISO)', () => {
    const d = new Date('2026-11-14T10:00:00.000Z')
    expect(champsModifies({ dateDebut: d }, { dateDebut: new Date(d.getTime()) })).toEqual([])
    expect(champsModifies({ dateDebut: d }, { dateDebut: '2026-11-14T10:00:00.000Z' })).toEqual([])
    expect(champsModifies({ dateDebut: d }, { dateDebut: new Date('2026-11-15') })).toEqual(['dateDebut'])
    expect(champsModifies({ dateDebut: d }, { dateDebut: null })).toEqual(['dateDebut'])
  })
  it('compare tableaux et objets par leur contenu', () => {
    expect(champsModifies({ tags: ['a', 'b'], meta: { x: 1 } }, { tags: ['a', 'b'], meta: { x: 1 } })).toEqual([])
    expect(champsModifies({ tags: ['a'] }, { tags: ['a', 'b'] })).toEqual(['tags'])
  })
  it('objets JSON : l\'ordre des clés ne compte pas (JSONB réordonne)', () => {
    expect(champsModifies({ meta: { b: 2, a: { y: 1, x: 0 } } }, { meta: { a: { x: 0, y: 1 }, b: 2 } })).toEqual([])
  })
  it('décimaux Prisma comparés par valeur numérique', () => {
    const dec = (n: number) => ({ toNumber: () => n, toFixed: (d: number) => n.toFixed(d), toString: () => String(n) })
    expect(champsModifies({ montantBrut: dec(12.5) }, { montantBrut: 12.5 })).toEqual([])
    expect(champsModifies({ montantBrut: dec(12.5) }, { montantBrut: dec(12.5) })).toEqual([])
    expect(champsModifies({ montantBrut: dec(12.5) }, { montantBrut: 13 })).toEqual(['montantBrut'])
  })
  it('une clé du patch inconnue de l\'état lu compte comme modifiée (prudence)', () => {
    expect(champsModifies({}, { intitule: 'A' })).toEqual(['intitule'])
  })
})

describe('patchQualiteSurEdition', () => {
  it('champ neutre seul → aucun patch', () => {
    expect(patchQualiteSurEdition('VALIDE', { commentaire: 'a', intitule: 'A' }, { commentaire: 'b' })).toEqual({})
  })
  it('champ métier modifié sur une donnée validée → BROUILLON, valideurs et date vidés', () => {
    expect(patchQualiteSurEdition('VALIDE', { intitule: 'A' }, { intitule: 'B' })).toEqual(BROUILLON)
    expect(patchQualiteSurEdition('VALIDE_4_YEUX', { gravite: 2 }, { gravite: 3 })).toEqual(BROUILLON)
  })
  it('valeur identique → aucun patch', () => {
    expect(patchQualiteSurEdition('VALIDE_4_YEUX', { intitule: 'A', gravite: 2 }, { intitule: 'A', gravite: 2 })).toEqual({})
  })
  it('déjà BROUILLON ou statut inconnu → aucun patch', () => {
    expect(patchQualiteSurEdition('BROUILLON', { intitule: 'A' }, { intitule: 'B' })).toEqual({})
    expect(patchQualiteSurEdition(null, { intitule: 'A' }, { intitule: 'B' })).toEqual({})
  })
  it('les champs qualité écrits par le patch lui-même ne déclenchent rien', () => {
    expect(patchQualiteSurEdition('VALIDE', { statutQualite: 'VALIDE' }, { statutQualite: 'BROUILLON', updatedAt: new Date() })).toEqual({})
  })
})

import { clesFournies, estConflitConcurrent } from '@/lib/double-validation'
describe('clesFournies (PATCH partiel : ne comparer ni écrire que ce que le corps fournit)', () => {
  it('garde seulement les clés présentes dans le corps, valeurs nettoyées comprises', () => {
    expect(clesFournies({ intitule: 'A', description: null, provenance: 'MANUEL' }, { intitule: ' A ', autre: 1 })).toEqual({ intitule: 'A' })
    expect(clesFournies({ description: null }, { description: null })).toEqual({ description: null })
  })
  it('corps non objet → rien', () => {
    expect(clesFournies({ intitule: 'A' }, null)).toEqual({})
    expect(clesFournies({ intitule: 'A' }, 'x')).toEqual({})
  })
})
describe('estConflitConcurrent', () => {
  it('reconnaît le code conflit_concurrent levé par creerDemande', () => {
    expect(estConflitConcurrent(Object.assign(new Error('x'), { code: 'conflit_concurrent' }))).toBe(true)
    expect(estConflitConcurrent(new Error('x'))).toBe(false)
    expect(estConflitConcurrent(null)).toBe(false)
  })
})
