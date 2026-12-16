// Recette 2026-12-16 : statistiques de /admin/users calculées sur le rôle d'ORGANISATION (OrgMembership.role), pas sur
// le rôle d'instance (User.role) qui ne reflète pas les droits réels dans l'organisation.
import { describe, it, expect } from 'vitest'
import { roleOrganisation, statistiquesRoles } from '@/lib/admin-users-stats'

describe('roleOrganisation', () => {
  const m = [{ organizationId: 'orgB', role: 'ANALYSTE' }, { organizationId: 'orgA', role: 'RSSI' }]
  it('appartenance dans l’organisation active prioritaire', () => {
    expect(roleOrganisation(m, { activeOrgId: 'orgA', orgIds: ['orgA', 'orgB'] })).toBe('RSSI')
  })
  it('sinon la première appartenance dans le périmètre géré', () => {
    expect(roleOrganisation(m, { activeOrgId: null, orgIds: ['orgB'] })).toBe('ANALYSTE')
  })
  it('périmètre global (SUPER_ADMIN) : première appartenance ; aucune appartenance → null', () => {
    expect(roleOrganisation(m, { activeOrgId: null, orgIds: null })).toBe('ANALYSTE')
    expect(roleOrganisation([], { activeOrgId: 'orgA', orgIds: ['orgA'] })).toBeNull()
  })
  it('appartenance hors périmètre ignorée', () => {
    expect(roleOrganisation([{ organizationId: 'orgZ', role: 'ADMIN' }], { activeOrgId: 'orgA', orgIds: ['orgA'] })).toBeNull()
  })
})

describe('statistiquesRoles', () => {
  it('compte le rôle d’organisation, pas le rôle d’instance', () => {
    const users = [
      { role: 'ANALYSTE', orgRole: 'ADMIN' }, // ADMIN de l'org mais ANALYSTE d'instance (cas démo)
      { role: 'ANALYSTE', orgRole: 'ANALYSTE' },
      { role: 'RSSI', orgRole: null }, // aucune appartenance dans le périmètre : non compté
    ]
    expect(statistiquesRoles(users, ['ANALYSTE', 'ADMIN', 'RSSI'])).toEqual([
      { role: 'ANALYSTE', count: 1 }, { role: 'ADMIN', count: 1 }, { role: 'RSSI', count: 0 },
    ])
  })
})
