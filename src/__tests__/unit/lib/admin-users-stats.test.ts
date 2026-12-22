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

// KO-I2 (recette v2 2026-12-16) : /admin/users affichait le rôle d'instance (User.role) au lieu du rôle dans
// l'organisation ; après un changement réussi, la liste revenait à l'ancien rôle.
import { roleAffiche, apresChangementRole, rolesAvantApres } from '@/lib/admin-users-stats'

describe('roleAffiche', () => {
  it('rôle d’organisation prioritaire sur le rôle d’instance', () => {
    expect(roleAffiche({ role: 'CONTROLEUR', orgRole: 'LECTEUR' })).toBe('LECTEUR')
  })
  it('sans appartenance dans le périmètre : rôle d’instance ; SUPER_ADMIN reste affiché tel quel', () => {
    expect(roleAffiche({ role: 'ANALYSTE', orgRole: null })).toBe('ANALYSTE')
    expect(roleAffiche({ role: 'SUPER_ADMIN', orgRole: 'ANALYSTE' })).toBe('SUPER_ADMIN')
  })
})

describe('apresChangementRole', () => {
  it('reprend le rôle d’organisation renvoyé par l’API (compte multi-organisations)', () => {
    const u = { id: 'u', role: 'CONTROLEUR', orgRole: 'CONTROLEUR' as string | null }
    expect(apresChangementRole(u, { role: 'CONTROLEUR', orgRole: 'LECTEUR' })).toEqual({ id: 'u', role: 'CONTROLEUR', orgRole: 'LECTEUR' })
  })
  it('réponse sans orgRole : rôle d’organisation inchangé', () => {
    const u = { id: 'u', role: 'ANALYSTE', orgRole: null as string | null }
    expect(apresChangementRole(u, { role: 'LECTEUR' })).toEqual({ id: 'u', role: 'LECTEUR', orgRole: null })
  })
})

describe('rolesAvantApres (journal ROLE_CHANGED et réponse du PATCH)', () => {
  const perimetre = { activeOrgId: 'D', orgIds: ['D'] }
  it('ancien rôle = rôle dans l’organisation modifiée, pas le rôle d’instance', () => {
    const app = [{ organizationId: 'B', role: 'CONTROLEUR' }, { organizationId: 'D', role: 'LECTEUR' }]
    expect(rolesAvantApres(app, ['D'], 'METIER', perimetre, 'CONTROLEUR')).toEqual({ ancien: 'LECTEUR', nouveau: 'METIER' })
  })
  it('aucune appartenance modifiée : rôle d’instance avant, nouveau rôle après (rôle global seul)', () => {
    expect(rolesAvantApres([], [], 'LECTEUR', { activeOrgId: null, orgIds: null }, 'ANALYSTE')).toEqual({ ancien: 'ANALYSTE', nouveau: 'LECTEUR' })
  })
})
