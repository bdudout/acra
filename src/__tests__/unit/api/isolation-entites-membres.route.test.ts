/**
 * Audit 2026-12-23 — un ADMIN de portée NODE ne liste ni ne modifie les membres des filiales ; une organisation ne perd pas
 * son dernier ADMIN (retrait, rétrogradation) ; /conformite sans organisation ne lit aucune donnée.
 */
import { NextRequest } from 'next/server'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const h = vi.hoisted(() => ({
  role: 'ANALYSTE', membres: [] as { id: string; userId: string; organizationId: string; role: string; scope: string }[],
  orgs: vi.fn(), upsert: vi.fn(), creer: vi.fn(), retrait: vi.fn(), conformite: vi.fn(async (_a: unknown) => []),
}))
const PATHS: Record<string, string> = { G: '/G/', F: '/G/F/', X: '/X/', n1: '/G/n1/' }
const org = (id: string) => ({ id, nom: id, path: PATHS[id], parentId: null, actif: true, _count: { membres: 0, analyses: 0 }, secteursActivite: [], preparationNis2: null, conformites: [] })
vi.mock('@/lib/prisma', () => {
  type W = { where?: Record<string, any> }
  const ok = (x: Record<string, any>, w: Record<string, any> = {}): boolean => Object.entries(w).every(([k, c]) =>
    k === 'OR' ? c.some((o: Record<string, any>) => ok(x, o)) : k === 'user' ? true
      : c && typeof c === 'object' ? (c.in ? c.in.includes(x[k]) : 'not' in c ? x[k] !== c.not : String(x[k]).startsWith(c.startsWith)) : x[k] === c)
  const table = () => Object.keys(PATHS).map(org)
  const prisma: Record<string, any> = {
    organization: {
      findUnique: async ({ where }: W) => (where!.id && PATHS[where!.id] ? org(where!.id) : null),
      findMany: async (a: W = {}) => { h.orgs(a); return table().filter(o => ok(o, a.where)) },
      create: async () => ({ id: 'n1' }), update: async () => org('n1'),
    },
    orgMembership: {
      findMany: async ({ where }: W) => h.membres.filter(m => ok(m, where)).map(m => ({ ...m, organization: { nom: '', path: PATHS[m.organizationId] }, user: { id: m.userId, name: '', email: '' } })),
      findFirst: async ({ where }: W) => h.membres.find(m => ok(m, where)) ?? null,
      findUnique: async ({ where }: W) => h.membres.find(m => ok(m, where!.userId_organizationId)) ?? null,
      upsert: h.upsert, create: h.creer, deleteMany: h.retrait,
    },
    user: { findUnique: async ({ where }: W) => { const id = where!.id ?? where!.email.split('@')[0]; return { id, role: 'ANALYSTE', isActive: true, memberships: h.membres.filter(m => m.userId === id) } }, update: vi.fn() },
    analyse: { findMany: async () => [], updateMany: vi.fn() }, analyseAcces: { deleteMany: async () => ({ count: 0 }) },
    apiKey: { updateMany: async () => ({ count: 0 }) }, conformite: { findMany: h.conformite },
    organizationConfig: { findUnique: async () => null, findMany: async () => [] }, configuration: { findUnique: async () => null },
  }
  prisma.$transaction = (f: (t: unknown) => unknown) => f(prisma)
  return { prisma }
})
vi.mock('next-auth', () => ({ getServerSession: async () => ({ user: { id: 'moi', role: h.role } }) }))
vi.mock('@/lib/auth', () => ({ authOptions: {} }))
vi.mock('next/headers', () => ({ cookies: async () => ({ get: () => undefined }), headers: async () => new Headers() }))
vi.mock('next/navigation', () => ({ redirect: (u: string) => { throw new Error(`REDIRECT ${u}`) }, useRouter: () => ({}), usePathname: () => '/', useSearchParams: () => new URLSearchParams() }))
vi.mock('@/lib/logger', async o => ({ ...(await o<typeof import('@/lib/logger')>()), auditLog: vi.fn() }))
vi.mock('@/lib/org-invitation.server', () => ({ getMembershipMode: async () => ({ mode: 'DIRECT', notify: false }), notifyMemberAdded: vi.fn(), inviteToOrganization: vi.fn() }))

import { DELETE, GET, POST } from '@/app/api/organizations/[orgId]/entites/[entiteId]/membres/route'
import { GET as getEntites, POST as postEntite } from '@/app/api/organizations/[orgId]/entites/route'
import { DELETE as deleteInstance, POST as postInstance } from '@/app/api/admin/organizations/[id]/members/route'
import ConformitePage from '@/app/conformite/page'

const ctx = <P extends Record<string, string>>(params: P) => ({ params: Promise.resolve(params) })
const req = (method: string, body?: unknown, q = '') => new NextRequest(`http://localhost/x${q}`, { method, ...(body ? { body: JSON.stringify(body) } : {}) })
const mb = (userId: string, organizationId: string, role: string, scope = 'NODE') => ({ id: `${userId}-${organizationId}`, userId, organizationId, role, scope })
const filiale = ctx({ orgId: 'G', entiteId: 'F' })

beforeEach(() => {
  vi.clearAllMocks()
  h.role = 'ANALYSTE'
  h.membres = [mb('moi', 'G', 'ADMIN'), mb('chef', 'F', 'ADMIN'), mb('v', 'F', 'LECTEUR')]
  h.upsert.mockResolvedValue({ id: 'x' })
})

describe('ADMIN de portée NODE sur le groupe', () => {
  it('ne liste pas, ne s’ajoute pas, ne retire pas dans la filiale', async () => {
    expect((await GET(req('GET'), filiale)).status).toBe(403)
    expect((await POST(req('POST', { email: 'moi@x.fr', role: 'ADMIN' }), filiale)).status).toBe(403)
    expect((await DELETE(req('DELETE', undefined, '?membershipId=v-F'), filiale)).status).toBe(403)
    expect(h.upsert).not.toHaveBeenCalled(); expect(h.retrait).not.toHaveBeenCalled()
  })
  it('ne voit que son organisation dans la liste des entités et ne crée rien sous la filiale', async () => {
    const { entites } = await (await getEntites(req('GET'), ctx({ orgId: 'G' }))).json() as { entites: { id: string }[] }
    expect(entites.map(e => e.id)).toEqual(['G'])
    expect((await postEntite(req('POST', { nom: 'N', parentId: 'F' }), ctx({ orgId: 'G' }))).status).toBe(403)
  })
  it('devient ADMIN de l’entité qu’il crée sous son organisation', async () => {
    expect((await postEntite(req('POST', { nom: 'N' }), ctx({ orgId: 'G' }))).status).toBe(201)
    expect(h.creer).toHaveBeenCalledWith({ data: { userId: 'moi', organizationId: 'n1', role: 'ADMIN', scope: 'NODE' } })
  })
  it('portée SUBTREE : accès conservé, sauf appartenance directe non ADMIN dans la filiale', async () => {
    h.membres[0] = mb('moi', 'G', 'ADMIN', 'SUBTREE')
    expect((await GET(req('GET'), filiale)).status).toBe(200)
    h.membres.push(mb('moi', 'F', 'LECTEUR'))
    expect((await GET(req('GET'), filiale)).status).toBe(403)
  })
})

describe('dernier ADMIN', () => {
  const g = ctx({ orgId: 'G', entiteId: 'G' })
  it('ne peut ni se retirer ni se rétrograder', async () => {
    const r = await DELETE(req('DELETE', undefined, '?membershipId=moi-G'), g)
    expect(r.status).toBe(400); expect(await r.json()).toMatchObject({ error: 'LAST_ORG_ADMIN' })
    expect((await POST(req('POST', { email: 'moi@x.fr', role: 'LECTEUR' }), g)).status).toBe(400)
    expect(h.retrait).not.toHaveBeenCalled(); expect(h.upsert).not.toHaveBeenCalled()
  })
  it('retrait accepté s’il reste un autre ADMIN', async () => {
    h.membres.push(mb('w', 'G', 'ADMIN'))
    expect((await DELETE(req('DELETE', undefined, '?membershipId=moi-G'), g)).status).toBe(200)
    expect(h.retrait).toHaveBeenCalled()
  })
  it('route d’instance : mêmes refus, sauf dernier membre d’une organisation à fermer', async () => {
    h.role = 'SUPER_ADMIN'
    const f = ctx({ id: 'F' })
    expect((await deleteInstance(req('DELETE', undefined, '?membershipId=chef-F'), f)).status).toBe(400)
    expect((await postInstance(req('POST', { email: 'chef@x.fr', role: 'RSSI' }), f)).status).toBe(400)
    h.membres = [mb('chef', 'F', 'ADMIN')]
    expect((await deleteInstance(req('DELETE', undefined, '?membershipId=chef-F'), f)).status).toBe(200)
  })
})

describe('/conformite', () => {
  it.each(['ANALYSTE', 'ADMIN', 'RSSI'])('compte %s sans organisation : redirection, aucune lecture', async role => {
    h.role = role; h.membres = []
    await expect(ConformitePage()).rejects.toThrow('REDIRECT /dashboard')
    expect(h.conformite).not.toHaveBeenCalled()
  })
  it('membre : ses organisations seulement ; SUPER_ADMIN non focalisé : toutes', async () => {
    await ConformitePage()
    expect(h.conformite.mock.calls[0][0]).toMatchObject({ where: { organizationId: { in: ['G'] } } })
    h.role = 'SUPER_ADMIN'; h.conformite.mockClear()
    await ConformitePage()
    expect(h.conformite.mock.calls[0][0]).toMatchObject({ where: {} })
  })
})
