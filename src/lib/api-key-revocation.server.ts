// ─── Révocation des clés d'API d'un utilisateur ──────────────────────────────
// Une clé d'API agit pour le compte de son créateur (cf. lib/api-key-acteur.server.ts). Quand ce créateur est suspendu,
// supprimé ou retiré d'une organisation, ses clés (de toutes ses organisations, ou de celles qui ne lui sont plus
// accessibles, sous-arbres compris) sont révoquées : l'accès machine ne survit pas au départ (MCP-11). L'authentification
// refuse déjà une clé dont le créateur n'est plus actif ni membre ; la révocation rend l'état visible et définitif
// (une réactivation ou une nouvelle appartenance ne la rouvre pas).

import { prisma } from '@/lib/prisma'
import { getAccessibleOrgIds } from '@/lib/org-context.server'
import type { UserRole } from '@/lib/permissions'

/** Client Prisma ou transaction : seule la table des clés est utilisée. */
type DbCles = { apiKey: { updateMany: (args: { where: object; data: { revokedAt: Date } }) => Promise<{ count: number }> } }

/**
 * Révoque les clés non révoquées créées par `userId` (toutes, ou celles des `organizationIds`). Renvoie le nombre.
 * `db` : transaction en cours (ex. suppression de compte), sinon le client global.
 */
export async function revoquerClesApiUtilisateur(userId: string, organizationIds?: string[], db: DbCles = prisma): Promise<number> {
  if (organizationIds && organizationIds.length === 0) return 0
  const res = await db.apiKey.updateMany({
    where: { createdBy: userId, revokedAt: null, ...(organizationIds ? { organizationId: { in: organizationIds } } : {}) },
    data: { revokedAt: new Date() },
  })
  return res.count
}

/** Révoque en une requête les clés non révoquées créées par plusieurs utilisateurs (désactivation en masse). */
export async function revoquerClesApiUtilisateurs(userIds: string[]): Promise<number> {
  if (userIds.length === 0) return 0
  const res = await prisma.apiKey.updateMany({ where: { createdBy: { in: userIds }, revokedAt: null }, data: { revokedAt: new Date() } })
  return res.count
}

/**
 * Après le retrait d'une appartenance : révoque les clés du créateur dans TOUTES les organisations qui ne lui sont plus
 * accessibles (getAccessibleOrgIds : appartenances directes et sous-arbres SUBTREE). Une appartenance SUBTREE retirée
 * révoque donc aussi les clés créées dans les descendants qu'aucune autre appartenance ne couvre. Compte supprimé ou
 * désactivé : toutes ses clés. Accès à toutes les organisations (SUPER_ADMIN) : rien.
 */
export async function revoquerClesHorsPerimetre(userId: string): Promise<number> {
  const user = await prisma.user.findUnique({ where: { id: userId }, select: { role: true, isActive: true } })
  if (!user || user.isActive === false) return revoquerClesApiUtilisateur(userId)
  const acces = await getAccessibleOrgIds(userId, user.role as UserRole)
  if (acces.all) return 0
  const res = await prisma.apiKey.updateMany({
    where: { createdBy: userId, revokedAt: null, organizationId: { notIn: acces.ids } },
    data: { revokedAt: new Date() },
  })
  return res.count
}
