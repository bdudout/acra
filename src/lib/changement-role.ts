// ─── Changement de rôle d'un compte depuis /admin/users (PUR) ─────────────────
// Recette 2026-12-16 (E-K1). Le rôle RÉEL dans une organisation est `OrgMembership.role` (lu par withAccess et
// getEffectiveRoleForOrg) ; `User.role` est le rôle d'instance (session, menus). Changer le rôle doit donc mettre à
// jour les appartenances concernées, sans élargir la portée de l'administrateur :
//  - SUPER_ADMIN non focalisé : toutes les appartenances du compte, et le rôle d'instance ;
//  - administrateur restreint : l'appartenance de l'organisation ACTIVE si le compte en est membre, sinon celles de son
//    périmètre ; le rôle d'instance n'est modifié que si le compte est ENTIÈREMENT dans son périmètre (un compte
//    partagé garde ses droits dans les autres organisations) ;
//  - le rôle SUPER_ADMIN (instance) n'est jamais posé sur une appartenance ;
//  - une organisation ne perd pas son dernier ADMIN (`orgsSansAutreAdmin`, calculé en base par l'appelant).

export interface AppartenanceRole { organizationId: string; role: string }

export type PlanChangementRole =
  | { ok: true; majRoleGlobal: boolean; orgIds: string[] }
  | { ok: false; status: 400 | 403; code: 'SUPER_ADMIN_ONLY' | 'OUT_OF_SCOPE' | 'LAST_ORG_ADMIN' }

export function planChangementRole(input: {
  actorRole: string
  /** Périmètre complet (SUPER_ADMIN non focalisé). */
  actorAll: boolean
  /** Organisations que l'acteur ADMINISTRE (getAdminScope). */
  actorVisibleOrgIds: string[]
  activeOrgId: string | null
  targetRole: string
  nouveauRole: string
  appartenances: AppartenanceRole[]
  /** Organisations où la cible est le seul ADMIN actif (aucun autre ADMIN direct ni ADMIN « sous-arbre » d'un ancêtre). */
  orgsSansAutreAdmin: string[]
}): PlanChangementRole {
  if (input.targetRole === 'SUPER_ADMIN' && input.actorRole !== 'SUPER_ADMIN') return { ok: false, status: 403, code: 'SUPER_ADMIN_ONLY' }

  let orgIds: string[]
  let majRoleGlobal: boolean
  if (input.actorAll) {
    orgIds = input.appartenances.map(a => a.organizationId)
    majRoleGlobal = true
  } else {
    const visible = new Set(input.actorVisibleOrgIds)
    const dansPerimetre = input.appartenances.filter(a => visible.has(a.organizationId)).map(a => a.organizationId)
    if (dansPerimetre.length === 0) return { ok: false, status: 403, code: 'OUT_OF_SCOPE' }
    orgIds = input.activeOrgId && dansPerimetre.includes(input.activeOrgId) ? [input.activeOrgId] : dansPerimetre
    majRoleGlobal = dansPerimetre.length === input.appartenances.length
  }
  if (input.nouveauRole === 'SUPER_ADMIN') orgIds = []

  if (input.nouveauRole !== 'ADMIN' && input.nouveauRole !== 'SUPER_ADMIN') {
    const seul = new Set(input.orgsSansAutreAdmin)
    const perdAdmin = input.appartenances.some(a => orgIds.includes(a.organizationId) && a.role === 'ADMIN' && seul.has(a.organizationId))
    if (perdAdmin) return { ok: false, status: 400, code: 'LAST_ORG_ADMIN' }
  }
  return { ok: true, majRoleGlobal, orgIds }
}

/**
 * Rôle d'instance (`User.role`) d'un compte après le retrait d'appartenances (audit 2026-12-23). Un ADMIN d'organisation
 * peut l'avoir posé (création du compte, changement de rôle) : il ne doit pas survivre à l'appartenance qui le portait.
 * Ne fait qu'ABAISSER : SUPER_ADMIN (posé au niveau instance), ANALYSTE et LECTEUR (rôles de base) inchangés ; un autre
 * rôle est gardé s'il est encore porté par une appartenance, sinon un ADMIN prend son premier rôle restant ; à défaut LECTEUR.
 */
export function roleInstanceApresRetrait(roleInstance: string, rolesRestants: readonly string[]): string {
  if (['SUPER_ADMIN', 'ANALYSTE', 'LECTEUR'].includes(roleInstance) || rolesRestants.includes(roleInstance)) return roleInstance
  return (roleInstance === 'ADMIN' ? rolesRestants[0] : undefined) ?? 'LECTEUR'
}

/** Identifiants des ancêtres STRICTS d'une organisation, d'après son chemin matérialisé "/<racine>/…/<id>/". */
export function ancetresDepuisChemin(path: string, orgId: string): string[] {
  return path.split('/').filter(Boolean).filter(id => id !== orgId)
}
