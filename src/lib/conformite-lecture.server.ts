// ─── Lecture des données de conformité par organisation (rejeu 16) ───
// Organisations dont l'utilisateur peut lire les données de conformité (taux, non-conformités) selon son rôle EFFECTIF
// dans chacune (`peutLireDonneesConformite` : ni Lecteur ni Métier). Deux requêtes, quel que soit le nombre d'organisations.
import { prisma } from '@/lib/prisma'
import { peutLireDonneesConformite, type UserRole } from '@/lib/permissions'
import { roleEffectifDansOrg, type Membership } from '@/lib/org-context'

/** Rôle EFFECTIF de l'utilisateur dans chaque organisation (absente de la carte sans appartenance couvrante). Deux requêtes. */
export async function rolesEffectifsParOrg(userId: string, instanceRole: UserRole, orgIds: string[]): Promise<Map<string, UserRole>> {
  if (orgIds.length === 0) return new Map()
  if (instanceRole === 'SUPER_ADMIN') return new Map(orgIds.map(id => [id, 'SUPER_ADMIN']))
  const memberships = (await prisma.orgMembership.findMany({ where: { userId }, select: { organizationId: true, role: true, scope: true } })) as Membership[]
  if (memberships.length === 0) return new Map()
  const orgs = await prisma.organization.findMany({
    where: { id: { in: [...new Set([...orgIds, ...memberships.map(m => m.organizationId)])] } },
    select: { id: true, path: true },
  })
  return new Map(orgIds.flatMap(id => {
    const role = roleEffectifDansOrg(id, memberships, orgs)
    return role ? [[id, role] as const] : []
  }))
}

export async function orgIdsDonneesConformiteLisibles(userId: string, instanceRole: UserRole, orgIds: string[]): Promise<string[]> {
  const roles = await rolesEffectifsParOrg(userId, instanceRole, orgIds)
  return orgIds.filter(id => { const role = roles.get(id); return !!role && peutLireDonneesConformite(role) })
}
