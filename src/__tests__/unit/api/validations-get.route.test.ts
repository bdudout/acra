// Lot G2c-3 (relecture) : GET /api/validations ne montre une demande qualité portant sur une analyse (ou un de ses
// risques) qu'à qui peut voir cette analyse (canViewAnalyse, rôle effectif dans l'org) ou à son demandeur.
import { beforeEach, describe, expect, it, vi } from 'vitest'

const h = vi.hoisted(() => {
  const base = { organizationId: 'orgA', statut: 'EN_ATTENTE', libelle: 'L', createdAt: new Date('2026-11-01'), decideLe: null, motifDecision: null, valideurId: null, demandeurId: 'u9' }
  const demandes = [
    { ...base, id: 'd1', type: 'VALIDATION_4_YEUX', cibleId: 'aVisible', payload: { cibleType: 'ANALYSE', etape: 1 } },
    { ...base, id: 'd2', type: 'VALIDATION_4_YEUX', cibleId: 'aCachee', payload: { cibleType: 'ANALYSE', etape: 1 } },
    { ...base, id: 'd3', type: 'REVUE_DONNEE', cibleId: 'rCache', payload: { cibleType: 'RISQUE', motif: 'AUTRE' } },
    { ...base, id: 'd4', type: 'REVUE_DONNEE', cibleId: 'rCache', payload: { cibleType: 'RISQUE', motif: 'DOUBLON' }, demandeurId: 'u1' },
    { ...base, id: 'd5', type: 'SUPPRESSION_CONTRAT_TIC', cibleId: 'c1', payload: {} },
    { ...base, id: 'd6', type: 'VALIDATION_4_YEUX', cibleId: 'i1', payload: { cibleType: 'INCIDENT', etape: 1 } },
    { ...base, id: 'd7', type: 'VALIDATION_4_YEUX', cibleId: 'aDisparue', payload: { cibleType: 'ANALYSE', etape: 1 } },
  ]
  const prisma = {
    demandeValidation: { findMany: vi.fn(async () => demandes) },
    user: { findMany: vi.fn(async () => []) },
    risque: { findMany: vi.fn(async () => [{ id: 'rCache', analyseId: 'aCachee' }]) },
    analyse: { findMany: vi.fn(async () => [
      { id: 'aVisible', organizationId: 'orgA', userId: 'u1', statut: 'EN_COURS', accesUtilisateurs: [] },
      { id: 'aCachee', organizationId: 'orgA', userId: 'u2', statut: 'EN_COURS', accesUtilisateurs: [] },
    ]) },
  }
  const getOrgConfig = vi.fn(async () => ({ quatreYeuxNiveau: 'DESACTIVE', quatreYeuxActions: [] as string[] }))
  return { prisma, getOrgConfig }
})

vi.mock('next-auth', () => ({ getServerSession: vi.fn(async () => ({ user: { id: 'u1', role: 'ANALYSTE' } })) }))
vi.mock('@/lib/auth', () => ({ authOptions: {} }))
vi.mock('@/lib/prisma', () => ({ prisma: h.prisma }))
vi.mock('@/lib/org-config.server', () => ({ getOrgConfig: h.getOrgConfig }))
vi.mock('@/lib/org-context.server', () => ({
  getAnalyseScope: vi.fn(async () => ({ scope: { visibleOrgIds: ['orgA'], isSuperAdmin: false } })),
  roleSurRessource: vi.fn(async () => 'ANALYSTE'),
}))
// Ce test porte sur la visibilité des ANALYSES (demandesVisibles) ; le droit de trancher (SEC-5) a son propre test.
vi.mock('@/lib/double-validation.server', () => ({ peutTrancher: vi.fn(async () => false), peutTrancherLot: vi.fn(async (ds: unknown[]) => ds.map(() => true)) }))

import { GET } from '@/app/api/validations/route'

beforeEach(() => vi.clearAllMocks())

describe('GET /api/validations — demandes qualité sur une analyse', () => {
  it('masque les demandes sur une analyse invisible (ou ses risques), sauf pour leur demandeur', async () => {
    const res = await GET()
    expect(res.status).toBe(200)
    const ids = (await res.json()).demandes.map((d: { id: string }) => d.id)
    expect(ids).toEqual(['d1', 'd4', 'd5', 'd6'])
    // Analyses concernées chargées en une seule requête.
    expect(h.prisma.analyse.findMany).toHaveBeenCalledTimes(1)
    expect(h.prisma.analyse.findMany).toHaveBeenCalledWith(expect.objectContaining({ where: { id: { in: expect.arrayContaining(['aVisible', 'aCachee', 'aDisparue']) } } }))
  })
})

describe('GET /api/validations — étapes calculées et périmètre du quatre yeux (audit UX B1)', () => {
  it('quatre yeux désactivé : 1 étape, quatreYeux=false ; configuration lue une fois par organisation', async () => {
    const lignes = (await (await GET()).json()).demandes as { id: string; etape: number | null; etapes: number | null; quatreYeux: boolean | null }[]
    expect(lignes.find(l => l.id === 'd6')).toMatchObject({ etape: 1, etapes: 1, quatreYeux: false })
    expect(lignes.find(l => l.id === 'd5')).toMatchObject({ etapes: null, quatreYeux: null })
    expect(h.getOrgConfig).toHaveBeenCalledTimes(1)
  })
  it('quatre yeux limité aux incidents : incident en 2 étapes, analyse hors périmètre', async () => {
    h.getOrgConfig.mockResolvedValueOnce({ quatreYeuxNiveau: 'LIMITE', quatreYeuxActions: ['INCIDENT'] })
    const lignes = (await (await GET()).json()).demandes as { id: string; etapes: number | null; quatreYeux: boolean | null }[]
    expect(lignes.find(l => l.id === 'd6')).toMatchObject({ etapes: 2, quatreYeux: true })
    expect(lignes.find(l => l.id === 'd1')).toMatchObject({ etapes: 1, quatreYeux: false })
  })
})
