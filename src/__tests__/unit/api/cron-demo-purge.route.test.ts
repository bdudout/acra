import { describe, it, expect, vi, beforeEach } from 'vitest'

const m = vi.hoisted(() => ({
  isDemoInstance: vi.fn(async () => true),
  warn: vi.fn(async () => ({ warned: 0, orgIds: [] as string[] })),
  purge: vi.fn(async () => ({ purged: 0, orgIds: [] as string[], failed: [] as string[] })),
  audit: vi.fn(async () => {}),
}))
vi.mock('@/lib/cron-route.server', () => ({ cronRoute: (_n: string, h: (req: unknown) => unknown) => h }))
vi.mock('@/lib/demo-server', () => ({ isDemoInstance: m.isDemoInstance, warnExpiringDemoOrgs: m.warn, purgeExpiredDemoOrgs: m.purge }))
vi.mock('@/lib/logger', () => ({ auditLog: m.audit }))

import { POST } from '@/app/api/cron/demo-purge/route'

const appel = () => (POST as unknown as (r: unknown) => Promise<Response>)({})

describe('POST /api/cron/demo-purge', () => {
  beforeEach(() => { m.audit.mockClear() })

  it('expose et audite les organisations en échec', async () => {
    m.purge.mockResolvedValueOnce({ purged: 1, orgIds: ['ok'], failed: ['ko'] })
    const res = await appel()
    expect(await res.json()).toEqual({ ok: true, warned: 0, purged: 1, failed: 1, failedOrgIds: ['ko'] })
    expect(m.audit).toHaveBeenCalledWith('DEMO_ORG_PURGED', expect.objectContaining({ details: { purged: 1, orgIds: ['ok'] } }))
    expect(m.audit).toHaveBeenCalledWith('DEMO_ORG_PURGE_FAILED', expect.objectContaining({ details: { failed: 1, orgIds: ['ko'] } }))
  })

  it('n\'audite aucun échec quand tout est purgé', async () => {
    m.purge.mockResolvedValueOnce({ purged: 0, orgIds: [], failed: [] })
    const res = await appel()
    expect((await res.json()).failed).toBe(0)
    expect(m.audit).not.toHaveBeenCalled()
  })

  it('refuse hors instance de démo', async () => {
    m.isDemoInstance.mockResolvedValueOnce(false)
    expect((await appel()).status).toBe(400)
  })
})
