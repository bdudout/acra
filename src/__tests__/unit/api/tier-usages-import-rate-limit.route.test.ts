// @vitest-environment node
// Relecture 1.0.6, constat 11 : la limite de débit `excel-parse` s'applique AVANT la lecture du corps (≤ 14 Mo).
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { NextRequest } from 'next/server'

const m = vi.hoisted(() => ({ session: vi.fn(), scope: vi.fn(), cfg: vi.fn(), rl: vi.fn(), audit: vi.fn(), usages: vi.fn() }))
vi.mock('next-auth', () => ({ getServerSession: m.session }))
vi.mock('@/lib/auth', () => ({ authOptions: {} }))
vi.mock('@/lib/org-context.server', () => ({ getAnalyseScope: m.scope }))
vi.mock('@/lib/org-config.server', () => ({ getOrgConfig: m.cfg }))
vi.mock('@/lib/rate-limit', () => ({ rateLimit: m.rl, rateLimitHeaders: () => ({}), LIMIT_EXCEL_PARSE: { limit: 30, windowMs: 600_000 } }))
vi.mock('@/lib/logger', () => ({ auditLog: m.audit, getClientIp: () => '127.0.0.1' }))
vi.mock('@/lib/prisma', () => ({ prisma: { tierServiceUsage: { findMany: m.usages }, $transaction: vi.fn() } }))
import { POST } from '@/app/api/tier-registry/usages/import/route'

const req = (body: string) => new NextRequest('http://x/api/tier-registry/usages/import', { method: 'POST', body })
const CSV = { filename: 'usages.csv', data: Buffer.from('Tiers;Offre\nAcme;Cloud\n', 'utf8').toString('base64'), dryRun: true }

beforeEach(() => {
  vi.clearAllMocks()
  m.session.mockResolvedValue({ user: { id: 'u1', role: 'ANALYSTE' } })
  m.scope.mockResolvedValue({ activeOrgId: 'org1', role: 'RSSI' })
  m.cfg.mockResolvedValue({ reglementaireActive: true })
  m.rl.mockResolvedValue({ allowed: true, remaining: 10, resetAt: 0 })
  m.usages.mockResolvedValue([])
})

describe('POST /api/tier-registry/usages/import — limite de débit', () => {
  it('débit épuisé : 429 sans lire le corps de la requête', async () => {
    m.rl.mockResolvedValue({ allowed: false, remaining: 0, resetAt: 1 })
    const r = req(JSON.stringify(CSV))
    const res = await POST(r)
    expect(res.status).toBe(429)
    expect(await res.json()).toEqual({ error: 'excel_rate_limited' })
    expect(r.bodyUsed).toBe(false)
    expect(m.rl).toHaveBeenCalledWith('excel-parse:u1', 30, 600_000)
  })
  it('débit épuisé : 429 même si le corps est invalide (la limite passe avant la validation)', async () => {
    m.rl.mockResolvedValue({ allowed: false, remaining: 0, resetAt: 1 })
    expect((await POST(req('pas du json'))).status).toBe(429)
  })
  it('débit disponible : le corps est lu et traité', async () => {
    const res = await POST(req(JSON.stringify(CSV)))
    expect(res.status).toBe(200)
    expect(m.rl).toHaveBeenCalledTimes(1)
  })
})
