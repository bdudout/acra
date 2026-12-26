// Ajustements d'une action (docs/specs/plan-action-unique.md, R2, R4, R5) : règles pures.
import { describe, expect, it } from 'vitest'
import {
  compterAjustements, decisionAjustement, lireSaisieAjustement, normaliserLienExterne, statutInitialAjustement, lienEnAttente,
} from '@/lib/plan-action-ajustement'

describe('lireSaisieAjustement', () => {
  it('intitulé requis, textes bornés, date lue', () => {
    expect(lireSaisieAjustement({ intitule: '  ' })).toEqual({ ok: false, error: 'intitule_requis' })
    expect(lireSaisieAjustement(null)).toEqual({ ok: false, error: 'intitule_requis' })
    const r = lireSaisieAjustement({ intitule: ` ${'a'.repeat(300)} `, motif: '  parce que ', echeanceSouhaitee: '2027-03-01' })
    expect(r.ok && r.value.intitule).toHaveLength(200)
    expect(r.ok && r.value).toMatchObject({ motif: 'parce que', echeanceSouhaitee: new Date('2027-03-01'), lien: null })
  })
  it('date ou lien illisible : refusés', () => {
    expect(lireSaisieAjustement({ intitule: 'x', echeanceSouhaitee: 'demain' })).toEqual({ ok: false, error: 'date_invalide' })
    expect(lireSaisieAjustement({ intitule: 'x', lien: { type: 'INCONNU', targetId: 'a' } })).toEqual({ ok: false, error: 'lien_invalide' })
  })
  it('lien assaini', () => {
    const r = lireSaisieAjustement({ intitule: 'x', lien: { type: 'AUDIT', targetId: ' c1 ', label: 'Constat' } })
    expect(r.ok && r.value.lien).toEqual({ type: 'AUDIT', targetId: 'c1', label: 'Constat' })
  })
})

describe('statutInitialAjustement (option « accord du responsable »)', () => {
  it('éteinte : retenu', () => expect(statutInitialAjustement({ accord: false, porteur: 'Alice', demandeurEstResponsable: false })).toBe('RETENU'))
  it('allumée : proposé', () => expect(statutInitialAjustement({ accord: true, porteur: 'Alice', demandeurEstResponsable: false })).toBe('PROPOSE'))
  it('allumée, sans responsable ou demandé par le responsable : retenu', () => {
    expect(statutInitialAjustement({ accord: true, porteur: '  ', demandeurEstResponsable: false })).toBe('RETENU')
    expect(statutInitialAjustement({ accord: true, porteur: null, demandeurEstResponsable: false })).toBe('RETENU')
    expect(statutInitialAjustement({ accord: true, porteur: 'Alice', demandeurEstResponsable: true })).toBe('RETENU')
  })
})

describe('decisionAjustement', () => {
  const tous = { modifier: true, repondre: true }
  it('réponse : réservée à qui peut répondre ; refus motivé', () => {
    expect(decisionAjustement('PROPOSE', { statut: 'RETENU' }, { modifier: true, repondre: false })).toMatchObject({ ok: false, status: 403 })
    expect(decisionAjustement('PROPOSE', { statut: 'RETENU' }, { modifier: false, repondre: true })).toMatchObject({ ok: true, statut: 'RETENU' })
    expect(decisionAjustement('PROPOSE', { statut: 'REFUSE', motifRefus: ' ' }, tous)).toEqual({ ok: false, status: 400, error: 'motif_refus_requis' })
    expect(decisionAjustement('PROPOSE', { statut: 'REFUSE', motifRefus: ' hors budget ' }, tous)).toEqual({ ok: true, statut: 'REFUSE', motifRefus: 'hors budget' })
  })
  it('retenu ↔ fait : responsable ou droit de modifier', () => {
    expect(decisionAjustement('RETENU', { statut: 'FAIT' }, { modifier: true, repondre: false }).ok).toBe(true)
    expect(decisionAjustement('FAIT', { statut: 'RETENU' }, { modifier: false, repondre: true }).ok).toBe(true)
    expect(decisionAjustement('RETENU', { statut: 'FAIT' }, { modifier: false, repondre: false })).toMatchObject({ ok: false, status: 403 })
  })
  it('transition impossible : 409 ; statut inconnu : 400', () => {
    for (const [de, vers] of [['PROPOSE', 'FAIT'], ['REFUSE', 'RETENU'], ['RETENU', 'REFUSE'], ['RETENU', 'RETENU'], ['RETENU', 'PROPOSE']] as const) {
      expect(decisionAjustement(de, { statut: vers, motifRefus: 'x' }, tous)).toMatchObject({ ok: false, status: 409 })
    }
    expect(decisionAjustement('PROPOSE', { statut: 'OUI' }, tous)).toMatchObject({ ok: false, status: 400 })
  })
})

describe('compterAjustements', () => {
  it('nouveau = pas encore vu et encore à traiter, pour le seul compte désigné comme responsable', () => {
    const vu = new Date()
    const l = [
      { statut: 'PROPOSE', vuLe: null }, { statut: 'RETENU', vuLe: null }, { statut: 'RETENU', vuLe: vu }, { statut: 'REFUSE', vuLe: null }, { statut: 'FAIT', vuLe: null },
    ]
    expect(compterAjustements(l, true)).toEqual({ total: 5, nouveaux: 2, proposes: 1 })
    expect(compterAjustements(l)).toEqual({ total: 5, nouveaux: 0, proposes: 1 })
    expect(compterAjustements(undefined)).toEqual({ total: 0, nouveaux: 0, proposes: 0 })
  })
})

describe('lienEnAttente (un lien apporté par un ajustement non accepté ne couvre rien)', () => {
  const t = new Date('2026-12-26T10:00:00Z')
  const lien = { type: 'AUDIT', targetId: 'c1', ref: null, createdAt: t }
  const aj = (statut: string, createdAt = t) => ({ statut, lienType: 'AUDIT', lienTargetId: 'c1', lienRef: null, createdAt })
  it('en attente tant que l’ajustement qui l’a créé est proposé', () => {
    expect(lienEnAttente(lien, [aj('PROPOSE')])).toBe(true)
    expect(lienEnAttente(lien, [aj('RETENU')])).toBe(false)
    expect(lienEnAttente(lien, [])).toBe(false)
  })
  it('un autre ajustement accepté sur le même objet suffit', () => {
    expect(lienEnAttente(lien, [aj('PROPOSE'), aj('RETENU', new Date('2026-12-27T10:00:00Z'))])).toBe(false)
  })
  it('un lien antérieur à l’ajustement reste effectif', () => {
    expect(lienEnAttente(lien, [aj('PROPOSE', new Date('2026-12-27T10:00:00Z'))])).toBe(false)
  })
})

describe('normaliserLienExterne', () => {
  it('https seulement, sans identifiants, borné ; vide = effacer', () => {
    expect(normaliserLienExterne(' https://projet.example.org/T-1 ')).toEqual({ ok: true, value: 'https://projet.example.org/T-1' })
    expect(normaliserLienExterne('')).toEqual({ ok: true, value: null })
    expect(normaliserLienExterne(null)).toEqual({ ok: true, value: null })
    for (const v of ['http://x.org', 'javascript:alert(1)', 'x.org', 'https://a:b@x.org', `https://x.org/${'a'.repeat(600)}`, 12, 'https://x.org/a b\nc']) {
      expect(normaliserLienExterne(v).ok, String(v)).toBe(false)
    }
  })
})
