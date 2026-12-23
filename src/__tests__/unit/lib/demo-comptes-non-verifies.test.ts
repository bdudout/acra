// Des inscriptions jamais vérifiées ne doivent ni saturer le plafond d'organisations, ni rester en base.
import { beforeEach, describe, expect, it, vi } from 'vitest'

const m = vi.hoisted(() => ({
  orgCount: vi.fn(async (_a: unknown) => 3), findMany: vi.fn(), deleteUsers: vi.fn(async (_a: unknown) => ({ count: 1 })),
  membres: vi.fn(async (_a: unknown) => 0), tx: vi.fn(async (_a: unknown) => []), config: vi.fn(),
}))
vi.mock('@/lib/prisma', () => {
  const suppr = { deleteMany: vi.fn(), delete: vi.fn() }
  return { prisma: {
    configuration: { findUnique: m.config },
    organization: { count: m.orgCount, delete: suppr.delete }, user: { findMany: m.findMany, deleteMany: m.deleteUsers },
    orgMembership: { count: m.membres }, $transaction: m.tx,
    analyse: suppr, tierServiceUsage: suppr, tierContractBeneficiary: suppr, arrangementTic: suppr, tierService: suppr, tier: suppr,
  } }
})
vi.mock('@/lib/logger', () => ({ auditLog: vi.fn(), logger: { error: vi.fn() } }))
vi.mock('@/lib/email', () => ({ sendEmail: vi.fn() }))

import { activeDemoOrgCount, purgeComptesNonVerifies, __resetInstanceModeCache } from '@/lib/demo-server'

const now = new Date('2026-12-23T12:00:00Z')
const compte = (id: string, orgs: { id: string; membres: string[] }[]) =>
  ({ id, memberships: orgs.map(o => ({ organization: { id: o.id, membres: o.membres.map(userId => ({ userId })) } })) })

beforeEach(() => {
  vi.stubEnv('ACRA_DEMO_MODE', 'true'); __resetInstanceModeCache()
  m.config.mockResolvedValue({ instanceMode: 'DEMO' })
  m.findMany.mockReset().mockResolvedValue([]); m.deleteUsers.mockClear().mockResolvedValue({ count: 1 }); m.tx.mockReset().mockResolvedValue([])
})

it('le plafond ignore les organisations dont tous les membres sont en attente de vérification', async () => {
  await activeDemoOrgCount()
  const { where } = m.orgCount.mock.calls[0][0] as { where: Record<string, unknown> }
  expect(where).toMatchObject({ actif: true, id: { not: 'global' } })
  expect(where.NOT).toEqual({ membres: { some: {}, every: { user: { emailVerificationRequired: true, emailVerified: null, lastLoginAt: null } } } })
})

describe('purgeComptesNonVerifies', () => {
  it('ne vise que les inscriptions en attente depuis plus de 24 h, sans analyse', async () => {
    await purgeComptesNonVerifies(now)
    const { where } = m.findMany.mock.calls[0][0]
    expect(where).toMatchObject({ emailVerificationRequired: true, emailVerified: null, lastLoginAt: null, createdAt: { lt: new Date('2026-12-22T12:00:00Z') }, analyses: { none: {} } })
  })
  it('supprime le compte (sous condition) puis son organisation', async () => {
    m.findMany.mockResolvedValue([compte('u1', [{ id: 'o1', membres: ['u1'] }])])
    expect(await purgeComptesNonVerifies(now)).toEqual({ comptes: 1, orgIds: ['o1'], failed: [] })
    expect((m.deleteUsers.mock.calls[0][0] as { where: unknown }).where).toMatchObject({ id: 'u1', emailVerified: null })
  })
  it('organisation partagée avec un autre compte → rien n’est touché', async () => {
    m.findMany.mockResolvedValue([compte('u1', [{ id: 'o1', membres: ['u1', 'u2'] }])])
    expect(await purgeComptesNonVerifies(now)).toEqual({ comptes: 0, orgIds: [], failed: [] })
    expect(m.deleteUsers).not.toHaveBeenCalled()
  })
  it('compte vérifié entre-temps → organisation conservée', async () => {
    m.findMany.mockResolvedValue([compte('u1', [{ id: 'o1', membres: ['u1'] }])]); m.deleteUsers.mockResolvedValue({ count: 0 })
    expect(await purgeComptesNonVerifies(now)).toEqual({ comptes: 0, orgIds: [], failed: [] })
    expect(m.tx).not.toHaveBeenCalled()
  })
  it('un échec n’arrête pas les suivants', async () => {
    m.findMany.mockResolvedValue([compte('u1', [{ id: 'o1', membres: ['u1'] }]), compte('u2', [{ id: 'o2', membres: ['u2'] }])])
    m.tx.mockRejectedValueOnce(new Error('fk'))
    expect(await purgeComptesNonVerifies(now)).toEqual({ comptes: 2, orgIds: ['o2'], failed: ['o1'] })
  })
  it('hors instance de démo prouvée : aucune suppression', async () => {
    m.config.mockResolvedValue({ instanceMode: 'PROD' })
    expect(await purgeComptesNonVerifies(now)).toEqual({ comptes: 0, orgIds: [], failed: [] })
    expect(m.findMany).not.toHaveBeenCalled()
  })
})
