// Fusion VISUELLE « Approuvée » / « Terminée » (décision du propriétaire, 2026-12-18) : pour l'utilisateur,
// une analyse approuvée est une analyse terminée. Le modèle de statuts et les transitions serveur ne changent pas.
import { describe, expect, it } from 'vitest'
import { statutAffiche, estCloturee, clotureeApresApprobation, cleLibelleStatut, correspondFiltreStatut, avancementAnalyse, etatAtelier } from '@/lib/analyse-statut-affichage'

describe('statutAffiche', () => {
  it('APPROUVE → APPROUVEE, avec ou sans date d’approbation', () => {
    expect(statutAffiche('APPROUVE', true)).toBe('APPROUVEE')
    expect(statutAffiche('APPROUVE', false)).toBe('APPROUVEE')
  })
  it('TERMINE issue d’une approbation → APPROUVEE ; TERMINE jamais approuvée (ancienne fin d’atelier) → TERMINE', () => {
    expect(statutAffiche('TERMINE', true)).toBe('APPROUVEE')
    expect(statutAffiche('TERMINE', false)).toBe('TERMINE')
  })
  it('les autres statuts sont inchangés (ARCHIVE approuvée comprise)', () => {
    for (const s of ['EN_COURS', 'SOUMIS', 'REJETE', 'ARCHIVE']) {
      expect(statutAffiche(s, true)).toBe(s)
      expect(statutAffiche(s, false)).toBe(s)
    }
  })
})

describe('estCloturee', () => {
  it('vrai pour APPROUVE et TERMINE uniquement', () => {
    expect(estCloturee('APPROUVE')).toBe(true)
    expect(estCloturee('TERMINE')).toBe(true)
    for (const s of ['EN_COURS', 'SOUMIS', 'REJETE', 'ARCHIVE', '', null, undefined]) expect(estCloturee(s)).toBe(false)
  })
})

describe('clotureeApresApprobation (mention discrète « clôturée »)', () => {
  it('seulement pour une TERMINE approuvée', () => {
    expect(clotureeApresApprobation('TERMINE', true)).toBe(true)
    expect(clotureeApresApprobation('TERMINE', false)).toBe(false)
    expect(clotureeApresApprobation('APPROUVE', true)).toBe(false)
  })
})

describe('cleLibelleStatut', () => {
  it('donne la clé de libellé (t.statut / t.statusLabels) du statut affiché', () => {
    expect(cleLibelleStatut('TERMINE', true)).toBe('APPROUVE')
    expect(cleLibelleStatut('APPROUVE', false)).toBe('APPROUVE')
    expect(cleLibelleStatut('TERMINE', false)).toBe('TERMINE')
    expect(cleLibelleStatut('SOUMIS', false)).toBe('SOUMIS')
  })
})

describe('correspondFiltreStatut', () => {
  it('« Approuvées » couvre APPROUVE et TERMINE approuvée', () => {
    expect(correspondFiltreStatut('APPROUVE', false, 'APPROUVE')).toBe(true)
    expect(correspondFiltreStatut('TERMINE', true, 'APPROUVE')).toBe(true)
    expect(correspondFiltreStatut('TERMINE', false, 'APPROUVE')).toBe(false)
    expect(correspondFiltreStatut('SOUMIS', true, 'APPROUVE')).toBe(false)
  })
  it('« Terminées sans approbation » ne retient que les TERMINE jamais approuvées', () => {
    expect(correspondFiltreStatut('TERMINE', false, 'TERMINE')).toBe(true)
    expect(correspondFiltreStatut('TERMINE', true, 'TERMINE')).toBe(false)
    expect(correspondFiltreStatut('APPROUVE', false, 'TERMINE')).toBe(false)
  })
  it('ALL : tout ; autres filtres : égalité stricte du statut', () => {
    expect(correspondFiltreStatut('ARCHIVE', false, 'ALL')).toBe(true)
    expect(correspondFiltreStatut('EN_COURS', false, 'EN_COURS')).toBe(true)
    expect(correspondFiltreStatut('REJETE', false, 'EN_COURS')).toBe(false)
    expect(correspondFiltreStatut('SOUMIS', false, 'SOUMIS')).toBe(true)
  })
})

describe('avancement et accès aux ateliers (page de l’analyse)', () => {
  it('APPROUVE et TERMINE : 100 % ; sinon (atelier courant − 1) / 5', () => {
    expect(avancementAnalyse('APPROUVE', 5)).toBe(100)
    expect(avancementAnalyse('TERMINE', 2)).toBe(100)
    expect(avancementAnalyse('EN_COURS', 5)).toBe(80)
    expect(avancementAnalyse('SOUMIS', 1)).toBe(0)
  })
  it('analyse clôturée (APPROUVE compris) : tous les ateliers faits et accessibles, aucun actif', () => {
    for (const statut of ['APPROUVE', 'TERMINE']) {
      expect(etatAtelier(5, statut, 3)).toEqual({ fait: true, actif: false, accessible: true })
      expect(etatAtelier(3, statut, 3)).toEqual({ fait: true, actif: false, accessible: true })
    }
  })
  it('analyse en cours : faits avant l’atelier courant, actif = courant, accessibles jusqu’au courant', () => {
    expect(etatAtelier(2, 'EN_COURS', 3)).toEqual({ fait: true, actif: false, accessible: true })
    expect(etatAtelier(3, 'EN_COURS', 3)).toEqual({ fait: false, actif: true, accessible: true })
    expect(etatAtelier(4, 'EN_COURS', 3)).toEqual({ fait: false, actif: false, accessible: false })
  })
})
