// ─── Donnée golden : organisation et rôle d'une cible qualité (lot G2c-3) ───
// Module de la cible inactif dans son organisation (incidents, registre des risques pour processus et risques du
// registre, réglementaire pour le registre TIC — mêmes drapeaux que les pages) → null (404).
// Les routes /api/qualite/* n'acceptent jamais l'organisation du client : la cible est chargée par id DANS le périmètre
// de l'utilisateur (analyse : analyseAccessWhere + canViewAnalyse ; autres objets : getAccessibleOrgIds), puis le rôle
// effectif est résolu dans l'organisation DE LA CIBLE. Hors périmètre (ou analyse non lisible) → null (404 sans
// divulgation).
import { prisma } from '@/lib/prisma'
import { analyseAccessWhere, getAccessibleOrgIds, getEffectiveRoleForOrg } from '@/lib/org-context.server'
import { getOrgConfig } from '@/lib/org-config.server'
import { canViewAnalyse, resolveAnalyseRole, type UserRole } from '@/lib/permissions'
import type { CibleQualite } from '@/lib/double-validation'

export type CibleResolue = { orgId: string; role: UserRole }

async function resoudreAnalyse(userId: string, instanceRole: UserRole, analyseId: string): Promise<CibleResolue | null> {
  const a = await prisma.analyse.findFirst({
    where: await analyseAccessWhere(userId, instanceRole, analyseId),
    select: { organizationId: true, userId: true, statut: true, deletedAt: true, accesUtilisateurs: { select: { userId: true, permission: true } } },
  })
  if (!a || a.deletedAt || !a.organizationId) return null
  const role = resolveAnalyseRole(instanceRole, a.organizationId, await getEffectiveRoleForOrg(userId, instanceRole, a.organizationId))
  if (!canViewAnalyse({ id: userId, role }, { userId: a.userId, accesUtilisateurs: a.accesUtilisateurs, statut: a.statut })) return null
  return { orgId: a.organizationId, role }
}

/** Organisation de la cible et rôle effectif de l'utilisateur dans celle-ci ; null si la cible n'est pas lisible. */
export async function resoudreCibleQualite(userId: string, instanceRole: UserRole, cibleType: CibleQualite, cibleId: string): Promise<CibleResolue | null> {
  if (cibleType === 'ANALYSE') return resoudreAnalyse(userId, instanceRole, cibleId)
  if (cibleType === 'RISQUE') {
    const r = await prisma.risque.findFirst({ where: { id: cibleId }, select: { analyseId: true } })
    return r ? resoudreAnalyse(userId, instanceRole, r.analyseId) : null
  }
  const { all, ids } = await getAccessibleOrgIds(userId, instanceRole)
  const where = { id: cibleId, ...(all ? {} : { organizationId: { in: ids } }) }
  const select = { organizationId: true } as const
  const row = cibleType === 'INCIDENT' ? await prisma.incident.findFirst({ where, select })
    : cibleType === 'CONTRAT_TIC' ? await prisma.arrangementTic.findFirst({ where, select })
    : cibleType === 'PROCESSUS' ? await prisma.processus.findFirst({ where, select })
    : await prisma.riskItem.findFirst({ where, select })
  if (!row?.organizationId) return null
  const cfg = await getOrgConfig(row.organizationId)
  const moduleActif = cibleType === 'INCIDENT' ? cfg.incidentsActive : cibleType === 'CONTRAT_TIC' ? cfg.reglementaireActive : cfg.registreRisquesActive
  if (!moduleActif) return null
  const role = await getEffectiveRoleForOrg(userId, instanceRole, row.organizationId)
  return role ? { orgId: row.organizationId, role } : null
}
