// @vitest-environment node
// Audit 2026-12-23, constat 14 : export global journalisé ; la confirmation MFA ne renvoie aucun secret ;
// consulter la corbeille ne supprime rien (la purge à 30 jours est faite par la tâche quotidienne de nettoyage).
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { NextRequest } from 'next/server'

const m = vi.hoisted(() => ({
  user: { id: 'u1', role: 'SUPER_ADMIN' }, audit: vi.fn(), analyses: vi.fn(), delA: vi.fn(async (..._a: unknown[]) => ({ count: 2 })), delE: vi.fn(async (..._a: unknown[]) => ({ count: 1 })),
  politique: { id: 'global', mfaEnabled: true, mfaPendingConfirmation: true, smsApiKey: 'enc:CLE', smsApiSecret: 'enc:SECRET' },
}))
vi.mock('next-auth', () => ({ getServerSession: vi.fn(async () => ({ user: m.user })) }))
vi.mock('@/lib/auth', () => ({ authOptions: {} }))
vi.mock('@/lib/prisma', () => ({ prisma: {
  analyse: { findMany: m.analyses, deleteMany: m.delA }, elementSupprime: { findMany: vi.fn(async () => []), deleteMany: m.delE },
  passwordPolicy: { findUnique: vi.fn(async () => m.politique), update: vi.fn(async () => ({ ...m.politique, mfaPendingConfirmation: false })) },
} }))
vi.mock('@/lib/org-context.server', () => ({
  getAnalyseScope: vi.fn(async () => ({ role: 'ADMIN', activeOrgId: 'orgA', scope: { visibleOrgIds: ['orgA'], isSuperAdmin: false } })),
  getAdminOrgIds: vi.fn(async () => ({ all: true, ids: [] })), analyseAccessWhere: vi.fn(), getEffectiveRoleForOrg: vi.fn(),
}))
vi.mock('@/lib/logger', () => ({ auditLog: m.audit, getClientIp: () => '1.2.3.4' }))
vi.mock('@/lib/taches.server', () => ({ executerTache: (_t: string, _d: string, fn: () => Promise<Response>) => fn() }))
vi.mock('@/lib/cron-verrou.server', () => ({ avecVerrouCron: async (_t: string, fn: () => Promise<unknown>) => ({ execute: true, resultat: await fn() }) }))
vi.mock('@/lib/cache-cleanup.instance.server', () => ({ getCleanupSettings: vi.fn(async () => ({ autoCleanup: false })), executeInstanceCleanup: vi.fn() }))
vi.mock('@/lib/storage-usage.server', () => ({ recordDailyStorageSnapshot: vi.fn(async () => null) }))

import { GET as EXPORT_ORG } from '@/app/api/export/org/route'
import { POST as CONFIRMER } from '@/app/api/admin/password-policy/confirm/route'
import { GET as CORBEILLE } from '@/app/api/admin/recovery/route'
import { POST as CRON } from '@/app/api/cron/cleanup/route'

beforeEach(() => { vi.clearAllMocks(); m.analyses.mockResolvedValue([{ id: 'a1' }, { id: 'a2' }]) })

it('export de toutes les analyses : journalisé avec le volume et l’organisation', async () => {
  expect((await EXPORT_ORG(new NextRequest('http://x'))).status).toBe(200)
  expect(m.audit).toHaveBeenCalledWith('EXPORT', expect.objectContaining({ userId: 'u1', organizationId: 'orgA', ip: '1.2.3.4', details: { format: 'json', portee: 'organisation', nombre: 2, analyseIds: ['a1', 'a2'] } }))
})
it('confirmation MFA : secrets SMS masqués, même chiffrés', async () => {
  const texte = await (await CONFIRMER(new NextRequest('http://x', { method: 'POST' }))).text()
  expect(texte).toContain('"mfaPendingConfirmation":false')
  expect(texte).not.toContain('enc:')
})
describe('corbeille', () => {
  it('GET : aucune suppression', async () => {
    m.analyses.mockResolvedValue([])
    expect((await CORBEILLE(new NextRequest('http://x'))).status).toBe(200)
    expect(m.delA).not.toHaveBeenCalled(); expect(m.delE).not.toHaveBeenCalled()
  })
  it('tâche quotidienne : purge les seuls éléments de plus de 30 jours, même si le nettoyage du cache est désactivé ; journalisée', async () => {
    process.env.CRON_SECRET = 'secret-secret-secret'
    const res = await CRON(new NextRequest('http://x', { method: 'POST', headers: { authorization: 'Bearer secret-secret-secret', 'x-cron-secret': 'secret-secret-secret' } }))
    expect(res.status).toBe(200)
    const seuil = (m.delA.mock.calls[0][0] as { where: { deletedAt: { not: null; lte: Date } } }).where.deletedAt
    expect(seuil.not).toBeNull()
    expect(Math.round((Date.now() - seuil.lte.getTime()) / 86_400_000)).toBe(30)
    expect(m.delE).toHaveBeenCalledTimes(1)
    expect(m.audit).toHaveBeenCalledWith('ANALYSE_PURGED', expect.objectContaining({ details: { origine: 'retention', analyses: 2, elements: 1 } }))
  })
})
