/** Audit 2026-12-23 — sortie d'un membre sur vraie base : plus aucun accès, analyses conservées par l'organisation. */
import { afterAll, describe, expect, it, vi } from 'vitest'
import { prisma } from '@/lib/prisma'
import { makeOrg, makeUser, jsonRequest } from './helpers'

const session = vi.hoisted(() => ({ user: null as null | { id: string; role: string } }))
vi.mock('next-auth', () => ({ getServerSession: vi.fn(async () => (session.user ? { user: session.user } : null)) }))
vi.mock('@/lib/auth', () => ({ authOptions: {} }))
vi.mock('next/headers', () => ({ cookies: async () => ({ get: () => undefined }), headers: async () => new Headers() }))

import { DELETE } from '@/app/api/admin/users/route'
import { analyseAccessWhere } from '@/lib/org-context.server'
import { detacherMembre } from '@/lib/detachement-membre.server'

afterAll(async () => { await prisma.$disconnect() })

describe('detacherMembre', () => {
  it('analyses réattribuées, accès supprimés, rôle d’instance abaissé ; l’autre organisation est intacte', async () => {
    const A = await makeOrg('A'), B = await makeOrg('B')
    const chef = await makeUser('ANALYSTE', [{ id: A.id, role: 'ADMIN' }])
    const u = await makeUser('ADMIN', [{ id: A.id, role: 'ADMIN' }, { id: B.id, role: 'RSSI' }])
    const sienne = await prisma.analyse.create({ data: { userId: u.id, nom: 'a', organizationId: A.id } })
    const ailleurs = await prisma.analyse.create({ data: { userId: u.id, nom: 'b', organizationId: B.id } })
    const partagee = await prisma.analyse.create({ data: { userId: chef.id, nom: 'c', organizationId: A.id, accesUtilisateurs: { create: { userId: u.id, permission: 'EDITION' } } } })

    expect(await detacherMembre({ userId: u.id, organizationIds: [A.id] })).toMatchObject({ ok: true, analysesReattribuees: 1, accesSupprimes: 1, roleInstanceAbaisse: 'RSSI' })
    expect((await prisma.analyse.findUniqueOrThrow({ where: { id: sienne.id } })).userId).toBe(chef.id)
    for (const [id, visible] of [[sienne.id, false], [partagee.id, false], [ailleurs.id, true]] as const) {
      expect(!!(await prisma.analyse.findFirst({ where: await analyseAccessWhere(u.id, 'RSSI', id) }))).toBe(visible)
    }
    expect((await prisma.user.findUniqueOrThrow({ where: { id: u.id } })).role).toBe('RSSI')
  })

  it('dernier ADMIN : refus, appartenance conservée', async () => {
    const A = await makeOrg('A')
    const u = await makeUser('ANALYSTE', [{ id: A.id, role: 'ADMIN' }])
    expect(await detacherMembre({ userId: u.id, organizationIds: [A.id] })).toMatchObject({ ok: false, code: 'LAST_ORG_ADMIN' })
    expect(await prisma.orgMembership.count({ where: { userId: u.id } })).toBe(1)
  })

  it('DELETE /api/admin/users (détachement) : retire le membre du périmètre de l’ADMIN', async () => {
    const A = await makeOrg('A'), B = await makeOrg('B')
    const chef = await makeUser('ADMIN', [{ id: A.id, role: 'ADMIN' }])
    const u = await makeUser('ANALYSTE', [A, B])
    session.user = { id: chef.id, role: 'ADMIN' }
    const res = await DELETE(jsonRequest({ userId: u.id }))
    expect(await res.json()).toEqual({ success: true, detached: true })
    expect((await prisma.orgMembership.findMany({ where: { userId: u.id } })).map(m => m.organizationId)).toEqual([B.id])
  })
})
