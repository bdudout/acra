// File d'entrée MCP (GET /api/mcp-proposals) : propositions EN_ATTENTE de l'organisation active, sans les échues
// (le cron les passera en EXPIREE), avec leur nature et leur échéance.
import { describe, it, expect, vi, beforeEach } from 'vitest'

const m = vi.hoisted(() => ({ findMany: vi.fn(), analyses: vi.fn(async () => []), org: vi.fn(async () => null) }))
vi.mock('next-auth', () => ({ getServerSession: vi.fn(async () => ({ user: { id: 'u1', role: 'ADMIN' } })) }))
vi.mock('@/lib/auth', () => ({ authOptions: {} }))
vi.mock('@/lib/org-context.server', () => ({ getAnalyseScope: vi.fn(async () => ({ activeOrgId: 'orgA' })) }))
vi.mock('@/lib/prisma', () => ({ prisma: { mcpProposal: { findMany: m.findMany }, analyse: { findMany: m.analyses }, organization: { findUnique: m.org } } }))

import { GET } from '@/app/api/mcp-proposals/route'

beforeEach(() => { m.findMany.mockReset() })

describe('GET /api/mcp-proposals', () => {
  it('borne à l’organisation active, exclut les propositions échues, expose nature et échéance', async () => {
    const exp = new Date('2026-12-14T00:00:00Z')
    m.findMany.mockResolvedValue([{ id: 'p1', type: 'pssi', nature: 'LOT', targetType: 'ORGANISATION', targetId: 'orgB', payload: {}, createdAt: new Date(), expiresAt: exp, apiKeyId: null }])
    const res = await GET()
    const where = m.findMany.mock.calls[0][0].where
    expect(where.organizationId).toBe('orgA')
    expect(where.statut).toBe('EN_ATTENTE')
    expect(where.OR).toEqual([{ expiresAt: null }, { expiresAt: { gte: expect.any(Date) } }])
    const { proposals } = await res.json()
    expect(proposals[0]).toMatchObject({ id: 'p1', nature: 'LOT', expiresAt: exp.toISOString() })
  })
})
