// @vitest-environment node
// Donnée golden (G2d) : la clôture d'une campagne RCSA réécrit les cotations validées et le statut EVALUE au registre ;
// un risque validé dont un champ change ainsi redescend en BROUILLON, un risque inchangé garde son statut qualité.
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { NextRequest } from 'next/server'

const m = vi.hoisted(() => ({ session: vi.fn(), campFind: vi.fn(), evals: vi.fn(), riskMany: vi.fn(), riskUpdate: vi.fn(), campUpdate: vi.fn() }))
vi.mock('next-auth', () => ({ getServerSession: m.session }))
vi.mock('@/lib/auth', () => ({ authOptions: {} }))
vi.mock('@/lib/org-context.server', () => ({
  getAnalyseScope: vi.fn(async () => ({ role: 'RISK_MANAGER', activeOrgId: 'org1', scope: { visibleOrgIds: ['org1'], isSuperAdmin: false } })),
  roleSurRessource: vi.fn(async () => 'RISK_MANAGER'),
}))
vi.mock('@/lib/org-config.server', () => ({ getOrgConfig: vi.fn(async () => ({ registreRisquesActive: true, campagnesRcsaActive: true, secondeLigneActive: false })) }))
vi.mock('@/lib/logger', () => ({ auditLog: vi.fn(), getClientIp: () => '127.0.0.1' }))
vi.mock('@/lib/prisma', () => {
  const prisma: Record<string, unknown> = {
    campagne: { findFirst: m.campFind, update: m.campUpdate },
    campagneEvaluation: { findMany: m.evals },
    riskItem: { findMany: m.riskMany, update: m.riskUpdate },
  }
  prisma.$transaction = vi.fn(async (fn: (tx: unknown) => unknown) => fn(prisma))
  return { prisma }
})
import { PATCH } from '@/app/api/campagnes/[id]/route'

const cot = { graviteInherente: 3, vraisemblanceInherente: 2, graviteResiduelle: 2, vraisemblanceResiduelle: 2 }
const qualite = { statutQualite: 'VALIDE_4_YEUX', qualiteValideurIds: ['v1', 'v2'], qualiteValideLe: null }

beforeEach(() => {
  vi.clearAllMocks()
  m.session.mockResolvedValue({ user: { id: 'u1', role: 'RISK_MANAGER' } })
  m.campFind.mockResolvedValue({ id: 'c1', organizationId: 'org1', statut: 'OUVERTE' })
  m.evals.mockResolvedValue([
    { id: 'e1', riskItemId: 'r1', statut: 'VALIDEE', ...cot },
    { id: 'e2', riskItemId: 'r2', statut: 'VALIDEE', ...cot, vraisemblanceResiduelle: 3 },
  ])
  m.riskMany.mockResolvedValue([
    { id: 'r1', organizationId: 'org1', statut: 'EVALUE', ...cot, ...qualite },
    { id: 'r2', organizationId: 'org1', statut: 'EVALUE', ...cot, ...qualite },
  ])
  m.riskUpdate.mockResolvedValue({})
  m.campUpdate.mockResolvedValue({ id: 'c1', statut: 'CLOTUREE' })
})

describe('PATCH /api/campagnes/[id] — clôture et donnée golden', () => {
  it('risque dont la cotation change → BROUILLON ; risque inchangé → statut qualité conservé', async () => {
    const res = await PATCH(new NextRequest('http://x/api/campagnes/c1', { method: 'PATCH', body: JSON.stringify({ statut: 'CLOTUREE' }) }), { params: Promise.resolve({ id: 'c1' }) })
    expect(res!.status).toBe(200)
    const parId = Object.fromEntries(m.riskUpdate.mock.calls.map(([a]) => [a.where.id, a.data]))
    // K4 (recette 2026-12-16) : un risque à cotation inchangée n'est plus réécrit du tout.
    expect(parId.r1).toBeUndefined()
    expect(parId.r2).toMatchObject({ vraisemblanceResiduelle: 3, statutQualite: 'BROUILLON', qualiteValideurIds: [] })
    expect(m.riskMany).toHaveBeenCalledWith({ where: { id: { in: ['r1', 'r2'] }, organizationId: 'org1' } })
  })
  it('K4 : un risque ACCEPTE (quatre yeux) à cotation inchangée garde statut et qualité ; un risque TRAITE recoté garde son statut', async () => {
    m.riskMany.mockResolvedValue([
      { id: 'r1', organizationId: 'org1', statut: 'ACCEPTE', ...cot, ...qualite },
      { id: 'r2', organizationId: 'org1', statut: 'TRAITE', ...cot, ...qualite },
    ])
    const res = await PATCH(new NextRequest('http://x/api/campagnes/c1', { method: 'PATCH', body: JSON.stringify({ statut: 'CLOTUREE' }) }), { params: Promise.resolve({ id: 'c1' }) })
    expect(res!.status).toBe(200)
    const parId = Object.fromEntries(m.riskUpdate.mock.calls.map(([a]) => [a.where.id, a.data]))
    expect(parId.r1).toBeUndefined()
    expect(parId.r2).not.toHaveProperty('statut')
    expect(parId.r2).toMatchObject({ vraisemblanceResiduelle: 3 })
    expect(m.campUpdate).toHaveBeenCalled()
  })
})
