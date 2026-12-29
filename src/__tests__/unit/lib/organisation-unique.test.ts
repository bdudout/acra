// Installation neuve (essai du 2026-12-29) : le super-administrateur devait choisir une organisation alors qu'il n'y en a
// qu'une. Elle est maintenant active d'office, SANS restreindre sa vue (comptes et analyses sans organisation compris).
import { beforeEach, describe, expect, it, vi } from 'vitest'

const h = vi.hoisted(() => ({ orgs: [] as { id: string; path: string; parentId: string | null }[], membres: [] as unknown[], cookie: undefined as string | undefined }))
vi.mock('@/lib/prisma', () => ({ prisma: {
  orgMembership: { findMany: vi.fn(async () => h.membres) },
  organization: { findMany: vi.fn(async ({ where }: { where?: { id?: { in: string[] } } } = {}) => h.orgs.filter(o => !where?.id || where.id.in.includes(o.id))) },
} }))
vi.mock('next/headers', () => ({ cookies: async () => ({ get: () => (h.cookie ? { value: h.cookie } : undefined) }) }))

import { getAdminScope, getAnalyseScope } from '@/lib/org-context.server'

const A = { id: 'A', path: '/A/', parentId: null }, B = { id: 'B', path: '/B/', parentId: null }
beforeEach(() => { h.orgs = [A]; h.membres = []; h.cookie = undefined })

describe('super-administrateur, une seule organisation', () => {
  it.each([[undefined], ['A'], ['supprimee']])('cookie %s : active d’office, vue complète conservée', async cookie => {
    h.cookie = cookie
    expect(await getAnalyseScope('u', 'SUPER_ADMIN')).toMatchObject({ role: 'SUPER_ADMIN', activeOrgId: 'A', scope: { visibleOrgIds: ['A'], isSuperAdmin: true } })
    expect(await getAdminScope('u', 'SUPER_ADMIN')).toEqual({ all: true, orgIds: ['A'], activeOrgId: 'A' })
  })
})

describe('sans changement ailleurs', () => {
  it('plusieurs organisations : vue « toutes », puis vue restreinte une fois l’organisation choisie', async () => {
    h.orgs = [A, B]
    expect(await getAnalyseScope('u', 'SUPER_ADMIN')).toMatchObject({ activeOrgId: null, scope: { visibleOrgIds: ['A', 'B'], isSuperAdmin: true } })
    h.cookie = 'B'
    expect(await getAnalyseScope('u', 'SUPER_ADMIN')).toMatchObject({ activeOrgId: 'B', scope: { visibleOrgIds: ['B'], isSuperAdmin: false } })
  })
  it('aucune organisation : rien d’actif', async () => {
    h.orgs = []
    expect((await getAnalyseScope('u', 'SUPER_ADMIN')).activeOrgId).toBeNull()
  })
  it('un compte ordinaire sans appartenance ne reçoit jamais l’organisation unique', async () => {
    expect(await getAnalyseScope('u', 'ADMIN')).toMatchObject({ role: 'LECTEUR', activeOrgId: null, scope: { visibleOrgIds: [], isSuperAdmin: false } })
  })
})
