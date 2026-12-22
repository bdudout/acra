/**
 * Recette 2026-12-16 (E-K1) — changer le rôle d'un compte dans /admin/users doit changer le rôle RÉEL dans
 * l'organisation (`OrgMembership.role`), sans élargir la portée d'un ADMIN d'organisation.
 */
import { describe, expect, it } from 'vitest'
import { planChangementRole } from '@/lib/changement-role'

const base = {
  actorRole: 'ADMIN', actorAll: false, actorVisibleOrgIds: ['A', 'A1'], activeOrgId: 'A',
  targetRole: 'ANALYSTE', nouveauRole: 'LECTEUR', orgsSansAutreAdmin: [] as string[],
}

describe('planChangementRole', () => {
  it('ADMIN d’org : met à jour l’appartenance de l’organisation active et le rôle global', () => {
    expect(planChangementRole({ ...base, appartenances: [{ organizationId: 'A', role: 'ANALYSTE' }] }))
      .toEqual({ ok: true, majRoleGlobal: true, orgIds: ['A'] })
  })

  it('ADMIN d’org, compte membre d’une filiale de son sous-arbre seulement → cette appartenance', () => {
    expect(planChangementRole({ ...base, appartenances: [{ organizationId: 'A1', role: 'ANALYSTE' }] }))
      .toEqual({ ok: true, majRoleGlobal: true, orgIds: ['A1'] })
  })

  it('plusieurs organisations dans son périmètre : ne change que celle de l’organisation active', () => {
    const p = planChangementRole({ ...base, appartenances: [{ organizationId: 'A', role: 'ANALYSTE' }, { organizationId: 'A1', role: 'RSSI' }] })
    expect(p).toEqual({ ok: true, majRoleGlobal: true, orgIds: ['A'] })
  })

  it('compte partagé avec une organisation hors périmètre : seule l’appartenance de l’ADMIN change, pas le rôle global', () => {
    const p = planChangementRole({ ...base, appartenances: [{ organizationId: 'A', role: 'ANALYSTE' }, { organizationId: 'B', role: 'RSSI' }] })
    expect(p).toEqual({ ok: true, majRoleGlobal: false, orgIds: ['A'] })
  })

  it('compte sans appartenance dans le périmètre de l’ADMIN → 403 OUT_OF_SCOPE', () => {
    expect(planChangementRole({ ...base, appartenances: [{ organizationId: 'B', role: 'ANALYSTE' }] }))
      .toEqual({ ok: false, status: 403, code: 'OUT_OF_SCOPE' })
    expect(planChangementRole({ ...base, appartenances: [] }))
      .toEqual({ ok: false, status: 403, code: 'OUT_OF_SCOPE' })
  })

  it('SUPER_ADMIN : toutes les appartenances et le rôle global', () => {
    const p = planChangementRole({ ...base, actorRole: 'SUPER_ADMIN', actorAll: true, actorVisibleOrgIds: [], activeOrgId: null,
      appartenances: [{ organizationId: 'A', role: 'ANALYSTE' }, { organizationId: 'B', role: 'RSSI' }] })
    expect(p).toEqual({ ok: true, majRoleGlobal: true, orgIds: ['A', 'B'] })
  })

  it('SUPER_ADMIN, compte sans appartenance : rôle global seul', () => {
    expect(planChangementRole({ ...base, actorRole: 'SUPER_ADMIN', actorAll: true, appartenances: [] }))
      .toEqual({ ok: true, majRoleGlobal: true, orgIds: [] })
  })

  it('promotion en SUPER_ADMIN : les appartenances ne prennent pas ce rôle d’instance', () => {
    expect(planChangementRole({ ...base, actorRole: 'SUPER_ADMIN', actorAll: true, nouveauRole: 'SUPER_ADMIN', appartenances: [{ organizationId: 'A', role: 'ADMIN' }] }))
      .toEqual({ ok: true, majRoleGlobal: true, orgIds: [] })
  })

  it('cible SUPER_ADMIN gérée par un ADMIN → 403', () => {
    expect(planChangementRole({ ...base, targetRole: 'SUPER_ADMIN', appartenances: [{ organizationId: 'A', role: 'ADMIN' }] }))
      .toEqual({ ok: false, status: 403, code: 'SUPER_ADMIN_ONLY' })
  })

  it('dernier ADMIN de l’organisation rétrogradé → 400 LAST_ORG_ADMIN', () => {
    const p = planChangementRole({ ...base, targetRole: 'ADMIN', appartenances: [{ organizationId: 'A', role: 'ADMIN' }], orgsSansAutreAdmin: ['A'] })
    expect(p).toEqual({ ok: false, status: 400, code: 'LAST_ORG_ADMIN' })
  })

  it('un autre ADMIN subsiste, ou le compte reste ADMIN → autorisé', () => {
    expect(planChangementRole({ ...base, targetRole: 'ADMIN', appartenances: [{ organizationId: 'A', role: 'ADMIN' }] }).ok).toBe(true)
    expect(planChangementRole({ ...base, targetRole: 'ADMIN', nouveauRole: 'ADMIN', appartenances: [{ organizationId: 'A', role: 'ADMIN' }], orgsSansAutreAdmin: ['A'] }).ok).toBe(true)
  })
})
