// Recette 2026-12-16 (KO-2, KO-4) : cycle EN_COURS → SOUMIS → APPROUVE/REJETE → TERMINE.
// La fin d'atelier ne contourne pas l'approbation ; l'annulation d'une approbation est réservée aux approbateurs.
import { describe, it, expect } from 'vitest'
import { transitionStatutPatch, peutSoumettreDepuis } from '@/lib/analyse-statut-transition'

const editeur = { peutApprouver: false, approuvee: false }
const approbateur = { peutApprouver: true, approuvee: false }

describe('transitionStatutPatch — TERMINE', () => {
  it('KO-2 : EN_COURS → TERMINE est refusé (il faut passer par la soumission)', () => {
    expect(transitionStatutPatch('EN_COURS', 'TERMINE', editeur)).toMatchObject({ ok: false, status: 400 })
    expect(transitionStatutPatch('EN_COURS', 'TERMINE', approbateur)).toMatchObject({ ok: false, status: 400 })
  })
  it('KO-4 : SOUMIS → TERMINE (sans approbation) est refusé', () => {
    expect(transitionStatutPatch('SOUMIS', 'TERMINE', approbateur)).toMatchObject({ ok: false, status: 400 })
  })
  it('REJETE → TERMINE est refusé', () => {
    expect(transitionStatutPatch('REJETE', 'TERMINE', editeur)).toMatchObject({ ok: false, status: 400 })
  })
  it('APPROUVE → TERMINE est permis à un éditeur et journalisé', () => {
    expect(transitionStatutPatch('APPROUVE', 'TERMINE', editeur)).toEqual({ ok: true, changement: true, annuleApprobation: false, audit: 'ANALYSE_STATUS_CHANGED' })
  })
})

describe('transitionStatutPatch — retour EN_COURS (annulation d\'approbation)', () => {
  it('KO-4 : APPROUVE → EN_COURS refusé à un simple éditeur (403)', () => {
    expect(transitionStatutPatch('APPROUVE', 'EN_COURS', editeur)).toMatchObject({ ok: false, status: 403, code: 'annulation_approbation_reservee' })
  })
  it('KO-4 : TERMINE (approuvée) → EN_COURS refusé à un simple éditeur (403)', () => {
    expect(transitionStatutPatch('TERMINE', 'EN_COURS', { peutApprouver: false, approuvee: true })).toMatchObject({ ok: false, status: 403 })
  })
  it('TERMINE jamais approuvée (données antérieures) → EN_COURS : simple retour, permis à l\'éditeur', () => {
    expect(transitionStatutPatch('TERMINE', 'EN_COURS', editeur)).toMatchObject({ ok: true, audit: 'ANALYSE_STATUS_CHANGED' })
  })
  it('APPROUVE → EN_COURS permis à un approbateur, approbation effacée et journalisée comme annulation', () => {
    expect(transitionStatutPatch('APPROUVE', 'EN_COURS', approbateur)).toEqual({ ok: true, changement: true, annuleApprobation: true, audit: 'ANALYSE_APPROVAL_REVOKED' })
    expect(transitionStatutPatch('TERMINE', 'EN_COURS', { peutApprouver: true, approuvee: true })).toMatchObject({ ok: true, audit: 'ANALYSE_APPROVAL_REVOKED' })
  })
  it('SOUMIS ou REJETE → EN_COURS (retrait) : permis à l\'éditeur, journalisé', () => {
    expect(transitionStatutPatch('SOUMIS', 'EN_COURS', editeur)).toEqual({ ok: true, changement: true, annuleApprobation: true, audit: 'ANALYSE_STATUS_CHANGED' })
    expect(transitionStatutPatch('REJETE', 'EN_COURS', editeur)).toMatchObject({ ok: true, audit: 'ANALYSE_STATUS_CHANGED' })
  })
  it('ARCHIVE → EN_COURS : approbateur requis si l\'analyse archivée avait été approuvée', () => {
    expect(transitionStatutPatch('ARCHIVE', 'EN_COURS', { peutApprouver: false, approuvee: true })).toMatchObject({ ok: false, status: 403 })
    expect(transitionStatutPatch('ARCHIVE', 'EN_COURS', { peutApprouver: true, approuvee: true })).toMatchObject({ ok: true, audit: 'ANALYSE_APPROVAL_REVOKED' })
    expect(transitionStatutPatch('ARCHIVE', 'EN_COURS', editeur)).toMatchObject({ ok: true, audit: 'ANALYSE_STATUS_CHANGED' })
  })
})

describe('transitionStatutPatch — divers', () => {
  it('même statut : aucun changement, rien à journaliser', () => {
    expect(transitionStatutPatch('EN_COURS', 'EN_COURS', editeur)).toEqual({ ok: true, changement: false, annuleApprobation: false, audit: null })
    expect(transitionStatutPatch('APPROUVE', 'APPROUVE', editeur)).toMatchObject({ ok: true, changement: false })
  })
  it('archivage permis depuis tout statut, journalisé', () => {
    for (const de of ['EN_COURS', 'SOUMIS', 'APPROUVE', 'REJETE', 'TERMINE']) {
      expect(transitionStatutPatch(de, 'ARCHIVE', editeur)).toMatchObject({ ok: true, changement: true, annuleApprobation: false, audit: 'ANALYSE_STATUS_CHANGED' })
    }
  })
  it('les statuts du circuit d\'approbation ne passent jamais par le PATCH', () => {
    for (const vers of ['SOUMIS', 'APPROUVE', 'REJETE', 'BIDON']) {
      expect(transitionStatutPatch('EN_COURS', vers, approbateur)).toMatchObject({ ok: false, status: 400 })
    }
  })
})

describe('peutSoumettreDepuis', () => {
  it('EN_COURS et REJETE sont soumissibles', () => {
    expect(peutSoumettreDepuis('EN_COURS', null)).toBe(true)
    expect(peutSoumettreDepuis('REJETE', '2026-12-01')).toBe(true)
  })
  it('KO-2 (données existantes) : une analyse TERMINE jamais approuvée reste soumissible', () => {
    expect(peutSoumettreDepuis('TERMINE', null)).toBe(true)
    expect(peutSoumettreDepuis('TERMINE', undefined)).toBe(true)
  })
  it('TERMINE approuvée, SOUMIS, APPROUVE, ARCHIVE : non soumissibles', () => {
    expect(peutSoumettreDepuis('TERMINE', '2026-12-01')).toBe(false)
    expect(peutSoumettreDepuis('SOUMIS', null)).toBe(false)
    expect(peutSoumettreDepuis('APPROUVE', new Date())).toBe(false)
    expect(peutSoumettreDepuis('ARCHIVE', null)).toBe(false)
  })
})
