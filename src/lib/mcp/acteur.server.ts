// ─── Rôle porté par une clé MCP ──────────────────────────────────────────────
// Une clé d'API n'a pas de rôle propre : elle agit pour le compte de son CRÉATEUR, avec son rôle EFFECTIF dans
// l'organisation de la clé (getEffectiveRoleForOrg, A01/CWE-863). Les outils de lecture appliquent donc le même RBAC
// que les écrans. Clé sans créateur, créateur désactivé ou qui n'est plus membre : aucun acteur (lecture refusée).
import { prisma } from '@/lib/prisma'
import { acteurDeCle } from '@/lib/api-key-acteur.server'
import { analyseWhereClause, type UserRole } from '@/lib/permissions'
import type { McpContext } from './tools.server'

export interface ActeurMcp { userId: string; role: UserRole }

/**
 * Résout l'acteur d'une clé. Appelé UNE fois par requête dans `authenticateMcpRequest` (refus si null) ; un contexte
 * qui porte déjà l'acteur résolu le renvoie sans nouvelle lecture.
 */
export async function acteurMcp(ctx: { organizationId: string; keyId: string; acteur?: ActeurMcp }): Promise<ActeurMcp | null> {
  if (ctx.acteur) return ctx.acteur
  const key = await prisma.apiKey.findFirst({ where: { id: ctx.keyId, organizationId: ctx.organizationId }, select: { createdBy: true } })
  return acteurDeCle(key?.createdBy, ctx.organizationId)
}

/**
 * Filtre Prisma des analyses visibles par l'acteur de la clé, borné à l'organisation de la clé : même règle que les
 * écrans (`analyseWhereClause` : corbeille exclue, admin = tout le périmètre, sinon propres + partagées, lecture
 * globale = + publiées). À combiner en `AND` avec les autres filtres.
 */
export function analysesVisibles(ctx: McpContext) {
  return analyseWhereClause(ctx.acteur.userId, ctx.acteur.role, { visibleOrgIds: [ctx.organizationId] })
}
