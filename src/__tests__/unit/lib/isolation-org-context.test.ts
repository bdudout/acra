/**
 * Audit 2026-12-23 — isolation : sans appartenance, le rôle d'instance ne donne rien ; l'ancêtre « sous-arbre » le plus
 * proche l'emporte quel que soit l'ordre des lignes ; être propriétaire d'une analyse ne suffit plus à l'ouvrir.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest'

type M = { organizationId: string; role: string; scope: string; organization?: { nom: string } }
const h = vi.hoisted(() => ({ memberships: [] as unknown[] }))
const orgs = [
  { id: 'G', path: '/G/', parentId: null }, { id: 'F', path: '/G/F/', parentId: 'G' }, { id: 'U', path: '/G/F/U/', parentId: 'F' },
  { id: 'X', path: '/X/', parentId: null }, { id: 'N', path: '/', parentId: null },
]
type W = { where?: { id?: { in: string[] }; OR?: { path: { startsWith: string } }[] } }
vi.mock('@/lib/prisma', () => ({ prisma: {
  orgMembership: { findMany: vi.fn(async () => h.memberships) },
  organization: { findMany: vi.fn(async ({ where }: W = {}) => orgs.filter(o => where?.id ? where.id.in.includes(o.id) : (where?.OR ?? []).some(c => o.path.startsWith(c.path.startsWith)))) },
} }))
const cookie = vi.hoisted(() => ({ org: undefined as string | undefined }))
vi.mock('next/headers', () => ({ cookies: async () => ({ get: () => (cookie.org ? { value: cookie.org } : undefined) }) }))

import { analyseAccessWhere, getAccessibleOrgIds, getAdminOrgIds, getAnalyseScope, getEffectiveRoleForOrg, orgsPerduesApresRetrait } from '@/lib/org-context.server'
import { membresEffectifs } from '@/lib/qualite-demande'
import { roleInstanceApresRetrait } from '@/lib/changement-role'

const m = (organizationId: string, role: string, scope = 'SUBTREE'): M => ({ organizationId, role, scope, organization: { nom: organizationId } })
beforeEach(() => { h.memberships = []; cookie.org = undefined })

describe('sans appartenance', () => {
  it.each(['ADMIN', 'RSSI', 'RISK_MANAGER'] as const)('rôle d’instance %s → LECTEUR sans organisation', async role => {
    const s = await getAnalyseScope('u', role)
    expect(s).toMatchObject({ role: 'LECTEUR', activeOrgId: null, scope: { visibleOrgIds: [], isSuperAdmin: false } })
  })
})

describe('plusieurs appartenances SUBTREE : la plus proche, de façon déterministe', () => {
  const lignes = [m('G', 'ADMIN'), m('F', 'LECTEUR')]
  it.each([[lignes], [[...lignes].reverse()]])('ordre %#', async rows => {
    h.memberships = rows
    cookie.org = 'U'
    expect(await getEffectiveRoleForOrg('u', 'ANALYSTE', 'U')).toBe('LECTEUR')
    expect((await getAnalyseScope('u', 'ANALYSTE')).role).toBe('LECTEUR')
    expect((await getAdminOrgIds('u', 'ANALYSTE')).ids).toEqual(['G'])
    const apps = (rows as M[]).map(r => ({ userId: 'u', role: r.role, scope: r.scope, path: orgs.find(o => o.id === r.organizationId)!.path }))
    expect(membresEffectifs('/G/F/U/', apps)).toEqual([{ userId: 'u', role: 'LECTEUR' }])
  })
  it('LECTEUR direct d’une filiale : l’ADMIN du groupe ne l’administre pas', async () => {
    h.memberships = [m('G', 'ADMIN'), m('F', 'LECTEUR', 'NODE')]
    expect((await getAdminOrgIds('u', 'ANALYSTE')).ids.sort()).toEqual(['G', 'U'])
  })
})

it('organisation au chemin non calculé (« / ») : ne couvre qu’elle-même, jamais toute l’instance', async () => {
  h.memberships = [m('N', 'ADMIN')]
  expect((await getAccessibleOrgIds('u', 'ANALYSTE')).ids).toEqual(['N'])
  expect(await getEffectiveRoleForOrg('u', 'ANALYSTE', 'X')).toBeNull()
})

it('analyseAccessWhere : appartenance ou partage explicite, la propriété seule ne suffit pas', async () => {
  h.memberships = [m('G', 'ANALYSTE', 'NODE')]
  expect(await analyseAccessWhere('u', 'ANALYSTE', 'a1')).toEqual({ id: 'a1', OR: [{ organizationId: { in: ['G'] } }, { accesUtilisateurs: { some: { userId: 'u' } } }] })
})

it('orgsPerduesApresRetrait : sous-arbre compris, sauf ce qu’une autre appartenance couvre', async () => {
  h.memberships = [m('G', 'ADMIN'), m('F', 'RSSI')]
  expect(await orgsPerduesApresRetrait('u', 'ANALYSTE', ['G'])).toEqual(['G'])
  expect(await orgsPerduesApresRetrait('u', 'ANALYSTE', ['F'])).toEqual([])
  expect(await orgsPerduesApresRetrait('u', 'SUPER_ADMIN', ['G', 'F'])).toEqual([])
})

it.each([
  ['ADMIN', [], 'LECTEUR'], ['ADMIN', ['RSSI'], 'RSSI'], ['ADMIN', ['LECTEUR', 'ADMIN'], 'ADMIN'], ['RSSI', ['ADMIN'], 'LECTEUR'],
  ['SUPER_ADMIN', [], 'SUPER_ADMIN'], ['ANALYSTE', ['ADMIN'], 'ANALYSTE'], ['LECTEUR', ['ADMIN'], 'LECTEUR'],
])('roleInstanceApresRetrait(%s, %j) → %s', (role, restants, attendu) => {
  expect(roleInstanceApresRetrait(role, restants)).toBe(attendu)
})
