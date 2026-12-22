// Enveloppe commune des réponses (spec puits-donnees-golden-reporting §7.2) — module pur.
import { describe, expect, it } from 'vitest'
import { compterQualite, envelopper, metaDepuisCharge, TAILLE_ENVELOPPE_MAX } from '@/lib/mcp/enveloppe'
import { domaineDe } from '@/lib/mcp/domaines'

describe('compterQualite', () => {
  it('compte par statut (inconnu = brouillon), contestées à part, pondération n (groupBy)', () => {
    expect(compterQualite([
      { statutQualite: 'BROUILLON' }, { statutQualite: 'VALIDE', contestee: true }, { statutQualite: 'VALIDE_4_YEUX', n: 3 }, { statutQualite: 'XX' }, {},
    ])).toEqual({ brouillon: 3, valide: 1, valide4yeux: 3, contestees: 1 })
  })
})

describe('envelopper', () => {
  const asOf = new Date('2026-11-14T08:00:00Z')
  it('forme complète avec qualité et source', () => {
    const e = envelopper({ data: [1, 2], page: 2, taille: 50, total: 312, asOf, lignesQualite: [{ statutQualite: 'VALIDE' }], organisation: 'orgA', edition: 'ed1' })
    expect(e).toEqual({ data: [1, 2], page: 2, taille: 50, total: 312, tronque: false, asOf: '2026-11-14T08:00:00.000Z', qualite: { brouillon: 0, valide: 1, valide4yeux: 0, contestees: 0 }, source: { organisation: 'orgA', edition: 'ed1' } })
  })
  it('qualité nulle sans statut qualité ; édition nulle par défaut', () => {
    const e = envelopper({ data: [], total: 0, asOf, organisation: 'orgA' })
    expect(e.qualite).toBeNull()
    expect(e.source).toEqual({ organisation: 'orgA', edition: null })
  })
  it('pagination bornée : taille 1–200, page ≥ 1, total ≥ 0', () => {
    expect(envelopper({ data: [], page: 0, taille: 999, total: -3, asOf, organisation: 'o' })).toMatchObject({ page: 1, taille: TAILLE_ENVELOPPE_MAX, total: 0 })
    expect(envelopper({ data: [], page: -5.7, taille: 0, total: 4, asOf, organisation: 'o' })).toMatchObject({ page: 1, taille: 1, total: 4 })
    expect(envelopper({ data: [], page: Number.NaN, taille: Number.NaN, total: 4, asOf, organisation: 'o' })).toMatchObject({ page: 1, taille: 4 })
  })
  it('total inconnu (réponse tronquée) → total null, tronque true', () => {
    expect(envelopper({ data: [], taille: 50, total: null, tronque: true, asOf, organisation: 'o' })).toMatchObject({ total: null, tronque: true, taille: 50 })
  })
})

describe('metaDepuisCharge (réponses existantes, clés désignées par le registre)', () => {
  const r = (outil: string) => domaineDe(outil)!.reponse
  it('pagination serveur quand elle existe', () => {
    expect(metaDepuisCharge({ synthese: {}, pagination: { page: 3, taille: 25, total: 80, pages: 4 }, risques: [] }, r('list_risques'))).toEqual({ page: 3, taille: 25, total: 80, tronque: false })
  })
  it('list_conformite : total = suivisTotal (pas la longueur du premier tableau), tronque repris', () => {
    const charge = { niveau: 'X', suivisTotal: 120, suivisTronques: true, referentielsActives: [1, 2, 3], suivis: [1, 2] }
    expect(metaDepuisCharge(charge, r('list_conformite'))).toEqual({ page: 1, taille: 2, total: 120, tronque: true })
  })
  it('list_exemples_secteur : total = champ total (exemples par catégorie), pas patternsDisponibles', () => {
    const charge = { secteur: 'SANTE', sousSecteursDisponibles: [1, 2, 3, 4], patternsDisponibles: [1, 2, 3, 4, 5], total: 9, exemples: { a: [1, 2, 3, 4], b: [1, 2, 3, 4, 5] } }
    expect(metaDepuisCharge(charge, r('list_exemples_secteur'))).toMatchObject({ total: 9, tronque: false })
  })
  it('list_strategies tronquée → total null, tronque true', () => {
    expect(metaDepuisCharge({ tronque: true, strategies: new Array(50).fill(0) }, r('list_strategies'))).toEqual({ page: 1, taille: 50, total: null, tronque: true })
    expect(metaDepuisCharge({ tronque: false, strategies: [1, 2] }, r('list_strategies'))).toEqual({ page: 1, taille: 2, total: 2, tronque: false })
  })
  it('list_referentiels : introuvable → 0 ; code trouvé → 1 ; plafond atteint → total inconnu', () => {
    expect(metaDepuisCharge({ referentiel: null, found: false }, r('list_referentiels'))).toEqual({ page: 1, taille: 1, total: 0, tronque: false })
    expect(metaDepuisCharge({ found: true, referentiel: { code: 'X' } }, r('list_referentiels'))).toEqual({ page: 1, taille: 1, total: 1, tronque: false })
    expect(metaDepuisCharge({ count: 3, referentiels: [1, 2, 3] }, r('list_referentiels'), {})).toEqual({ page: 1, taille: 3, total: 3, tronque: false })
    expect(metaDepuisCharge({ count: 50, referentiels: new Array(50).fill(0) }, r('list_referentiels'), {})).toEqual({ page: 1, taille: 50, total: null, tronque: true })
    expect(metaDepuisCharge({ count: 5, referentiels: new Array(5).fill(0) }, r('list_referentiels'), { limit: 5 })).toMatchObject({ total: null, tronque: true })
  })
  it('sans registre : longueur du premier tableau ; objet seul = 1 ; tableau brut', () => {
    expect(metaDepuisCharge({ note: 'x', regimes: [1, 2] })).toEqual({ page: 1, taille: 2, total: 2, tronque: false })
    expect(metaDepuisCharge({ a: 1 })).toEqual({ page: 1, taille: 1, total: 1, tronque: false })
    expect(metaDepuisCharge([1, 2, 3])).toEqual({ page: 1, taille: 3, total: 3, tronque: false })
  })
})
