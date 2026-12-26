// Tableau de bord et cartographie : boutons selon le rôle EFFECTIF, dans l'organisation de chaque ligne (vue consolidée comprise).
import { readFileSync } from 'node:fs'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const m = vi.hoisted(() => ({ membres: vi.fn(), orgs: vi.fn() }))
vi.mock('@/lib/prisma', () => ({ prisma: { orgMembership: { findMany: m.membres }, organization: { findMany: m.orgs } } }))
import { orgIdsDonneesConformiteLisibles, rolesEffectifsParOrg } from '@/lib/conformite-lecture.server'

beforeEach(() => {
  m.membres.mockResolvedValue([{ organizationId: 'g', role: 'RSSI', scope: 'SUBTREE' }, { organizationId: 'f1', role: 'LECTEUR', scope: 'NODE' }])
  m.orgs.mockResolvedValue([{ id: 'g', path: '/g/' }, { id: 'f1', path: '/g/f1/' }, { id: 'f2', path: '/g/f2/' }, { id: 'x', path: '/x/' }])
})

describe('rolesEffectifsParOrg', () => {
  it('rôle propre à chaque organisation ; aucune appartenance : absente', async () => {
    const r = await rolesEffectifsParOrg('u1', 'ADMIN', ['g', 'f1', 'f2', 'x'])
    expect([...r]).toEqual([['g', 'RSSI'], ['f1', 'LECTEUR'], ['f2', 'RSSI']])
    expect(await orgIdsDonneesConformiteLisibles('u1', 'ADMIN', ['g', 'f1', 'f2', 'x'])).toEqual(['g', 'f2'])
  })
  it('super-admin : partout', async () => {
    expect((await rolesEffectifsParOrg('u1', 'SUPER_ADMIN', ['x'])).get('x')).toBe('SUPER_ADMIN')
  })
})

describe('écrans : plus de droit calculé sur le rôle de compte', () => {
  const dash = readFileSync('src/app/dashboard/page.tsx', 'utf8')
  it('cartographie : publication avec la règle de l’API, rôle effectif', () => {
    expect(readFileSync('src/app/cartographie/page.tsx', 'utf8')).toContain('canPublish={peutEcrireRegistreRisques(scope.role)}')
  })
  it('tableau de bord : badge et édition de la conformité', () => {
    expect(dash).not.toMatch(/userRole ===/)
    expect(dash).not.toMatch(/role: userRole/)
    expect(dash).toMatch(/peutGererConformite\(rolesParOrg\.get\(oc\.organizationId\)/)
  })
  it('lien /admin/users : rôle effectif ET rôle de compte (exigé par app/admin/layout), sinon lien mort', () => {
    expect(dash).toMatch(/const lienAdmin = isAdminRole\(userRole\) && isAdminRole\(roleEffectif\)/)
    expect(dash.match(/\{lienAdmin && \(/g)).toHaveLength(2)
  })
})
