// @vitest-environment node
/** API v2 : jamais de message d'exception brut dans la réponse (audit 2026-12-23, constat 15). */
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { NextRequest } from 'next/server'

const m = vi.hoisted(() => ({ echelles: vi.fn(), execute: vi.fn(), log: vi.fn() }))
vi.mock('@/lib/api-auth.server', () => ({ authenticateApiRequest: async () => ({ ok: true, organizationId: 'o', keyId: 'k', actorUserId: 'u' }) }))
vi.mock('@/lib/logger', () => ({ auditLog: vi.fn(), getClientIp: () => '', logger: { error: m.log } }))
vi.mock('@/lib/prisma', () => ({ prisma: {} }))
vi.mock('@/lib/analysis-import', async io => ({ ...(await io<typeof import('@/lib/analysis-import')>()), executeAnalysisImport: m.execute }))
vi.mock('@/lib/configuration-server', () => ({ getEffectiveScaleConfig: m.echelles }))
import { POST } from '@/app/api/v2/analysis-imports/route'
import { POST as APERCU } from '@/app/api/v2/analysis-imports/preview/route'

const envoyer = (corps: string, route = POST) => route(new Request('http://localhost/x', { method: 'POST', body: corps, headers: { 'content-type': 'application/json' } }) as unknown as NextRequest)
const valide = { idempotencyKey: 'cle-12345678', analysis: { title: 'A' } }
beforeEach(() => { vi.clearAllMocks() })

describe('erreurs de POST /api/v2/analysis-imports', () => {
  it('erreur interne : 500 codé, message journalisé mais non renvoyé', async () => {
    m.execute.mockRejectedValue(new Error('Invalid `prisma.analyse.create()` at postgres://secret'))
    const r = await envoyer(JSON.stringify(valide))
    expect(r.status).toBe(500)
    expect(await r.json()).toEqual({ error: 'import_failed' })
    expect(m.log).toHaveBeenCalledTimes(1)
  })
  it('JSON illisible : 400 codé, sans extrait du parseur', async () => {
    const r = await envoyer('{"mot-de-passe": oups')
    expect(r.status).toBe(400)
    expect(await r.json()).toEqual({ error: 'Import invalide', details: 'invalid_json' })
  })
  it('contrat invalide : le champ rejeté reste indiqué, avec un code', async () => {
    const r = await envoyer(JSON.stringify({ ...valide, analysis: {} }))
    expect(r.status).toBe(400)
    expect(await r.json()).toEqual({ error: 'Import invalide', details: 'analysis.title:invalid_type' })
  })
  it('référence en double et clé réutilisée : codes inchangés', async () => {
    const r = await envoyer(JSON.stringify({ ...valide, risks: [{ externalId: 'R1', title: 'a' }, { externalId: 'R1', title: 'b' }] }))
    expect(await r.json()).toEqual({ error: 'Import invalide', details: 'duplicate_external_id:risks:R1' })
    m.execute.mockRejectedValue(new Error('IDEMPOTENCY_KEY_REUSED'))
    const c = await envoyer(JSON.stringify(valide))
    expect(c.status).toBe(409)
    expect(await c.json()).toEqual({ error: 'IDEMPOTENCY_KEY_REUSED' })
  })
})

describe('erreurs de POST /api/v2/analysis-imports/preview', () => {
  it('JSON illisible et contrat invalide : 400 codés', async () => {
    const r = await envoyer('{"mot-de-passe": oups', APERCU)
    expect(r.status).toBe(400)
    expect(await r.json()).toEqual({ valid: false, error: 'Import invalide', details: 'invalid_json' })
    const c = await envoyer(JSON.stringify({ ...valide, analysis: {} }), APERCU)
    expect(await c.json()).toEqual({ valid: false, error: 'Import invalide', details: 'analysis.title:invalid_type' })
  })
  it('erreur interne : 500 codé et journalisé', async () => {
    m.echelles.mockRejectedValue(new Error('postgres://secret'))
    const r = await envoyer(JSON.stringify(valide), APERCU)
    expect(r.status).toBe(500)
    expect(await r.json()).toEqual({ valid: false, error: 'import_failed' })
    expect(m.log).toHaveBeenCalledTimes(1)
  })
})
