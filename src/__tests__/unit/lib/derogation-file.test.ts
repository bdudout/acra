/**
 * Recette 2026-12-16, C-1 : file de décision des dérogations PARTAGÉE (badge, registre, « À traiter »).
 * Un RSSI doit voir et trancher toute demande qui attend son avis, y compris celle d'une analyse EN_COURS qu'il ne lit
 * pas (règle n° 63) ; il voit aussi celles qu'il a déjà tranchées. Le registre fusionne ces lignes (analyse non lisible).
 * Échéance proposée à la demande : retenue à l'activation si elle reste future et sous le plafond.
 */
import { describe, expect, it } from 'vitest'
import { canTrancherDerogation, dateFinActivation } from '@/lib/derogation'
import { aTrancheDerogation, fusionnerRegistre, type RegistreRow } from '@/lib/derogations-registre'

const rssi = { id: 'rssi', role: 'RSSI' as const }
const metier = { id: 'dm', role: 'DIRECTION_METIER' as const }
const analyste = { id: 'an', role: 'ANALYSTE' as const }

describe('canTrancherDerogation — une seule règle pour badge, registre et « À traiter »', () => {
  it('RSSI : avis attendu sur une demande d’un autre, pas sur la sienne', () => {
    expect(canTrancherDerogation(rssi, { statut: 'DEMANDEE', demandeurId: 'an' })).toBe(true)
    expect(canTrancherDerogation(rssi, { statut: 'DEMANDEE', demandeurId: 'rssi' })).toBe(false)
  })
  it('double regard : un RSSI différent du premier avis', () => {
    expect(canTrancherDerogation(rssi, { statut: 'DOUBLE_REGARD', demandeurId: 'an', avisRssiPar: 'autre' })).toBe(true)
    expect(canTrancherDerogation(rssi, { statut: 'DOUBLE_REGARD', demandeurId: 'an', avisRssiPar: 'rssi' })).toBe(false)
  })
  it('validation métier : DIRECTION_METIER ; quatre-yeux relâché seulement si la 2ᵉ ligne est désactivée', () => {
    expect(canTrancherDerogation(metier, { statut: 'VALIDATION_METIER', demandeurId: 'an' })).toBe(true)
    expect(canTrancherDerogation(metier, { statut: 'VALIDATION_METIER', demandeurId: 'dm' })).toBe(false)
    expect(canTrancherDerogation(metier, { statut: 'VALIDATION_METIER', demandeurId: 'dm' }, { secondeLigneActive: false })).toBe(true)
  })
  it('un analyste ne tranche rien ; rien à trancher hors revue', () => {
    expect(canTrancherDerogation(analyste, { statut: 'DEMANDEE', demandeurId: 'x' })).toBe(false)
    expect(canTrancherDerogation(rssi, { statut: 'ACTIVE', demandeurId: 'an' })).toBe(false)
  })
  it('petite structure : le gestionnaire des risques exerce le rôle RSSI', () => {
    const rm = { id: 'rm', role: 'RISK_MANAGER' as const }
    expect(canTrancherDerogation(rm, { statut: 'DEMANDEE', demandeurId: 'an' })).toBe(false)
    expect(canTrancherDerogation(rm, { statut: 'DEMANDEE', demandeurId: 'an' }, { petiteStructure: true })).toBe(true)
  })
})

describe('aTrancheDerogation — décisions déjà rendues par la personne', () => {
  it('avis, double regard, validation, rejet ou révocation', () => {
    expect(aTrancheDerogation('u', { avisRssiPar: 'u' })).toBe(true)
    expect(aTrancheDerogation('u', { doubleRegardPar: 'u' })).toBe(true)
    expect(aTrancheDerogation('u', { valideePar: 'u' })).toBe(true)
    expect(aTrancheDerogation('u', { rejeteePar: 'u' })).toBe(true)
    expect(aTrancheDerogation('u', { revoqueePar: 'u' })).toBe(true)
    expect(aTrancheDerogation('u', { avisRssiPar: 'v', valideePar: null })).toBe(false)
  })
})

describe('fusionnerRegistre — lignes visibles + lignes qui concernent le décideur', () => {
  const row = (id: string, analyseId: string | null = null): RegistreRow => ({ id, analyseId, analyseNom: analyseId ? 'A' : null, portee: 'CONTROLE', referentiel: 'ISO27001', ref: '5.15', intitule: id, statut: 'DEMANDEE', dateFin: null })
  it('ajoute les lignes manquantes en lecture minimale (analyse non lisible), sans doublon', () => {
    const r = fusionnerRegistre([row('v1', 'a1')], [row('v1', 'a1'), row('c1', 'a2')])
    expect(r.map(x => x.id)).toEqual(['v1', 'c1'])
    expect(r[0].analyseLisible).not.toBe(false)
    expect(r[1].analyseLisible).toBe(false)
    expect(r[1].analyseNom).toBe('A')
  })
})

describe('dateFinActivation — échéance proposée à la demande', () => {
  const now = new Date('2026-12-16T10:00:00Z')
  const j = (n: number) => new Date(now.getTime() + n * 86_400_000)
  it('retient l’échéance proposée (future, sous le plafond) pour une première activation', () => {
    expect(dateFinActivation({ dateDebut: null, dateFinDemandee: j(90) }, now, 180, 365)).toEqual(j(90))
  })
  it('sinon : durée par défaut (échéance absente, passée, au-delà du plafond, ou période déjà ouverte)', () => {
    expect(dateFinActivation({ dateDebut: null, dateFinDemandee: null }, now, 180, 365)).toEqual(j(180))
    expect(dateFinActivation({ dateDebut: null, dateFinDemandee: j(-1) }, now, 180, 365)).toEqual(j(180))
    expect(dateFinActivation({ dateDebut: null, dateFinDemandee: j(400) }, now, 180, 365)).toEqual(j(180))
    expect(dateFinActivation({ dateDebut: j(-30), dateFinDemandee: j(90) }, now, 180, 365)).toEqual(j(180))
  })
})
