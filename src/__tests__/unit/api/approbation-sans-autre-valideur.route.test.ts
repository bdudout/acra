// Recette 2026-12-23, B2 — parcours serveur : valider seul, puis rouvrir ; refus dès qu'un autre valideur existe.
import { beforeEach, describe, expect, it, vi } from 'vitest'

const m = vi.hoisted(() => ({ session: vi.fn(), role: vi.fn(), rows: vi.fn(), count: vi.fn(async () => 1) }))
vi.mock('next-auth', () => ({ getServerSession: m.session }))
vi.mock('@/lib/auth', () => ({ authOptions: {} }))
vi.mock('@/lib/prisma', () => ({ prisma: {
  analyse: { findFirst: vi.fn(), update: vi.fn(async () => ({ id: 'a' })) },
  revisionAnalyse: { create: vi.fn(async () => ({ id: 'r1' })) },
  organization: { findUnique: vi.fn(async () => ({ path: '/g/o/' })) },
  orgMembership: { findMany: m.rows },
  $transaction: vi.fn(async (ops: unknown[]) => Promise.all(ops)),
} }))
vi.mock('@/lib/org-context.server', () => ({ analyseAccessWhere: vi.fn(async () => ({})), getEffectiveRoleForOrg: m.role, countOrgMembers: m.count }))
vi.mock('@/lib/org-config.server', () => ({
  getOrgConfig: vi.fn(async () => ({ gelApresAcceptationActive: false })),
  optionsStructure: vi.fn(async () => ({ petiteStructure: false, interdireAutoApprobation: true })),
}))
vi.mock('@/lib/rate-limit', () => ({ rateLimit: vi.fn(async () => ({ allowed: true, remaining: 9, resetAt: 0 })), rateLimitHeaders: () => ({}), LIMIT_API_WRITE: { limit: 100, windowMs: 1 } }))
vi.mock('@/lib/logger', () => ({ auditLog: vi.fn(async () => {}), getClientIp: vi.fn(() => '') }))

import { PATCH } from '@/app/api/analyses/[id]/route'
import { POST as REVISER } from '@/app/api/analyses/[id]/revisions/route'
import { POST as APPROBATION } from '@/app/api/analyses/[id]/approbation/route'
import { prisma } from '@/lib/prisma'
import { auditLog } from '@/lib/logger'

const APPROUVEE = {
  id: 'a', nom: 'A', userId: 'auteur', organizationId: 'org1', statut: 'APPROUVE', deletedAt: null, approbateurId: 'auteur',
  approuveLe: new Date('2026-12-22'), versionMajeure: 1, versionMineure: 0, risquesResiduelsStatut: null, accesUtilisateurs: [],
}
const params = { params: Promise.resolve({ id: 'a' }) }
const req = (body: unknown) => ({ json: async () => body }) as never
const voies = {
  patch: () => PATCH(req({ statut: 'EN_COURS' }), params),
  annuler: () => APPROBATION(req({ action: 'ANNULER' }), params),
  reviser: () => REVISER(req({ cycle: 'OPERATIONNEL' }), params),
}
const moi = { userId: 'auteur', role: 'ADMIN', scope: 'NODE', organization: { path: '/g/o/' } }
const rmParent = { userId: 'rm', role: 'RISK_MANAGER', scope: 'SUBTREE', organization: { path: '/g/' } }

beforeEach(() => {
  vi.clearAllMocks()
  m.session.mockResolvedValue({ user: { id: 'auteur', role: 'ADMIN' } })
  m.role.mockResolvedValue('ADMIN')
  m.rows.mockResolvedValue([moi])
  vi.mocked(prisma.analyse.findFirst).mockResolvedValue(APPROUVEE as never)
})

describe('auteur seul dans son organisation', () => {
  it.each([['patch', 'ANALYSE_APPROVAL_REVOKED'], ['annuler', 'ANALYSE_APPROVAL_REVOKED'], ['reviser', 'ANALYSE_REVISED']] as const)('%s : réouverture permise et journalisée comme dérogation', async (voie, action) => {
    expect((await voies[voie]()).status).toBe(200)
    expect(vi.mocked(prisma.analyse.update).mock.calls[0][0].data).toMatchObject({ statut: 'EN_COURS', approuveLe: null })
    expect(auditLog).toHaveBeenCalledWith(action, expect.objectContaining({ userId: 'auteur', details: expect.objectContaining({ sansAutreValideur: true }) }))
  })
  it('VALIDER reste possible', async () => {
    vi.mocked(prisma.analyse.findFirst).mockResolvedValue({ ...APPROUVEE, statut: 'EN_COURS', approuveLe: null } as never)
    expect((await APPROBATION(req({ action: 'VALIDER' }), params)).status).toBe(200)
  })
})

describe('un autre valideur éligible existe (hérité de l’organisation parente)', () => {
  beforeEach(() => { m.rows.mockResolvedValue([moi, rmParent]) })
  it.each(['patch', 'annuler', 'reviser'] as const)('%s : 403, rien écrit', async voie => {
    expect((await voies[voie]()).status).toBe(403)
    expect(prisma.analyse.update).not.toHaveBeenCalled()
  })
  it('VALIDER : 403 (le quatre yeux est possible)', async () => {
    vi.mocked(prisma.analyse.findFirst).mockResolvedValue({ ...APPROUVEE, statut: 'EN_COURS', approuveLe: null } as never)
    expect((await APPROBATION(req({ action: 'VALIDER' }), params)).status).toBe(403)
    expect(prisma.analyse.update).not.toHaveBeenCalled()
  })
  it('approbateur habilité : réouverture sans mention de dérogation', async () => {
    m.session.mockResolvedValue({ user: { id: 'rm', role: 'RISK_MANAGER' } })
    m.role.mockResolvedValue('RISK_MANAGER')
    expect((await voies.patch()).status).toBe(200)
    expect(vi.mocked(auditLog).mock.calls[0]?.[1]?.details).not.toHaveProperty('sansAutreValideur')
  })
})
