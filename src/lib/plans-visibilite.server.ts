// ─── Plans d'action d'une analyse privée : couche serveur (arbitrage 1.0.6, LOT 3) ───
// Liste brute des plans d'une organisation (GET /api/organizations/[orgId]/plans-actions) : mêmes règles que /actions
// (lib/plans-visibilite) — un plan rattaché à une analyse dont l'utilisateur ne lit pas les plans n'est pas livré.
import { prisma } from '@/lib/prisma'
import { getOrgConfig } from '@/lib/org-config.server'
import { analysePlansWhereClause } from '@/lib/plans-visibilite'
import type { OrgScopeContext, UserRole } from '@/lib/permissions'

/** Analyses de l'organisation dont l'utilisateur ne voit pas les plans (privées pour lui, option comprise). */
export async function analysesAuxPlansMasques(userId: string, role: UserRole, orgId: string, scope: OrgScopeContext): Promise<string[]> {
  const cfg = await getOrgConfig(orgId)
  const [toutes, visibles] = await Promise.all([
    prisma.analyse.findMany({ where: { organizationId: orgId, deletedAt: null }, select: { id: true } }),
    prisma.analyse.findMany({ where: { AND: [analysePlansWhereClause(userId, role, scope, cfg), { organizationId: orgId }] }, select: { id: true } }),
  ])
  const vues = new Set(visibles.map(a => a.id))
  return toutes.map(a => a.id).filter(id => !vues.has(id))
}

/** Clause Prisma (PlanAction) excluant les plans rattachés à l'une de ces analyses ; {} s'il n'y en a aucune. */
export function exclurePlansDesAnalyses(ids: readonly string[]) {
  if (!ids.length) return {}
  return { NOT: { liens: { some: { OR: [{ type: 'RISQUE_ANALYSE', ref: { in: [...ids] } }, { type: 'ANALYSE', targetId: { in: [...ids] } }] } } } }
}
