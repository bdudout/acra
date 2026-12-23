/** Audit 2026-12-23 — sortie d'un membre : dernier ADMIN protégé, accès supprimés, analyses réattribuées, rôle abaissé. */
import { beforeEach, describe, expect, it, vi } from 'vitest'

type Membre = { userId: string; organizationId: string; role: string; scope: string }
const h = vi.hoisted(() => ({
  membres: [] as Membre[], roles: {} as Record<string, string>, analyses: [] as { id: string; userId: string; organizationId: string }[],
  acces: vi.fn(async (_a: unknown) => ({ count: 2 })), maj: vi.fn(), role: vi.fn(), retrait: vi.fn(), cles: vi.fn(), audit: vi.fn(),
}))
const PATHS: Record<string, string> = { G: '/G/', F: '/G/F/' }
type W = { where: { userId?: string | { not: string }; organizationId?: { in: string[] }; OR?: { organizationId: string | { in: string[] }; scope?: string }[] } }
vi.mock('@/lib/prisma', () => {
  const corr = (v: string, c: string | { in: string[] }) => (typeof c === 'string' ? v === c : c.in.includes(v))
  const tx = {
    orgMembership: {
      deleteMany: h.retrait,
      findMany: async ({ where: w }: W) => h.membres
        .filter(x => (typeof w.userId === 'string' ? x.userId === w.userId : !w.userId || x.userId !== w.userId.not))
        .filter(x => !w.organizationId || w.organizationId.in.includes(x.organizationId))
        .filter(x => !w.OR || w.OR.some(c => corr(x.organizationId, c.organizationId) && (!c.scope || c.scope === x.scope)))
        .map(x => ({ ...x, organization: { path: PATHS[x.organizationId], nom: '' } })),
    },
    organization: { findMany: async ({ where }: { where: { id?: { in: string[] }; OR?: { path: { startsWith: string } }[] } }) =>
      Object.entries(PATHS).filter(([id, path]) => where.id ? where.id.in.includes(id) : where.OR!.some(c => path.startsWith(c.path.startsWith))).map(([id, path]) => ({ id, path, parentId: null })) },
    analyse: { findMany: async ({ where: w }: W) => h.analyses.filter(a => a.userId === w.userId && w.organizationId!.in.includes(a.organizationId)), updateMany: h.maj },
    analyseAcces: { deleteMany: h.acces },
    user: { findUnique: async ({ where }: { where: { id: string } }) => ({ role: h.roles[where.id], memberships: h.membres.filter(x => x.userId === where.id) }), update: h.role },
  }
  return { prisma: { ...tx, $transaction: (f: (t: typeof tx) => unknown) => f(tx) } }
})
vi.mock('next/headers', () => ({ cookies: async () => ({ get: () => undefined }) }))
vi.mock('@/lib/api-key-revocation.server', () => ({ revoquerClesHorsPerimetre: h.cles }))
vi.mock('@/lib/logger', () => ({ auditLog: h.audit }))

import { detacherMembre } from '@/lib/detachement-membre.server'

const mb = (userId: string, organizationId: string, role: string, scope = 'NODE'): Membre => ({ userId, organizationId, role, scope })
beforeEach(() => {
  vi.clearAllMocks()
  h.membres = [mb('adm', 'G', 'ADMIN', 'SUBTREE'), mb('u', 'F', 'RSSI')]
  h.roles = { u: 'RSSI', adm: 'ANALYSTE' }
  h.analyses = [{ id: 'a1', userId: 'u', organizationId: 'F' }]
})

describe('detacherMembre', () => {
  it('supprime les accès nominatifs, réattribue les analyses à l’ADMIN effectif, abaisse le rôle d’instance, révoque les clés', async () => {
    const r = await detacherMembre({ userId: 'u', organizationIds: ['F'] })
    expect(r).toEqual({ ok: true, analysesReattribuees: 1, analysesSansRepreneur: 0, accesSupprimes: 2, roleInstanceAbaisse: 'LECTEUR' })
    expect(h.retrait).toHaveBeenCalledWith({ where: { userId: 'u', organizationId: { in: ['F'] } } })
    expect(h.acces).toHaveBeenCalledWith({ where: { userId: 'u', analyse: { organizationId: { in: ['F'] } } } })
    expect(h.maj).toHaveBeenCalledWith({ where: { id: { in: ['a1'] }, userId: 'u' }, data: { userId: 'adm' } })
    expect(h.role).toHaveBeenCalledWith({ where: { id: 'u' }, data: { role: 'LECTEUR' } })
    expect(h.cles).toHaveBeenCalledWith('u')
    expect(h.audit).toHaveBeenCalledWith('ANALYSE_REASSIGNED', expect.objectContaining({ targetId: 'u', organizationId: 'F' }))
  })
  it('l’acteur ADMIN de l’organisation reprend les analyses', async () => {
    h.membres.push(mb('acteur', 'F', 'ADMIN'), mb('autre', 'F', 'ADMIN'))
    await detacherMembre({ userId: 'u', organizationIds: ['F'], acteur: { id: 'autre', role: 'ANALYSTE' } })
    expect(h.maj.mock.calls[0][0].data).toEqual({ userId: 'autre' })
  })
  it('encore couvert par une appartenance « sous-arbre » : accès et analyses conservés', async () => {
    h.membres.push(mb('u', 'G', 'RSSI', 'SUBTREE'))
    await detacherMembre({ userId: 'u', organizationIds: ['F'] })
    expect(h.retrait).toHaveBeenCalled(); expect(h.acces).not.toHaveBeenCalled(); expect(h.maj).not.toHaveBeenCalled(); expect(h.role).not.toHaveBeenCalled()
  })

  describe('dernier ADMIN', () => {
    beforeEach(() => { h.membres = [mb('u', 'F', 'ADMIN'), mb('v', 'F', 'LECTEUR')] })
    it('refusé, rien d’écrit', async () => {
      expect(await detacherMembre({ userId: 'u', organizationIds: ['F'] })).toMatchObject({ ok: false, code: 'LAST_ORG_ADMIN' })
      expect(await detacherMembre({ userId: 'u', organizationIds: ['F'], dernierAdmin: 'si-seul-membre' })).toMatchObject({ ok: false })
      expect(h.retrait).not.toHaveBeenCalled()
    })
    it('un ADMIN « sous-arbre » du groupe suffit, sauf s’il n’est que LECTEUR direct de la filiale', async () => {
      h.membres.push(mb('adm', 'G', 'ADMIN', 'SUBTREE'), mb('adm', 'F', 'LECTEUR'))
      expect((await detacherMembre({ userId: 'u', organizationIds: ['F'] })).ok).toBe(false)
      h.membres.pop()
      expect((await detacherMembre({ userId: 'u', organizationIds: ['F'] })).ok).toBe(true)
    })
    it('dernier membre d’une organisation en fermeture (SUPER_ADMIN), ou départ SCIM : accepté', async () => {
      h.membres = [mb('u', 'F', 'ADMIN')]
      expect((await detacherMembre({ userId: 'u', organizationIds: ['F'], dernierAdmin: 'si-seul-membre' })).ok).toBe(true)
      expect(await detacherMembre({ userId: 'u', organizationIds: ['F'], dernierAdmin: 'autoriser' })).toMatchObject({ ok: true, analysesSansRepreneur: 1 })
    })
  })
})
