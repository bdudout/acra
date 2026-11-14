// PUT /api/rapports/config — les gabarits réécrits ne suppriment pas les options golden propres à l'organisation (D14).
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { NextRequest } from 'next/server'
import { OPTIONS_GOLDEN_DEFAUT } from '@/lib/options-golden'

const m = vi.hoisted(() => ({ session: vi.fn(), scope: vi.fn(), cfg: vi.fn(), propre: vi.fn(), upsert: vi.fn(), cond: vi.fn(), audit: vi.fn(), rl: vi.fn() }))
vi.mock('next-auth', () => ({ getServerSession: m.session }))
vi.mock('@/lib/auth', () => ({ authOptions: {} }))
vi.mock('@/lib/prisma', () => ({ prisma: { organizationConfig: { findUnique: m.propre } } }))
vi.mock('@/lib/org-context.server', () => ({ getAnalyseScope: m.scope }))
vi.mock('@/lib/org-config.server', () => ({ getOrgConfig: m.cfg, upsertOrgConfig: m.upsert, upsertOrgConfigSiInchange: m.cond }))
vi.mock('@/lib/logger', () => ({ auditLog: m.audit, getClientIp: () => '127.0.0.1' }))
vi.mock('@/lib/rate-limit', () => ({ rateLimit: m.rl, rateLimitHeaders: () => ({}), LIMIT_API_WRITE: { limit: 30, windowMs: 60000 } }))
import { GET, PUT } from '@/app/api/rapports/config/route'

const NO_PARAMS = { params: Promise.resolve({}) }
const OPTS = { ...OPTIONS_GOLDEN_DEFAUT, qualiteReglementaire: 'AVERTISSEMENT' as const }

beforeEach(() => {
  vi.clearAllMocks()
  m.session.mockResolvedValue({ user: { id: 'u1', role: 'ADMIN' } })
  m.scope.mockResolvedValue({ activeOrgId: 'o1', role: 'ADMIN' })
  m.cfg.mockResolvedValue({ rapportsGrcActive: true, rapportsConfig: {} })
  m.propre.mockResolvedValue({ rapportsConfig: { optionsGolden: OPTS } })
  m.rl.mockResolvedValue({ allowed: true, remaining: 10, resetAt: 0 })
  m.cond.mockImplementation(async (id: string, data: object) => { m.upsert(id, data); return { id } })
})

describe('/api/rapports/config', () => {
  it('PUT : options golden propres conservées', async () => {
    const res = await PUT(new NextRequest('http://x/api/rapports/config', { method: 'PUT', body: JSON.stringify({ planifies: [{ code: 'R-TIC' }] }), headers: { 'content-type': 'application/json' } }), NO_PARAMS)
    expect(res.status).toBe(200)
    const ecrit = m.upsert.mock.calls[0][1].rapportsConfig
    expect(ecrit.optionsGolden).toEqual(OPTS)
    expect(ecrit.planifies).toEqual([{ code: 'R-TIC', frequence: 'ANNUEL' }])
  })
  it('PUT : modifiée entre la lecture et l\'écriture → 409 conflit_concurrent', async () => {
    m.cond.mockResolvedValue(null)
    const res = await PUT(new NextRequest('http://x/api/rapports/config', { method: 'PUT', body: JSON.stringify({}), headers: { 'content-type': 'application/json' } }), NO_PARAMS)
    expect(res.status).toBe(409)
    expect(await res.json()).toEqual({ error: 'conflit_concurrent' })
  })
  it('GET : D14d — accessible avec le seul module réglementaire', async () => {
    m.cfg.mockResolvedValue({ rapportsGrcActive: false, reglementaireActive: true, rapportsConfig: {} })
    expect((await GET(new NextRequest('http://x/api/rapports/config'), NO_PARAMS)).status).toBe(200)
    m.cfg.mockResolvedValue({ rapportsGrcActive: false, rapportsConfig: {} })
    expect((await GET(new NextRequest('http://x/api/rapports/config'), NO_PARAMS)).status).toBe(404)
  })
})
