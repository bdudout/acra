// ─── Créateur d'une entité : ADMIN de ce qu'il crée ──────────────────────────
// Un ADMIN de portée NODE n'a aucun droit dans les filiales (audit 2026-12-23) : sans appartenance, il ne verrait plus
// l'entité qu'il vient de créer. Il en devient ADMIN (ce nœud seul). Rien à faire si une portée SUBTREE la couvre déjà.
// À n'appeler que pour une organisation que l'acteur VIENT de créer.

import { getEffectiveRoleForOrg } from '@/lib/org-context.server'
import { isAdminRole, type UserRole } from '@/lib/permissions'
import { prisma } from '@/lib/prisma'

export async function rattacherCreateurEntite(acteur: { id: string; role: UserRole }, entiteId: string): Promise<void> {
  const role = await getEffectiveRoleForOrg(acteur.id, acteur.role, entiteId)
  if (role && isAdminRole(role)) return
  await prisma.orgMembership.create({ data: { userId: acteur.id, organizationId: entiteId, role: 'ADMIN', scope: 'NODE' } })
}
