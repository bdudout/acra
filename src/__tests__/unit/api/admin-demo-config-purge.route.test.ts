/**
 * POST /api/admin/demo-config { action: 'purge' } — purge manuelle par le super-admin.
 * Comme la route cron, elle expose les organisations en échec (`failed`, `failedOrgIds`)
 * et audite `DEMO_ORG_PURGE_FAILED` ; une purge sans échec n'audite aucun échec.
 */
import { beforeEach, describe, it, expect, vi } from 'vitest'

const m = vi.hoisted(() => ({
  purge: vi.fn(async () => ({ purged: 0, orgIds: [] as string[], failed: [] as string[] })),
  audit: vi.fn(async () => {}),
  isDemo: vi.fn(async () => true),
}))

vi.mock('@/lib/route-guard.server', () => ({
  requireInstanceAdmin: vi.fn(async () => ({ error: null, session: { user: { id: 'sa', role: 'SUPER_ADMIN' } }, user: { id: 'sa' } })),
}))
vi.mock('@/lib/prisma', () => ({
  prisma: {
    configuration: { findUnique: vi.fn(async () => null) },
    organization: { findMany: vi.fn(async () => []) },
  },
}))
vi.mock('@/lib/configuration-server', () => ({ updateGlobalConfiguration: vi.fn() }))
vi.mock('@/lib/logger', () => ({ auditLog: m.audit, getClientIp: vi.fn(() => '10.0.0.1') }))
vi.mock('@/lib/demo-server', () => ({
  isDemoInstance: m.isDemo,
  getDemoConfig: vi.fn(async () => ({ inactivityDays: 30, hardCapDays: 90, warningDays: 7, maxAnalysesPerOrg: 50, maxActiveOrgs: 200 })),
  purgeExpiredDemoOrgs: m.purge,
}))

import { POST } from '@/app/api/admin/demo-config/route'

const purger = () => POST(new Request('http://test.local/api/admin/demo-config', {
  method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ action: 'purge' }),
}) as never)

describe('POST /api/admin/demo-config — purge manuelle', () => {
  beforeEach(() => { m.audit.mockClear() })

  it('expose et audite les organisations en échec', async () => {
    m.purge.mockResolvedValueOnce({ purged: 1, orgIds: ['ok'], failed: ['ko'] })
    const res = await purger()
    expect(res.status).toBe(200)
    expect(await res.json()).toMatchObject({ ok: true, purged: 1, failed: 1, failedOrgIds: ['ko'] })
    expect(m.audit).toHaveBeenCalledWith('DEMO_ORG_PURGED', expect.objectContaining({ details: { purged: 1, orgIds: ['ok'], manual: true } }))
    expect(m.audit).toHaveBeenCalledWith('DEMO_ORG_PURGE_FAILED', expect.objectContaining({
      userId: 'sa', targetType: 'organization', details: { failed: 1, orgIds: ['ko'], manual: true },
    }))
  })

  it('sans échec : failed = 0 et aucun audit d\'échec', async () => {
    m.purge.mockResolvedValueOnce({ purged: 2, orgIds: ['a', 'b'], failed: [] })
    const res = await purger()
    expect(await res.json()).toMatchObject({ purged: 2, failed: 0, failedOrgIds: [] })
    expect(m.audit).not.toHaveBeenCalledWith('DEMO_ORG_PURGE_FAILED', expect.anything())
  })

  it('refuse hors instance de démo', async () => {
    m.isDemo.mockResolvedValueOnce(false)
    expect((await purger()).status).toBe(403)
    expect(m.purge).toHaveBeenCalledTimes(2) // seulement les deux purges précédentes
  })
})
