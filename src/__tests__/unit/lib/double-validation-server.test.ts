// Double validation (serveur) : droits évalués en lot sans requête par ligne ; demande d'acceptation du registre
// portant l'instantané de la cotation, et remplacement d'une demande devenue obsolète (lot L1-bis).
import { beforeEach, describe, expect, it, vi } from 'vitest'

const db = vi.hoisted(() => ({
  demandeValidation: { findFirst: vi.fn(), findMany: vi.fn(), createManyAndReturn: vi.fn(), updateMany: vi.fn() },
  analyse: { findMany: vi.fn(), findUnique: vi.fn() },
  conformiteTraitement: { updateMany: vi.fn() },
  demandeValidationFindUnique: vi.fn(),
  getOrgConfig: vi.fn(),
  role: vi.fn(),
}))
vi.mock('@/lib/prisma', () => {
  const p: Record<string, unknown> = { demandeValidation: { ...db.demandeValidation, findUnique: db.demandeValidationFindUnique }, analyse: db.analyse, conformiteTraitement: db.conformiteTraitement }
  p.$transaction = async (fn: (tx: unknown) => unknown) => fn(p)
  return { prisma: p }
})
vi.mock('@/lib/org-config.server', () => ({ getOrgConfig: db.getOrgConfig }))
vi.mock('@/lib/org-context.server', () => ({ roleSurRessource: db.role, getEffectiveRoleForOrg: db.role }))
vi.mock('@/lib/logger', () => ({ auditLog: vi.fn() }))

import { peutTrancherLot, demanderAcceptationRegistre, annulerDemandesRegistreObsoletes, trancherDemande } from '@/lib/double-validation.server'

beforeEach(() => {
  vi.clearAllMocks()
  db.getOrgConfig.mockResolvedValue({ acceptationRisquesActive: true, interdireAutoApprobation: true })
})

describe('peutTrancherLot', () => {
  it('une configuration par organisation et les analyses en une requête, quel que soit le nombre de lignes', async () => {
    db.analyse.findMany.mockResolvedValue([{ id: 'a1', userId: 'moi' }, { id: 'a2', userId: 'autre' }])
    const demandes = [
      { type: 'ACCEPTATION_RISQUES_ANALYSE', organizationId: 'o1', cibleId: 'a1' },
      { type: 'ACCEPTATION_RISQUES_ANALYSE', organizationId: 'o1', cibleId: 'a2' },
      { type: 'ACCEPTATION_RISQUES_ANALYSE', organizationId: 'o2', cibleId: 'a2' },
      { type: 'SUPPRESSION_CONTRAT_TIC', organizationId: 'o2', cibleId: 'c1' },
    ]
    const res = await peutTrancherLot(demandes, async () => 'DIRECTION_METIER', 'moi')
    expect(db.getOrgConfig).toHaveBeenCalledTimes(2)
    expect(db.analyse.findMany).toHaveBeenCalledTimes(1)
    expect(db.analyse.findUnique).not.toHaveBeenCalled()
    expect(res).toEqual([false, true, true, false]) // a1 : auteur (auto-approbation interdite) ; TIC : pas gestionnaire
  })
})

describe('demanderAcceptationRegistre', () => {
  const etat = { graviteResiduelle: 3, vraisemblanceResiduelle: 4, taxonomieCode: null }
  const input = { organizationId: 'o1', cibleId: 'r1', libelle: 'Fraude', etat, demandeurId: 'u1', demandeurRole: 'RSSI' }
  it('enregistre l’instantané de la cotation dans le payload', async () => {
    db.demandeValidation.findFirst.mockResolvedValue(null)
    db.demandeValidation.createManyAndReturn.mockResolvedValue([{ id: 'd1', libelle: 'Fraude' }])
    const r = await demanderAcceptationRegistre(input)
    expect(r.existante).toBe(false)
    expect(db.demandeValidation.createManyAndReturn.mock.calls[0][0].data[0].payload).toEqual(etat)
  })
  it('demande en attente sur la même cotation : réutilisée', async () => {
    db.demandeValidation.findFirst.mockResolvedValue({ id: 'd0', payload: etat })
    const r = await demanderAcceptationRegistre(input)
    expect(r).toMatchObject({ existante: true, demande: { id: 'd0' } })
    expect(db.demandeValidation.updateMany).not.toHaveBeenCalled()
    expect(db.demandeValidation.createManyAndReturn).not.toHaveBeenCalled()
  })
  it('demande en attente sur une autre cotation : annulée puis remplacée', async () => {
    db.demandeValidation.findFirst.mockResolvedValueOnce({ id: 'd0', payload: { ...etat, graviteResiduelle: 2 } }).mockResolvedValue(null)
    db.demandeValidation.findMany.mockResolvedValue([{ id: 'd0', organizationId: 'o1', cibleId: 'r1', libelle: 'Fraude', demandeurId: 'u1', payload: { ...etat, graviteResiduelle: 2 } }])
    db.demandeValidation.updateMany.mockResolvedValue({ count: 1 })
    db.demandeValidation.createManyAndReturn.mockResolvedValue([{ id: 'd2', libelle: 'Fraude' }])
    const r = await demanderAcceptationRegistre(input)
    expect(db.demandeValidation.updateMany.mock.calls[0][0]).toMatchObject({ where: { id: { in: ['d0'] }, statut: 'EN_ATTENTE' }, data: { statut: 'ANNULEE', motifDecision: 'cible_modifiee' } })
    expect(r).toMatchObject({ existante: false, demande: { id: 'd2' } })
  })
})

describe('annulerDemandesRegistreObsoletes', () => {
  it('n’annule que les demandes en attente dont l’instantané diffère de la cotation actuelle', async () => {
    const etat = { graviteResiduelle: 5, vraisemblanceResiduelle: 5, taxonomieCode: null }
    db.demandeValidation.findMany.mockResolvedValue([
      { id: 'old', organizationId: 'o1', cibleId: 'r1', libelle: 'x', demandeurId: 'u1', payload: { graviteResiduelle: 3, vraisemblanceResiduelle: 4, taxonomieCode: null } },
      { id: 'same', organizationId: 'o1', cibleId: 'r1', libelle: 'x', demandeurId: 'u1', payload: etat },
    ])
    db.demandeValidation.updateMany.mockResolvedValue({ count: 1 })
    expect(await annulerDemandesRegistreObsoletes('r1', etat)).toBe(1)
    expect(db.demandeValidation.updateMany.mock.calls[0][0].where.id).toEqual({ in: ['old'] })
  })
  it('aucune obsolète : aucune écriture', async () => {
    db.demandeValidation.findMany.mockResolvedValue([])
    expect(await annulerDemandesRegistreObsoletes('r1', { graviteResiduelle: 1, vraisemblanceResiduelle: 1, taxonomieCode: null })).toBe(0)
    expect(db.demandeValidation.updateMany).not.toHaveBeenCalled()
  })
})

describe('ACCEPTATION_ECART_CONFORMITE (recette 2026-12-16, C-5)', () => {
  const demande = { id: 'dv1', organizationId: 'o1', type: 'ACCEPTATION_ECART_CONFORMITE', cibleId: 't1', libelle: 'Acceptation 5.15', payload: {}, statut: 'EN_ATTENTE', demandeurId: 'conf' }
  beforeEach(() => {
    db.demandeValidationFindUnique.mockResolvedValue(demande)
    db.demandeValidation.updateMany.mockResolvedValue({ count: 1 })
    db.conformiteTraitement.updateMany.mockResolvedValue({ count: 1 })
  })
  it('tranchée par la gouvernance de l’appétit (RSSI, RM, admin), pas par la conformité', async () => {
    expect(await peutTrancherLot([demande], async () => 'RSSI', 'moi')).toEqual([true])
    expect(await peutTrancherLot([demande], async () => 'CONFORMITE', 'moi')).toEqual([false])
  })
  it('approuvée : le traitement en attente devient ACTIVE', async () => {
    db.role.mockResolvedValue('RSSI')
    expect(await trancherDemande({ demandeId: 'dv1', userId: 'rssi', instanceRole: 'RSSI', decision: 'APPROUVER' })).toEqual({ ok: true, statut: 'APPROUVEE' })
    expect(db.conformiteTraitement.updateMany).toHaveBeenCalledWith({ where: { id: 't1', organizationId: 'o1', type: 'ACCEPTATION_RISQUE', statut: 'EN_ATTENTE_VALIDATION' }, data: { statut: 'ACTIVE' } })
  })
  it('rejetée : le traitement passe REJETE', async () => {
    db.role.mockResolvedValue('RSSI')
    expect(await trancherDemande({ demandeId: 'dv1', userId: 'rssi', instanceRole: 'RSSI', decision: 'REJETER', motif: 'Risque trop élevé' })).toEqual({ ok: true, statut: 'REJETEE' })
    expect(db.conformiteTraitement.updateMany).toHaveBeenCalledWith({ where: { id: 't1', organizationId: 'o1', type: 'ACCEPTATION_RISQUE', statut: 'EN_ATTENTE_VALIDATION' }, data: { statut: 'REJETE' } })
  })
  it('le demandeur ne valide pas sa propre acceptation', async () => {
    db.role.mockResolvedValue('RSSI')
    expect(await trancherDemande({ demandeId: 'dv1', userId: 'conf', instanceRole: 'RSSI', decision: 'APPROUVER' })).toMatchObject({ ok: false, error: 'auto_validation_interdite' })
  })
})
