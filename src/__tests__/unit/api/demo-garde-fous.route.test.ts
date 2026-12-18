// Garde-fous sortants du site de démonstration (lot P1, docs/specs/site-test-organisation-peuplee.md § 6-7).
// Sur une instance de démo, un testeur ADMIN de sa propre organisation ne peut plus déclencher de sortie réelle :
// webhooks (création, modification, livraison), connecteur d'entités REST/LDAP, clés d'API ; invitations
// limitées à 3 et sous-organisations à 5. Hors démo : comportement inchangé (non-régression).
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { NextRequest } from 'next/server'

const m = vi.hoisted(() => ({
  demo: vi.fn(), session: vi.fn(), scope: vi.fn(), effRole: vi.fn(), audit: vi.fn(),
  webhookCreate: vi.fn(), webhookFindFirst: vi.fn(), webhookUpdate: vi.fn(), deliveryFindMany: vi.fn(),
  apiKeyCreate: vi.fn(),
  orgFindUnique: vi.fn(), orgFindMany: vi.fn(), orgCount: vi.fn(), orgCreate: vi.fn(), orgUpdate: vi.fn(),
  cfgFindUnique: vi.fn(), invCount: vi.fn(), auditCount: vi.fn(),
  invite: vi.fn(), mode: vi.fn(), lire: vi.fn(),
}))

vi.mock('@/lib/demo-server', () => ({ isDemoInstance: m.demo }))
vi.mock('next-auth', () => ({ getServerSession: m.session }))
vi.mock('@/lib/auth', () => ({ authOptions: {} }))
vi.mock('@/lib/org-context.server', () => ({ getAnalyseScope: m.scope, getEffectiveRoleForOrg: m.effRole, analyseAccessWhere: vi.fn() }))
vi.mock('@/lib/logger', () => ({ auditLog: m.audit, getClientIp: () => '', logger: { error: vi.fn(), warn: vi.fn(), info: vi.fn() } }))
vi.mock('@/lib/rate-limit', () => ({ rateLimit: async () => ({ allowed: true, remaining: 9, resetAt: 0 }), rateLimitHeaders: () => ({}), LIMIT_API_WRITE: { limit: 9, windowMs: 1 } }))
vi.mock('@/lib/org-invitation.server', () => ({ getMembershipMode: m.mode, inviteToOrganization: m.invite, notifyMemberAdded: vi.fn() }))
vi.mock('@/lib/entity-sync.server', () => ({ configConnecteur: () => ({}), lireConnecteur: m.lire }))
vi.mock('@/lib/org-config.server', () => ({ upsertOrgConfig: vi.fn(), getOrgConfig: vi.fn() }))
vi.mock('@/lib/api-key-revocation.server', () => ({ revoquerClesHorsPerimetre: vi.fn() }))
vi.mock('@/lib/api-key', async (orig) => ({ ...(await orig<typeof import('@/lib/api-key')>()), hashApiKey: async () => 'hash' }))
vi.mock('@/lib/prisma', () => ({ prisma: {
  webhook: { create: m.webhookCreate, findFirst: m.webhookFindFirst, update: m.webhookUpdate },
  webhookDelivery: { findMany: m.deliveryFindMany, update: vi.fn() },
  apiKey: { create: m.apiKeyCreate },
  organization: { findUnique: m.orgFindUnique, findMany: m.orgFindMany, count: m.orgCount, create: m.orgCreate, update: m.orgUpdate },
  organizationConfig: { findUnique: m.cfgFindUnique },
  orgInvitation: { count: m.invCount },
  auditLog: { count: m.auditCount },
  orgMembership: { findUnique: vi.fn(), upsert: vi.fn() },
  user: { findUnique: vi.fn() },
} }))

import { POST as postWebhook } from '@/app/api/config/webhooks/route'
import { PATCH as patchWebhook } from '@/app/api/config/webhooks/[id]/route'
import { POST as postApiKey } from '@/app/api/config/api-keys/route'
import { POST as postSync } from '@/app/api/organizations/[orgId]/entites/sync/route'
import { POST as postEntite } from '@/app/api/organizations/[orgId]/entites/route'
import { POST as postMembre } from '@/app/api/organizations/[orgId]/entites/[entiteId]/membres/route'
import { dispatchDueWebhooks } from '@/lib/webhook.server'

const json = (url: string, body: unknown, method = 'POST') =>
  new NextRequest(`http://x${url}`, { method, body: JSON.stringify(body), headers: { 'content-type': 'application/json' } })
const ctx = (params: Record<string, string>) => ({ params: Promise.resolve(params) })
const PATHS: Record<string, string> = { r1: '/r1/', f1: '/r1/f1/' }

beforeEach(() => {
  vi.clearAllMocks()
  m.demo.mockResolvedValue(false)
  m.session.mockResolvedValue({ user: { id: 'u1', role: 'ANALYSTE', email: 'a@x.test' } })
  m.scope.mockResolvedValue({ activeOrgId: 'r1', role: 'ADMIN' })
  m.effRole.mockResolvedValue('ADMIN')
  m.webhookCreate.mockImplementation(async (a: { data: object }) => ({ id: 'w1', actif: true, createdAt: new Date(), ...a.data }))
  m.webhookFindFirst.mockResolvedValue({ id: 'w1', organizationId: 'r1' })
  m.webhookUpdate.mockResolvedValue({ id: 'w1', actif: false })
  m.deliveryFindMany.mockResolvedValue([])
  m.apiKeyCreate.mockImplementation(async (a: { data: object }) => ({ id: 'k1', createdAt: new Date(), ...a.data }))
  m.orgFindUnique.mockImplementation(async ({ where }: { where: { id?: string; slug?: string } }) =>
    where.id && PATHS[where.id] ? { id: where.id, nom: where.id, path: PATHS[where.id] } : null)
  m.orgFindMany.mockResolvedValue([])
  m.orgCount.mockResolvedValue(0)
  m.orgCreate.mockResolvedValue({ id: 'n1', nom: 'Nouvelle' })
  m.orgUpdate.mockResolvedValue({ id: 'n1', nom: 'Nouvelle', parentId: 'r1', actif: true })
  m.cfgFindUnique.mockResolvedValue(null)
  m.invCount.mockResolvedValue(0)
  m.auditCount.mockResolvedValue(0)
  m.mode.mockResolvedValue({ mode: 'INVITATION', notify: true })
  m.invite.mockResolvedValue({ emailed: true })
  m.lire.mockResolvedValue(['DSI'])
})

const HOOK = { name: 'SOC', url: 'https://hooks.example.com/x', events: ['risk.created'] }

describe('webhooks', () => {
  it('démo : création refusée (403 DEMO_FONCTION_DESACTIVEE), rien n’est écrit', async () => {
    m.demo.mockResolvedValue(true)
    const r = await postWebhook(json('/api/config/webhooks', HOOK), ctx({}))
    expect(r.status).toBe(403)
    expect((await r.json()).error).toBe('DEMO_FONCTION_DESACTIVEE')
    expect(m.webhookCreate).not.toHaveBeenCalled()
  })
  it('démo : modification (activation) refusée', async () => {
    m.demo.mockResolvedValue(true)
    const r = await patchWebhook(json('/api/config/webhooks/w1', { actif: true }, 'PATCH'), ctx({ id: 'w1' }))
    expect(r.status).toBe(403)
    expect((await r.json()).error).toBe('DEMO_FONCTION_DESACTIVEE')
    expect(m.webhookUpdate).not.toHaveBeenCalled()
  })
  it('démo : aucune livraison sortante (la file n’est pas lue)', async () => {
    m.demo.mockResolvedValue(true)
    expect(await dispatchDueWebhooks()).toEqual({ traitees: 0, livrees: 0, echecs: 0 })
    expect(m.deliveryFindMany).not.toHaveBeenCalled()
  })
  it('hors démo : création, modification et livraison inchangées', async () => {
    expect((await postWebhook(json('/api/config/webhooks', HOOK), ctx({}))).status).toBe(201)
    expect((await patchWebhook(json('/api/config/webhooks/w1', { actif: false }, 'PATCH'), ctx({ id: 'w1' }))).status).toBe(200)
    await dispatchDueWebhooks()
    expect(m.deliveryFindMany).toHaveBeenCalled()
  })
})

describe('clés d’API', () => {
  it('démo : création refusée (403 DEMO_FONCTION_DESACTIVEE)', async () => {
    m.demo.mockResolvedValue(true)
    const r = await postApiKey(json('/api/config/api-keys', { name: 'k', scopes: ['read'] }), ctx({}))
    expect(r.status).toBe(403)
    expect((await r.json()).error).toBe('DEMO_FONCTION_DESACTIVEE')
    expect(m.apiKeyCreate).not.toHaveBeenCalled()
  })
  it('hors démo : création inchangée (201, secret renvoyé)', async () => {
    const r = await postApiKey(json('/api/config/api-keys', { name: 'k', scopes: ['read'] }), ctx({}))
    expect(r.status).toBe(201)
    expect((await r.json()).secret).toEqual(expect.any(String))
  })
})

describe('connecteur d’entités REST/LDAP', () => {
  it('démo : aperçu et import refusés sans appel au connecteur', async () => {
    m.demo.mockResolvedValue(true)
    for (const body of [{ operation: 'preview' }, { operation: 'import', entities: ['DSI'] }]) {
      const r = await postSync(json('/api/organizations/r1/entites/sync', body), ctx({ orgId: 'r1' }))
      expect(r.status).toBe(403)
      expect((await r.json()).error).toBe('DEMO_FONCTION_DESACTIVEE')
    }
    expect(m.lire).not.toHaveBeenCalled()
  })
  it('hors démo : aperçu inchangé', async () => {
    const r = await postSync(json('/api/organizations/r1/entites/sync', { operation: 'preview' }), ctx({ orgId: 'r1' }))
    expect(r.status).toBe(200)
    expect(m.lire).toHaveBeenCalled()
  })
})

describe('sous-organisations (plafond 5 en démo)', () => {
  it('démo : la 6e sous-organisation est refusée (403 DEMO_LIMITE_SOUS_ORGS)', async () => {
    m.demo.mockResolvedValue(true)
    m.orgCount.mockResolvedValue(5)
    const r = await postEntite(json('/api/organizations/r1/entites', { nom: 'Filiale', parentId: 'f1' }), ctx({ orgId: 'r1' }))
    expect(r.status).toBe(403)
    expect((await r.json()).error).toBe('DEMO_LIMITE_SOUS_ORGS')
    expect(m.orgCreate).not.toHaveBeenCalled()
    // Compté sur tout l'arbre de la racine de démo, racine exclue.
    expect(m.orgCount.mock.calls[0][0].where).toEqual({ path: { startsWith: '/r1/' }, id: { not: 'r1' } })
  })
  it('démo : sous le plafond, la création passe', async () => {
    m.demo.mockResolvedValue(true)
    m.orgCount.mockResolvedValue(4)
    expect((await postEntite(json('/api/organizations/r1/entites', { nom: 'Filiale' }), ctx({ orgId: 'r1' }))).status).toBe(201)
  })
  it('hors démo : aucun comptage, création inchangée', async () => {
    m.orgCount.mockResolvedValue(500)
    expect((await postEntite(json('/api/organizations/r1/entites', { nom: 'Filiale' }), ctx({ orgId: 'r1' }))).status).toBe(201)
    expect(m.orgCount).not.toHaveBeenCalled()
  })
})

describe('invitations (3 par organisation de démo)', () => {
  const INV = { email: 'b@x.test', role: 'ANALYSTE', scope: 'NODE' }
  it('démo : la 4e invitation est refusée (403 DEMO_LIMITE_INVITATIONS), aucun e-mail', async () => {
    m.demo.mockResolvedValue(true)
    m.invCount.mockResolvedValue(3)
    const r = await postMembre(json('/api/organizations/r1/entites/f1/membres', INV), ctx({ orgId: 'r1', entiteId: 'f1' }))
    expect(r.status).toBe(403)
    expect((await r.json()).error).toBe('DEMO_LIMITE_INVITATIONS')
    expect(m.invite).not.toHaveBeenCalled()
    // Comptées sur tout l'arbre de la racine de démo (une entité ne remet pas le compteur à zéro).
    expect(m.invCount.mock.calls[0][0].where).toEqual({ organization: { path: { startsWith: '/r1/' } } })
  })
  it('démo : sous le plafond, l’invitation part', async () => {
    m.demo.mockResolvedValue(true)
    m.invCount.mockResolvedValue(2)
    expect((await postMembre(json('/api/organizations/r1/entites/f1/membres', INV), ctx({ orgId: 'r1', entiteId: 'f1' }))).status).toBe(202)
    expect(m.invite).toHaveBeenCalled()
  })
  it('hors démo : aucun comptage, invitation inchangée', async () => {
    m.invCount.mockResolvedValue(99)
    expect((await postMembre(json('/api/organizations/r1/entites/f1/membres', INV), ctx({ orgId: 'r1', entiteId: 'f1' }))).status).toBe(202)
    expect(m.invCount).not.toHaveBeenCalled()
  })
})

// ─── Arbitrage 1.0.6 (LOT 5) : le rattachement DIRECT d'un compte existant compte dans le même plafond ───
import { prisma as prismaMock } from '@/lib/prisma'
describe('rattachement DIRECT (e-mail d’information) : même plafond de 3 par organisation de démo', () => {
  const MEMBRE = { email: 'c@x.test', role: 'ANALYSTE', scope: 'NODE' }
  const poster = () => postMembre(json('/api/organizations/r1/entites/f1/membres', MEMBRE), ctx({ orgId: 'r1', entiteId: 'f1' }))
  beforeEach(() => {
    m.mode.mockResolvedValue({ mode: 'DIRECT', notify: true })
    m.orgFindMany.mockResolvedValue([{ id: 'r1' }, { id: 'f1' }])
    vi.mocked(prismaMock.user.findUnique).mockResolvedValue({ id: 'u9' } as never)
    vi.mocked(prismaMock.orgMembership.findUnique).mockResolvedValue(null as never)
    vi.mocked(prismaMock.orgMembership.upsert).mockResolvedValue({ id: 'm9' } as never)
  })
  it('démo : 2 invitations + 1 rattachement direct = plafond → 403 DEMO_LIMITE_INVITATIONS, rien n’est écrit', async () => {
    m.demo.mockResolvedValue(true)
    m.invCount.mockResolvedValue(2)
    m.auditCount.mockResolvedValue(1)
    const r = await poster()
    expect(r.status).toBe(403)
    expect((await r.json()).error).toBe('DEMO_LIMITE_INVITATIONS')
    expect(prismaMock.orgMembership.upsert).not.toHaveBeenCalled()
    // Rattachements directs comptés sur tout l'arbre de la racine de démo.
    expect(m.auditCount.mock.calls[0][0].where).toMatchObject({ action: 'ORG_MEMBER_ADDED', targetId: { in: ['r1', 'f1'] } })
  })
  it('démo : sous le plafond, rattachement fait et journalisé comme direct (compté ensuite)', async () => {
    m.demo.mockResolvedValue(true)
    m.invCount.mockResolvedValue(1)
    m.auditCount.mockResolvedValue(1)
    expect((await poster()).status).toBe(201)
    expect(m.audit).toHaveBeenCalledWith('ORG_MEMBER_ADDED', expect.objectContaining({ targetId: 'f1', details: expect.objectContaining({ via: 'direct' }) }))
  })
  it('démo : mise à jour d’un membre déjà rattaché (aucun e-mail) : pas de plafond', async () => {
    m.demo.mockResolvedValue(true)
    m.invCount.mockResolvedValue(3)
    vi.mocked(prismaMock.orgMembership.findUnique).mockResolvedValue({ id: 'm1' } as never)
    expect((await poster()).status).toBe(201)
  })
  it('démo, mode INVITATION : les rattachements directs passés comptent aussi', async () => {
    m.demo.mockResolvedValue(true)
    m.mode.mockResolvedValue({ mode: 'INVITATION', notify: true })
    m.invCount.mockResolvedValue(1)
    m.auditCount.mockResolvedValue(2)
    expect((await postMembre(json('/api/organizations/r1/entites/f1/membres', MEMBRE), ctx({ orgId: 'r1', entiteId: 'f1' }))).status).toBe(403)
    expect(m.invite).not.toHaveBeenCalled()
  })
  it('hors démo : rattachement direct inchangé, aucun comptage', async () => {
    expect((await poster()).status).toBe(201)
    expect(m.auditCount).not.toHaveBeenCalled()
    expect(m.invCount).not.toHaveBeenCalled()
  })
})
