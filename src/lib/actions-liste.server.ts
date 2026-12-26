// ─── Chargement de la vue unifiée des actions — partagé par la liste et l'export ──
// Même périmètre et mêmes droits pour GET /api/actions et GET /api/actions/export : organisation active, ou bilan
// consolidé en lecture du SUPER_ADMIN ; modules et correspondance du porteur de chaque organisation ; `mine=1`.
import { prisma } from './prisma'
import { getAnalyseScope } from './org-context.server'
import { resolvePageOrganizationIds } from './org-context'
import { getOrgConfig } from './org-config.server'
import { gatherActionItems } from './action-items.server'
import type { ActionItem } from './action-items'
import type { FiltresActions } from './action-items-liste'
import type { EntiteRef } from './entites'
import { filtrerMesActions, type IdentiteUtilisateur } from './mes-actions'
import type { AccesPlans, ModulesPlans } from './plan-action-origines.server'
import type { UserRole } from './permissions'

export interface ActionsOrg { orgId: string; items: ActionItem[]; mod: ModulesPlans; access: AccesPlans }

/** null : aucune organisation lisible (400 `organization_required`). */
export async function chargerActions(user: { id: string; role: UserRole; name?: string | null; email?: string | null }, sp: URLSearchParams) {
  const scope = await getAnalyseScope(user.id, user.role)
  const orgIds = resolvePageOrganizationIds(scope.activeOrgId, scope.scope)
  if (!orgIds.length) return null
  // Identité de référence lue en base (la session peut ne porter ni nom ni e-mail).
  const moi: IdentiteUtilisateur | null = sp.get('mine') === '1'
    ? (await prisma.user.findUnique({ where: { id: user.id }, select: { name: true, email: true } })) ?? { name: user.name ?? null, email: user.email ?? null }
    : null
  const orgs = await Promise.all(orgIds.map(async (orgId): Promise<ActionsOrg> => {
    const c = await getOrgConfig(orgId)
    const mod: ModulesPlans = {
      incidentsActive: c.incidentsActive,
      controlePermanentActive: c.controlePermanentActive,
      auditInterneActive: c.auditInterneActive,
      registreRisquesActive: c.registreRisquesActive,
      conformiteActive: c.conformiteActive,
      strategieActive: !!c.strategieActive,
      plansPrivesSecondeLigneActive: c.plansPrivesSecondeLigneActive,
    }
    const correspondance = c.optionsGolden?.mesActions?.correspondance
    const access: AccesPlans = { userId: user.id, role: scope.role, scope: scope.scope, correspondance, ...(moi ? { mien: moi } : {}) }
    const tous = await gatherActionItems(orgId, mod, access)
    return { orgId, mod, access, items: moi ? filtrerMesActions(tous, moi, correspondance) : tous }
  }))
  return { scope, orgIds, mine: !!moi, orgs, items: orgs.flatMap(o => o.items) }
}

/** Référentiel des entités : seulement si le filtre par entité est demandé (périmètre des organisations lues). */
export async function entitesDuFiltre(f: FiltresActions, orgIds: string[]): Promise<EntiteRef[]> {
  if (!f.entite.id) return []
  return (await prisma.entite.findMany({
    where: { organizationId: { in: orgIds } },
    select: { id: true, nom: true, type: true, alias: true, codeExterne: true, parentId: true, source: true, valideAu: true },
  })).map(e => ({ ...e, alias: Array.isArray(e.alias) ? (e.alias as string[]) : [] }))
}
