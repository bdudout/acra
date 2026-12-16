// ─── Statistiques de rôles de /admin/users (recette 2026-12-16) ───
// Les compteurs par rôle portent sur le rôle d'ORGANISATION (OrgMembership.role, celui que lit withAccess), pas sur le
// rôle d'instance (User.role) : un inscrit de démo est ANALYSTE d'instance mais ADMIN de sa propre organisation.
// Module pur (tests : admin-users-stats.test.ts).

export type AppartenanceStats = { organizationId: string; role: string }

/**
 * Rôle d'un compte dans le périmètre géré : appartenance à l'organisation active, sinon la première appartenance dans
 * le périmètre (`orgIds`, null = périmètre global du SUPER_ADMIN non focalisé) ; aucune → null.
 */
export function roleOrganisation(
  appartenances: readonly AppartenanceStats[], perimetre: { activeOrgId: string | null; orgIds: readonly string[] | null },
): string | null {
  const dansPerimetre = appartenances.filter(a => perimetre.orgIds === null || perimetre.orgIds.includes(a.organizationId))
  const active = perimetre.activeOrgId ? dansPerimetre.find(a => a.organizationId === perimetre.activeOrgId) : undefined
  return (active ?? dansPerimetre[0])?.role ?? null
}

/** Nombre de comptes par rôle d'organisation (`orgRole`), dans l'ordre des rôles donnés ; sans rôle d'org : non compté. */
export function statistiquesRoles<R extends string>(users: readonly { orgRole: string | null }[], roles: readonly R[]): { role: R; count: number }[] {
  return roles.map(role => ({ role, count: users.filter(u => u.orgRole === role).length }))
}
