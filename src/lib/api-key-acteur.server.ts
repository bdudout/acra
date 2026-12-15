// ─── Acteur d'une clé d'API (créateur et rôle effectif) ──────────────────────
// Une clé d'API n'a pas de rôle propre : elle agit pour le compte de son CRÉATEUR. Point unique de résolution, partagé
// par la surface MCP (lib/mcp/acteur.server.ts) et l'API v1/v2 (lib/api-auth.server.ts) : créateur existant et actif,
// puis rôle EFFECTIF dans l'organisation de la clé (getEffectiveRoleForOrg, A01/CWE-863).
import { prisma } from '@/lib/prisma'
import { getEffectiveRoleForOrg } from '@/lib/org-context.server'
import type { UserRole } from '@/lib/permissions'

export interface ActeurCle { userId: string; role: UserRole }

/** Créateur de la clé s'il existe et est actif (sinon null). */
export async function createurActif(createdBy: string | null | undefined): Promise<{ id: string; role: UserRole } | null> {
  if (!createdBy) return null
  const user = await prisma.user.findUnique({ where: { id: createdBy }, select: { id: true, role: true, isActive: true } })
  if (!user || user.isActive === false) return null
  return { id: user.id, role: user.role as UserRole }
}

/** Acteur de la clé : créateur actif ET membre de l'organisation de la clé, avec son rôle effectif (sinon null). */
export async function acteurDeCle(createdBy: string | null | undefined, organizationId: string): Promise<ActeurCle | null> {
  const user = await createurActif(createdBy)
  if (!user) return null
  const role = await getEffectiveRoleForOrg(user.id, user.role, organizationId)
  return role ? { userId: user.id, role } : null
}
