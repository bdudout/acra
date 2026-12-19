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

// ─── Rôle affiché et rôle journalisé (KO-I2, recette v2 2026-12-16) ───
// L'écran et le journal `ROLE_CHANGED` portent sur le rôle dans l'organisation gérée (`OrgMembership.role`), pas sur
// le rôle d'instance : sinon, pour un compte multi-organisations, la liste revient à l'ancien rôle après un changement
// réussi et le journal enregistre un `oldRole` faux.

/** Rôle à afficher dans la liste : rôle d'organisation, sinon rôle d'instance ; SUPER_ADMIN (instance) prime. */
export function roleAffiche(u: { role: string; orgRole?: string | null }): string {
  if (u.role === 'SUPER_ADMIN') return u.role
  return u.orgRole ?? u.role
}

/** Ligne mise à jour après un PATCH réussi : rôle d'instance et rôle d'organisation renvoyés par l'API. */
export function apresChangementRole<U extends { role: string; orgRole?: string | null }>(
  u: U, reponse: { role: string; orgRole?: string | null },
): U {
  return { ...u, role: reponse.role, orgRole: reponse.orgRole !== undefined ? reponse.orgRole : u.orgRole } as U
}

/**
 * Rôle d'organisation avant et après un changement portant sur les appartenances `orgIds` : même règle que la liste
 * (`roleOrganisation`). Aucune appartenance dans le périmètre → rôle d'instance avant, nouveau rôle après.
 */
export function rolesAvantApres(
  appartenances: readonly AppartenanceStats[], orgIds: readonly string[], nouveauRole: string,
  perimetre: { activeOrgId: string | null; orgIds: readonly string[] | null }, roleInstance: string,
): { ancien: string; nouveau: string } {
  const apres = appartenances.map(a => (orgIds.includes(a.organizationId) ? { ...a, role: nouveauRole } : a))
  return {
    ancien: roleOrganisation(appartenances, perimetre) ?? roleInstance,
    nouveau: roleOrganisation(apres, perimetre) ?? nouveauRole,
  }
}
