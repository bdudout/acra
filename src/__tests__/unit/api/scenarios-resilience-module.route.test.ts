/** SEC-7 : PUT/DELETE d'un scénario sévère exigent le module réglementaire actif (comme la création). */
import { beforeEach, describe, expect, it, vi } from 'vitest'

const state = vi.hoisted(() => ({ active: true }))
const db = vi.hoisted(() => ({ scenarioSevere: { findFirst: vi.fn(), update: vi.fn(), delete: vi.fn() } }))

vi.mock('next-auth', () => ({ getServerSession: vi.fn(async () => ({ user: { id: 'u1', role: 'RSSI' } })) }))
vi.mock('@/lib/auth', () => ({ authOptions: {} }))
vi.mock('@/lib/prisma', () => ({ prisma: db }))
vi.mock('@/lib/org-context.server', () => ({ getAnalyseScope: vi.fn(async () => ({ role: 'RSSI', activeOrgId: 'org1' })), getEffectiveRoleForOrg: vi.fn(async () => 'RSSI'), getAccessibleOrgIds: vi.fn(async () => ({ all: false, ids: ['org1'] })) }))
vi.mock('@/lib/org-config.server', () => ({ getOrgConfig: vi.fn(async () => ({ reglementaireActive: state.active })) }))
vi.mock('@/lib/logger', () => ({ auditLog: vi.fn(), getClientIp: () => '' }))

import { PUT, DELETE } from '@/app/api/resilience/scenarios/[id]/route'

const ctx = { params: Promise.resolve({ id: 's1' }) }
const req = (body: unknown = {}) => ({ json: async () => body, headers: new Headers(), nextUrl: new URL('http://x/api'), url: 'http://x/api' }) as never

beforeEach(() => {
  vi.clearAllMocks(); state.active = true
  db.scenarioSevere.findFirst.mockResolvedValue({ id: 's1' })
})

describe('scénarios sévères [id] — module réglementaire', () => {
  it('PUT : 403 module_inactive, sans écriture', async () => {
    state.active = false
    const r = (await PUT(req({}), ctx))!
    expect(r.status).toBe(403)
    expect((await r.json()).error).toBe('module_inactive')
    expect(db.scenarioSevere.update).not.toHaveBeenCalled()
  })
  it('DELETE : 403 module_inactive, sans suppression', async () => {
    state.active = false
    const r = (await DELETE(req(), ctx))!
    expect(r.status).toBe(403)
    expect((await r.json()).error).toBe('module_inactive')
    expect(db.scenarioSevere.delete).not.toHaveBeenCalled()
  })
  it('DELETE : module actif → supprimé', async () => {
    const r = (await DELETE(req(), ctx))!
    expect(r.status).toBe(200)
    expect(db.scenarioSevere.delete).toHaveBeenCalled()
  })
})
