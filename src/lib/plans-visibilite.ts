// ─── Plans d'action d'une analyse privée : visibilité de la 2ᵉ ligne (arbitrage 1.0.6, LOT 3) ───
// Par défaut, les plans d'une analyse privée (non partagée, non publiée) ne sont vus que par son propriétaire, les
// personnes avec qui elle est partagée et l'administrateur (`analyseWhereClause`). L'ADMIN de l'organisation peut
// les ouvrir en LECTURE SEULE à la 2ᵉ ligne de défense (`plansPrivesSecondeLigneActive`, éteint par défaut) : seules
// les actions sont livrées, sans lien vers l'analyse elle-même, et aucune route d'écriture ne lit cette règle.
// Une seule règle, lue par toutes les listes qui agrègent des plans (gatherActionItems : /actions, « Mes actions »,
// export des stratégies, outils MCP). Isolation multi-organisation inchangée : le périmètre d'organisation s'applique.
import { analyseWhereClause, type OrgScopeContext, type UserRole } from './permissions'

/** 2ᵉ ligne de défense concernée par l'option. */
export const ROLES_SECONDE_LIGNE_PLANS: readonly UserRole[] = ['CONTROLEUR', 'CONFORMITE', 'DPO']

/** Le rôle voit-il (en lecture seule) les plans des analyses privées de l'organisation ? */
export function voitPlansAnalysesPrivees(role: UserRole | null | undefined, cfg: { plansPrivesSecondeLigneActive?: boolean }): boolean {
  return !!role && cfg.plansPrivesSecondeLigneActive === true && ROLES_SECONDE_LIGNE_PLANS.includes(role)
}

/**
 * Analyses dont les PLANS sont listés pour l'utilisateur : `analyseWhereClause` par défaut ; avec l'option et un rôle
 * de 2ᵉ ligne, toutes les analyses non supprimées de son périmètre d'organisation.
 */
export function analysePlansWhereClause(userId: string, role: UserRole, scope: OrgScopeContext | undefined, cfg: { plansPrivesSecondeLigneActive?: boolean }) {
  if (!voitPlansAnalysesPrivees(role, cfg)) return analyseWhereClause(userId, role, scope)
  return { deletedAt: null, ...(scope && !scope.isSuperAdmin ? { organizationId: { in: scope.visibleOrgIds } } : {}) }
}
