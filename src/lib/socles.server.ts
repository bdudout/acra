// ─── Analyses socles : périmètre commun à la liste et à l'héritage ───────────
// Un socle est proposé / hérité s'il est hors corbeille, détenu par l'utilisateur ou partagé avec lui, ET rattaché à
// l'organisation active, à l'une de ses filiales visibles ou à l'une de ses organisations mères (socle de groupe).
// Sans ce filtre, le cadrage d'une autre organisation (autre client, ancienne appartenance) pouvait être recopié.
import type { Prisma } from '@prisma/client'
import { prisma } from '@/lib/prisma'
import { ancetresDepuisChemin } from '@/lib/changement-role'
import type { OrgScopeContext } from '@/lib/permissions'

export async function soclesWhere(userId: string, activeOrgId: string | null, scope: OrgScopeContext): Promise<Prisma.AnalyseWhereInput> {
  const org = activeOrgId ? await prisma.organization.findUnique({ where: { id: activeOrgId }, select: { path: true } }) : null
  const meres = activeOrgId && org?.path ? ancetresDepuisChemin(org.path, activeOrgId) : []
  return {
    isSocle: true,
    deletedAt: null,
    organizationId: { in: [...new Set([...scope.visibleOrgIds, ...meres])] },
    OR: [{ userId }, { accesUtilisateurs: { some: { userId } } }],
  }
}
