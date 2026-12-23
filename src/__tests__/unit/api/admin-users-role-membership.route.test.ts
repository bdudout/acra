/**
 * Recette 2026-12-16 (E-K1) — PATCH /api/admin/users { role } met à jour l'appartenance d'organisation
 * (`OrgMembership.role`, rôle réel lu par withAccess / getEffectiveRoleForOrg), pas seulement `User.role`.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest'

const actor = vi.hoisted(() => ({ id: 'admin1', role: 'ADMIN', all: false, orgIds: ['A'], activeOrgId: 'A' as string | null }))
vi.mock('next-auth', () => ({ getServerSession: vi.fn(async () => ({ user: { id: actor.id, role: actor.role } })) }))
vi.mock('@/lib/auth', () => ({ authOptions: {} }))

const target = vi.hoisted(() => ({
  role: 'ANALYSTE',
  memberships: [{ organizationId: 'A', role: 'ANALYSTE' }] as { organizationId: string; role: string }[],
  autresAdmins: 1,
}))
const db = vi.hoisted(() => ({
  userUpdate: vi.fn(async (a: { data: Record<string, unknown> }) => ({ id: 'target1', name: 'T', email: 't@ex.com', role: a.data.role, isActive: true })),
  membershipUpdateMany: vi.fn(async () => ({ count: 1 })),
  autresAdmins: vi.fn(async () => Array.from({ length: target.autresAdmins }, (_, i) => ({ userId: `adm${i}`, role: 'ADMIN', scope: 'NODE', organization: { path: '/A/' } }))),
  transaction: vi.fn(),
}))
vi.mock('@/lib/prisma', () => ({
  prisma: {
    user: {
      findUnique: vi.fn(async () => ({ email: 't@ex.com', role: target.role, memberships: target.memberships })),
      update: db.userUpdate, count: vi.fn(async () => 1),
    },
    orgMembership: { updateMany: db.membershipUpdateMany, findMany: db.autresAdmins },
    organization: { findMany: vi.fn(async (a: { where: { id: { in: string[] } } }) => a.where.id.in.map(id => ({ id, path: `/${id}/` }))) },
    passwordPolicy: { findUnique: vi.fn(async () => null) },
    $transaction: db.transaction,
  },
}))
vi.mock('@/lib/org-context.server', () => ({
  getAnalyseScope: vi.fn(async () => ({ scope: { isSuperAdmin: actor.all, visibleOrgIds: actor.orgIds }, activeOrgId: actor.activeOrgId })),
  getAdminScope: vi.fn(async () => ({ all: actor.all, orgIds: actor.all ? [] : actor.orgIds, activeOrgId: actor.activeOrgId })),
  getAccessibleOrgIds: vi.fn(async () => ({ all: actor.all, ids: actor.orgIds })),
}))
const logs = vi.hoisted(() => ({ audit: vi.fn() }))
vi.mock('@/lib/logger', () => ({ auditLog: logs.audit, getClientIp: vi.fn(() => '') }))
vi.mock('@/lib/email', () => ({ sendEmail: vi.fn(async () => ({ ok: true })) }))
vi.mock('@/lib/email-html', () => ({ emailLayout: vi.fn(() => '') }))
vi.mock('@/lib/account-lifecycle', () => ({ deactivateInactiveAccounts: vi.fn() }))

import { PATCH } from '@/app/api/admin/users/route'

const req = (body: unknown) => ({ json: async () => body, headers: new Headers() }) as never
const majAppartenances = () => db.membershipUpdateMany.mock.calls.map(c => (c as unknown as [{ where: { organizationId: { in: string[] } }; data: { role: string } }])[0])

beforeEach(() => {
  vi.clearAllMocks()
  Object.assign(actor, { id: 'admin1', role: 'ADMIN', all: false, orgIds: ['A'], activeOrgId: 'A' })
  Object.assign(target, { role: 'ANALYSTE', memberships: [{ organizationId: 'A', role: 'ANALYSTE' }], autresAdmins: 1 })
  db.transaction.mockImplementation(async (cb: (tx: unknown) => unknown) =>
    cb({ user: { update: db.userUpdate }, orgMembership: { updateMany: db.membershipUpdateMany } }))
})

describe('PATCH /api/admin/users — changement de rôle synchronisé avec l’appartenance', () => {
  it('ANALYSTE rétrogradé LECTEUR : User.role ET OrgMembership.role de l’organisation passent à LECTEUR', async () => {
    const res = await PATCH(req({ userId: 'target1', role: 'LECTEUR' }))
    expect(res.status).toBe(200)
    expect(db.userUpdate.mock.calls[0][0].data).toMatchObject({ role: 'LECTEUR' })
    expect(majAppartenances()).toEqual([{ where: { userId: 'target1', organizationId: { in: ['A'] } }, data: { role: 'LECTEUR' } }])
  })

  it('LECTEUR promu RISK_MANAGER : l’appartenance obtient le rôle', async () => {
    target.role = 'LECTEUR'; target.memberships = [{ organizationId: 'A', role: 'LECTEUR' }]
    expect((await PATCH(req({ userId: 'target1', role: 'RISK_MANAGER' }))).status).toBe(200)
    expect(majAppartenances()[0].data).toEqual({ role: 'RISK_MANAGER' })
  })

  it('compte membre de plusieurs organisations de l’ADMIN : seule l’organisation active change', async () => {
    actor.orgIds = ['A', 'A1']
    target.memberships = [{ organizationId: 'A', role: 'ANALYSTE' }, { organizationId: 'A1', role: 'RSSI' }]
    expect((await PATCH(req({ userId: 'target1', role: 'LECTEUR' }))).status).toBe(200)
    expect(majAppartenances()[0].where.organizationId.in).toEqual(['A'])
  })

  it('compte partagé avec une organisation hors périmètre : appartenance de l’ADMIN seule, rôle global inchangé', async () => {
    target.memberships = [{ organizationId: 'A', role: 'ANALYSTE' }, { organizationId: 'B', role: 'RSSI' }]
    expect((await PATCH(req({ userId: 'target1', role: 'LECTEUR' }))).status).toBe(200)
    expect(majAppartenances()[0].where.organizationId.in).toEqual(['A'])
    expect(db.userUpdate).not.toHaveBeenCalled()
  })

  it('compte hors périmètre (aucune appartenance dans l’organisation de l’ADMIN) → 403, rien d’écrit', async () => {
    target.memberships = [{ organizationId: 'B', role: 'ANALYSTE' }]
    expect((await PATCH(req({ userId: 'target1', role: 'LECTEUR' }))).status).toBe(403)
    expect(db.userUpdate).not.toHaveBeenCalled(); expect(db.membershipUpdateMany).not.toHaveBeenCalled()
  })

  it('SUPER_ADMIN : toutes les appartenances du compte', async () => {
    Object.assign(actor, { role: 'SUPER_ADMIN', all: true, orgIds: [], activeOrgId: null })
    target.memberships = [{ organizationId: 'A', role: 'ANALYSTE' }, { organizationId: 'B', role: 'RSSI' }]
    expect((await PATCH(req({ userId: 'target1', role: 'LECTEUR' }))).status).toBe(200)
    expect(majAppartenances()[0].where.organizationId.in).toEqual(['A', 'B'])
    expect(db.userUpdate).toHaveBeenCalled()
  })

  it('SUPER_ADMIN, compte sans appartenance : rôle global seul, aucune appartenance créée', async () => {
    Object.assign(actor, { role: 'SUPER_ADMIN', all: true, orgIds: [], activeOrgId: null })
    target.memberships = []
    expect((await PATCH(req({ userId: 'target1', role: 'LECTEUR' }))).status).toBe(200)
    expect(db.userUpdate).toHaveBeenCalled(); expect(db.membershipUpdateMany).not.toHaveBeenCalled()
  })

  it('dernier ADMIN de l’organisation rétrogradé → 400 LAST_ORG_ADMIN, rien d’écrit', async () => {
    target.role = 'ADMIN'; target.memberships = [{ organizationId: 'A', role: 'ADMIN' }]; target.autresAdmins = 0
    const res = await PATCH(req({ userId: 'target1', role: 'ANALYSTE' }))
    expect(res.status).toBe(400)
    // `error` = code d'API (apiErrorMessage côté page → message traduit apiErrors.LAST_ORG_ADMIN).
    expect(await res.json()).toEqual(expect.objectContaining({ error: 'LAST_ORG_ADMIN', code: 'LAST_ORG_ADMIN' }))
    expect(db.userUpdate).not.toHaveBeenCalled(); expect(db.membershipUpdateMany).not.toHaveBeenCalled()
  })

  it('journalise les organisations modifiées', async () => {
    await PATCH(req({ userId: 'target1', role: 'LECTEUR' }))
    const call = logs.audit.mock.calls.find(c => c[0] === 'ROLE_CHANGED')!
    expect(call[1].details).toMatchObject({ oldRole: 'ANALYSTE', newRole: 'LECTEUR', organizationIds: ['A'] })
  })

  // KO-I2 (recette v2) : compte multi-organisations, rôle d'instance CONTROLEUR, rôle LECTEUR dans l'organisation gérée.
  it('KO-I2 : oldRole = rôle dans l’organisation modifiée ; la réponse porte le nouveau rôle d’organisation', async () => {
    target.role = 'CONTROLEUR'; target.memberships = [{ organizationId: 'A', role: 'LECTEUR' }, { organizationId: 'B', role: 'CONTROLEUR' }]
    const res = await PATCH(req({ userId: 'target1', role: 'METIER' }))
    expect(res.status).toBe(200)
    expect((await res.json()).user).toMatchObject({ orgRole: 'METIER' })
    const call = logs.audit.mock.calls.find(c => c[0] === 'ROLE_CHANGED')!
    expect(call[1].details).toMatchObject({ oldRole: 'LECTEUR', newRole: 'METIER', organizationIds: ['A'] })
  })

  it('ADMIN qui retire ses propres droits : code d’erreur traduisible (ADMIN_AUTO_RETRAIT), 400', async () => {
    const res = await PATCH(req({ userId: 'admin1', role: 'ANALYSTE' }))
    expect(res.status).toBe(400)
    expect(await res.json()).toEqual(expect.objectContaining({ error: 'ADMIN_AUTO_RETRAIT' }))
  })
})
