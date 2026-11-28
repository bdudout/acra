// Une clé portant le scope `mcp` n'écrit jamais par l'API v1/v2 (aucune écriture finale par la machine, MCP-2) :
// refus 403 scopes_incompatibles dans authenticateApiRequest, avant tout traitement (/api/v1/import, /api/v1/incidents).
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { NextRequest } from 'next/server'

const h = vi.hoisted(() => ({ lookup: vi.fn(), cfg: vi.fn(), update: vi.fn(() => Promise.resolve()), user: vi.fn(), role: vi.fn() }))
vi.mock('@/lib/interfaces-config.server', () => ({ isApiEnabled: async () => true, isMcpEnabled: async () => true }))
vi.mock('@/lib/api-key-lookup.server', () => ({ lookupApiKey: h.lookup }))
vi.mock('@/lib/org-config.server', () => ({ getOrgConfig: h.cfg }))
vi.mock('@/lib/prisma', () => ({ prisma: { apiKey: { update: h.update }, user: { findUnique: h.user } } }))
vi.mock('@/lib/org-context.server', () => ({ getEffectiveRoleForOrg: h.role }))

import { authenticateApiRequest } from '@/lib/api-auth.server'
import { POST as IMPORT } from '@/app/api/v1/import/route'
import { POST as INCIDENTS } from '@/app/api/v1/incidents/route'

const key = (scopes: string[]) => ({ status: 'ok', key: { id: 'k1', organizationId: 'orgA', scopes, createdBy: 'u1', revokedAt: null, expiresAt: null } })
const req = (url: string) => new NextRequest(`https://acra.test${url}`, { method: 'POST', headers: { authorization: 'Bearer acra_abc_secret', 'content-type': 'application/json' }, body: JSON.stringify({ risks: [], incidents: [] }) })

beforeEach(() => {
  vi.clearAllMocks()
  h.user.mockResolvedValue({ id: 'u1', role: 'ADMIN', isActive: true })
  h.role.mockResolvedValue('ADMIN')
})

describe('scope mcp et écriture v1', () => {
  it('clé héritée read+write+mcp : /api/v1/import et /api/v1/incidents refusés en 403 scopes_incompatibles', async () => {
    h.lookup.mockResolvedValue(key(['read', 'write', 'mcp']))
    for (const [route, url] of [[IMPORT, '/api/v1/import'], [INCIDENTS, '/api/v1/incidents']] as const) {
      const r = await route(req(url))
      expect(r.status, url).toBe(403)
      expect((await r.json()).error).toBe('scopes_incompatibles')
    }
    expect(h.cfg).not.toHaveBeenCalled()
  })
  it('écriture sans mcp : acceptée ; lecture avec mcp : acceptée', async () => {
    h.lookup.mockResolvedValue(key(['read', 'write']))
    expect(await authenticateApiRequest(req('/api/v1/import'), 'write')).toMatchObject({ ok: true })
    h.lookup.mockResolvedValue(key(['read', 'mcp']))
    expect(await authenticateApiRequest(req('/api/v1/risks'), 'read')).toMatchObject({ ok: true })
    h.lookup.mockResolvedValue(key(['provision', 'mcp']))
    expect(await authenticateApiRequest(req('/scim'), 'provision')).toEqual({ ok: false, status: 403, error: 'scopes_incompatibles' })
  })
})

describe('écriture v1 : créateur de la clé actif et administrateur de l’organisation (décision pilote)', () => {
  it('write : créateur désactivé, sorti ou non administrateur → 403 api_key_owner_unauthorized', async () => {
    h.lookup.mockResolvedValue(key(['read', 'write']))
    h.user.mockResolvedValue({ id: 'u1', role: 'ADMIN', isActive: false })
    expect(await authenticateApiRequest(req('/api/v1/import'), 'write')).toEqual({ ok: false, status: 403, error: 'api_key_owner_unauthorized' })
    h.user.mockResolvedValue({ id: 'u1', role: 'ANALYSTE', isActive: true })
    h.role.mockResolvedValue(null)
    expect(await authenticateApiRequest(req('/api/v1/import'), 'write')).toMatchObject({ status: 403, error: 'api_key_owner_unauthorized' })
    h.role.mockResolvedValue('RSSI')
    expect(await authenticateApiRequest(req('/api/v1/import'), 'write')).toMatchObject({ status: 403, error: 'api_key_owner_unauthorized' })
    expect(h.role).toHaveBeenCalledWith('u1', 'ANALYSTE', 'orgA')
    const r = await IMPORT(req('/api/v1/import'))
    expect(r.status).toBe(403)
    expect(h.cfg).not.toHaveBeenCalled()
  })
  it('write : clé sans créateur → 403 ; provision : créateur actif suffit ; read : inchangé (aucune résolution)', async () => {
    h.lookup.mockResolvedValue({ status: 'ok', key: { id: 'k1', organizationId: 'orgA', scopes: ['write'], createdBy: null, revokedAt: null, expiresAt: null } })
    expect(await authenticateApiRequest(req('/x'), 'write')).toMatchObject({ status: 403, error: 'api_key_owner_unauthorized' })
    h.lookup.mockResolvedValue(key(['provision']))
    h.user.mockResolvedValue({ id: 'u1', role: 'ANALYSTE', isActive: true })
    h.role.mockResolvedValue(null)
    expect(await authenticateApiRequest(req('/scim'), 'provision')).toMatchObject({ ok: true })
    h.user.mockResolvedValue({ id: 'u1', role: 'ANALYSTE', isActive: false })
    expect(await authenticateApiRequest(req('/scim'), 'provision')).toMatchObject({ status: 403, error: 'api_key_owner_unauthorized' })
    h.user.mockClear()
    h.lookup.mockResolvedValue(key(['read']))
    expect(await authenticateApiRequest(req('/api/v1/risks'), 'read')).toMatchObject({ ok: true })
    expect(h.user).not.toHaveBeenCalled()
  })
})
