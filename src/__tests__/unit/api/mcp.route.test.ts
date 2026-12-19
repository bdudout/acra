// Route /api/mcp : contrôles de transport (MCP-18), lots et débit par message (MCP-5), journal enrichi (MCP-10).
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { NextRequest } from 'next/server'

const h = vi.hoisted(() => ({
  auth: vi.fn(),
  rateLimit: vi.fn(),
  audit: vi.fn(async (..._a: unknown[]) => {}),
}))
vi.mock('@/lib/mcp/auth.server', () => ({ authenticateMcpRequest: h.auth }))
vi.mock('@/lib/rate-limit', () => ({ rateLimit: h.rateLimit, rateLimitHeaders: () => ({}), LIMIT_MCP: { limit: 120, windowMs: 60_000 } }))
vi.mock('@/lib/logger', () => ({ auditLog: h.audit, getClientIp: () => '1.2.3.4' }))
vi.mock('@/lib/mcp/tools.server', () => ({
  buildMcpTools: () => [{ name: 'read_x', description: 'x', inputSchema: { type: 'object' }, handler: async () => ({ content: [{ type: 'text', text: 'secret de réponse' }] }) }],
}))

import { POST } from '@/app/api/mcp/route'

const call = (id: number) => ({ jsonrpc: '2.0', id, method: 'tools/call', params: { name: 'read_x', arguments: { analyseId: 'a1', recherche: 'texte libre confidentiel' } } })
const req = (body: unknown, headers: Record<string, string> = {}) => new NextRequest('https://acra.test/api/mcp', { method: 'POST', headers: { 'content-type': 'application/json', authorization: 'Bearer acra_x_y', ...headers }, body: typeof body === 'string' ? body : JSON.stringify(body) })

beforeEach(() => {
  vi.clearAllMocks()
  vi.stubEnv('NEXTAUTH_URL', 'https://acra.test')
  h.auth.mockResolvedValue({ ok: true, organizationId: 'orgA', keyId: 'k1', scopes: ['mcp'], acteur: { userId: 'u1', role: 'ADMIN' } })
  h.rateLimit.mockResolvedValue({ allowed: true, remaining: 100, resetAt: Date.now() + 1000 })
})

describe('POST /api/mcp — transport', () => {
  it('Origin étranger : 403 avant toute authentification', async () => {
    const r = await POST(req(call(1), { origin: 'https://evil.test' }))
    expect(r.status).toBe(403)
    expect((await r.json()).error).toBe('origin_not_allowed')
    expect(h.auth).not.toHaveBeenCalled()
  })
  it('MCP-Protocol-Version inconnue : 400', async () => {
    expect((await POST(req(call(1), { 'mcp-protocol-version': '1999-01-01' }))).status).toBe(400)
  })
  it('corps de plus de 1 Mo : 413', async () => {
    const r = await POST(req(JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'ping', pad: 'x'.repeat(1_000_001) })))
    expect(r.status).toBe(413)
  })
})

describe('POST /api/mcp — corps en flux sans Content-Length', () => {
  it('au-delà de 1 Mo : 413, sans en-tête Content-Length', async () => {
    const morceau = new TextEncoder().encode('x'.repeat(256 * 1024))
    let n = 0
    const body = new ReadableStream<Uint8Array>({ pull(c) { if (n++ >= 8) return c.close(); c.enqueue(morceau) } })
    const r = new NextRequest('https://acra.test/api/mcp', { method: 'POST', headers: { authorization: 'Bearer acra_x_y' }, body, duplex: 'half' } as never)
    expect(r.headers.get('content-length')).toBeNull()
    const res = await POST(r)
    expect(res.status).toBe(413)
    expect(n).toBeLessThanOrEqual(6)
  })
})

describe('POST /api/mcp — lots et débit', () => {
  it('lot de 3 : un jeton de débit par message', async () => {
    const r = await POST(req([call(1), call(2), call(3)], { 'mcp-protocol-version': '2025-03-26' }))
    expect(r.status).toBe(200)
    expect(await r.json()).toHaveLength(3)
    expect(h.rateLimit).toHaveBeenCalledTimes(3)
  })
  it('lot de 11 : 400 ; lot en 2025-06-18 : 400', async () => {
    expect((await POST(req(Array.from({ length: 11 }, (_, i) => call(i))))).status).toBe(400)
    expect((await POST(req([call(1)], { 'mcp-protocol-version': '2025-06-18' }))).status).toBe(400)
  })
  it('débit épuisé au milieu du lot : 429', async () => {
    h.rateLimit.mockResolvedValueOnce({ allowed: true, remaining: 1, resetAt: 0 }).mockResolvedValueOnce({ allowed: false, remaining: 0, resetAt: 0 })
    expect((await POST(req([call(1), call(2)])) ).status).toBe(429)
  })
})

describe('POST /api/mcp — journal', () => {
  it('tools/call : arguments résumés (sans texte libre) et volume de réponse ; tools/list journalisé', async () => {
    await POST(req(call(1)))
    const [action, ctx] = h.audit.mock.calls[0] as [string, { userId: string; details: Record<string, unknown> }]
    expect(action).toBe('MCP_TOOL_INVOKED')
    expect(ctx.userId).toBe('u1')
    expect(ctx.details).toMatchObject({ tool: 'read_x', ok: true, args: { analyseId: 'a1', recherche: { longueur: 24 } } })
    expect(ctx.details.octetsReponse).toBeGreaterThan(0)
    expect(JSON.stringify(ctx.details)).not.toContain('confidentiel')
    const rep = await POST(req(call(9)))
    const texte = await rep.text()
    expect((h.audit.mock.calls[1] as [string, { details: { octetsReponse: number } }])[1].details.octetsReponse).toBe(Buffer.byteLength(texte, 'utf8'))
    await POST(req({ jsonrpc: '2.0', id: 2, method: 'tools/list' }))
    // tools/list : marqué `methode: 'tools/list'`, exclu des « outils les plus appelés » (parseAppelMcp).
    const [listAction, listCtx] = h.audit.mock.calls[2] as [string, { targetId: string; details: Record<string, unknown> }]
    expect(listAction).toBe('MCP_TOOL_INVOKED')
    expect(listCtx.targetId).toBe('tools/list')
    expect(listCtx.details).toMatchObject({ keyId: 'k1', methode: 'tools/list', ok: true })
    expect(listCtx.details.args).toBeUndefined()
  })
})
