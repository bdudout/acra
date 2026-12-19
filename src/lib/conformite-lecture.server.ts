// ─── Lecture des données de conformité par organisation (rejeu 16) ───
// Organisations dont l'utilisateur peut lire les données de conformité (taux, non-conformités) selon son rôle EFFECTIF
// dans chacune (`peutLireDonneesConformite` : ni Lecteur ni Métier). Deux requêtes, quel que soit le nombre d'organisations.
import { prisma } from '@/lib/prisma'
import { peutLireDonneesConformite, type UserRole } from '@/lib/permissions'
import { roleEffectifDansOrg, type Membership } from '@/lib/org-context'

export async function orgIdsDonneesConformiteLisibles(userId: string, instanceRole: UserRole, orgIds: string[]): Promise<string[]> {
  if (orgIds.length === 0) return []
  if (instanceRole === 'SUPER_ADMIN') return [...orgIds]
  const memberships = (await prisma.orgMembership.findMany({ where: { userId }, select: { organizationId: true, role: true, scope: true } })) as Membership[]
  if (memberships.length === 0) return []
  const orgs = await prisma.organization.findMany({
    where: { id: { in: [...new Set([...orgIds, ...memberships.map(m => m.organizationId)])] } },
    select: { id: true, path: true },
  })
  return orgIds.filter(id => {
    const role = roleEffectifDansOrg(id, memberships, orgs)
    return role !== null && peutLireDonneesConformite(role)
  })
}
