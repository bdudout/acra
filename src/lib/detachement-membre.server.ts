// ─── Sortie d'un membre d'une organisation ───────────────────────────────────
// Point UNIQUE de retrait d'une appartenance (entités, administration d'instance, comptes, SCIM). Audit 2026-12-23 : la
// seule suppression de `OrgMembership` laissait au compte détaché ses accès nominatifs, ses analyses et son rôle d'instance.
//  - une organisation ne perd pas son dernier ADMIN (LAST_ORG_ADMIN) ;
//  - les accès nominatifs aux analyses des organisations perdues (sous-arbres compris) sont supprimés ;
//  - ses analyses y sont réattribuées à un ADMIN effectif de l'organisation : ce sont des preuves GRC, elles y restent ;
//  - le rôle d'instance qui ne repose plus sur aucune appartenance est abaissé ;
//  - ses clés d'API hors périmètre sont révoquées (MCP-11).

import { revoquerClesHorsPerimetre } from '@/lib/api-key-revocation.server'
import { ancetresDepuisChemin, roleInstanceApresRetrait } from '@/lib/changement-role'
import { auditLog } from '@/lib/logger'
import { orgsPerduesApresRetrait } from '@/lib/org-context.server'
import { isAdminRole, type UserRole } from '@/lib/permissions'
import { prisma } from '@/lib/prisma'
import { membresEffectifs } from '@/lib/qualite-demande'

/**
 * ADMIN EFFECTIFS actifs de chaque organisation, hors `sauf` : appartenance directe, ou « sous-arbre » de l'ancêtre le
 * plus proche. Ordre stable (administrateurs directs d'abord, puis ancienneté du rattachement).
 */
async function adminsEffectifs(orgIds: readonly string[], sauf: string): Promise<Map<string, string[]>> {
  const out = new Map<string, string[]>()
  if (!orgIds.length) return out
  const orgs = await prisma.organization.findMany({ where: { id: { in: [...orgIds] } }, select: { id: true, path: true } })
  for (const o of orgs) {
    const rows = await prisma.orgMembership.findMany({
      where: {
        userId: { not: sauf }, user: { isActive: true },
        OR: [{ organizationId: o.id }, { organizationId: { in: ancetresDepuisChemin(o.path, o.id) }, scope: 'SUBTREE' }],
      },
      select: { userId: true, role: true, scope: true, organization: { select: { path: true } } },
      orderBy: { createdAt: 'asc' },
    })
    const membres = membresEffectifs(o.path, rows.map(r => ({ userId: r.userId, role: r.role, scope: r.scope, path: r.organization.path })))
    out.set(o.id, membres.filter(m => isAdminRole(m.role as UserRole)).map(m => m.userId))
  }
  return out
}

/** Organisations (parmi `adminOrgIds`, où la cible est ADMIN) qui n'auraient plus aucun ADMIN effectif actif sans elle. */
export async function orgsSansAutreAdmin(targetId: string, adminOrgIds: readonly string[]): Promise<string[]> {
  const admins = await adminsEffectifs(adminOrgIds, targetId)
  return [...admins].filter(([, ids]) => ids.length === 0).map(([id]) => id)
}

export type Detachement =
  | { ok: true; analysesReattribuees: number; analysesSansRepreneur: number; accesSupprimes: number; roleInstanceAbaisse: string | null }
  | { ok: false; status: 400; code: 'LAST_ORG_ADMIN' }

/**
 * Retire les appartenances DIRECTES de `userId` aux organisations `organizationIds`, avec toutes les conséquences décrites
 * en tête de fichier.
 * - `acteur` : repreneur des analyses s'il est lui-même ADMIN de l'organisation (ou SUPER_ADMIN, à défaut d'ADMIN) ;
 * - `dernierAdmin: 'autoriser'` : départ constaté par l'annuaire (SCIM), qui doit toujours couper l'accès ;
 *   `'si-seul-membre'` : organisation en cours de fermeture par le SUPER_ADMIN (elle doit être vide pour être supprimée).
 */
export async function detacherMembre(p: {
  userId: string
  organizationIds: string[]
  acteur?: { id: string; role: UserRole } | null
  dernierAdmin?: 'refuser' | 'si-seul-membre' | 'autoriser'
  ip?: string
}): Promise<Detachement> {
  const { userId, organizationIds, acteur = null, dernierAdmin = 'refuser' } = p
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: { role: true, memberships: { select: { organizationId: true, role: true }, orderBy: { createdAt: 'asc' } } },
  })
  const retirees = (user?.memberships ?? []).filter(m => organizationIds.includes(m.organizationId))
  if (!user || !retirees.length) return { ok: true, analysesReattribuees: 0, analysesSansRepreneur: 0, accesSupprimes: 0, roleInstanceAbaisse: null }

  if (dernierAdmin !== 'autoriser') {
    let seules = await orgsSansAutreAdmin(userId, retirees.filter(m => m.role === 'ADMIN').map(m => m.organizationId))
    if (seules.length && dernierAdmin === 'si-seul-membre') {
      const autres = await prisma.orgMembership.findMany({ where: { organizationId: { in: seules }, userId: { not: userId } }, select: { organizationId: true } })
      seules = seules.filter(id => autres.some(a => a.organizationId === id))
    }
    if (seules.length) return { ok: false, status: 400, code: 'LAST_ORG_ADMIN' }
  }

  const perdues = await orgsPerduesApresRetrait(userId, user.role as UserRole, organizationIds)
  const possedees = perdues.length
    ? await prisma.analyse.findMany({ where: { userId, organizationId: { in: perdues } }, select: { id: true, organizationId: true } })
    : []
  const admins = await adminsEffectifs([...new Set(possedees.map(a => a.organizationId))], userId)
  const transferts = [...admins].flatMap(([orgId, ids]) => {
    const repreneur = acteur && ids.includes(acteur.id) ? acteur.id
      : ids[0] ?? (acteur?.role === 'SUPER_ADMIN' && acteur.id !== userId ? acteur.id : null)
    return repreneur ? [{ orgId, repreneur, analyseIds: possedees.filter(a => a.organizationId === orgId).map(a => a.id) }] : []
  })
  const roleApres = roleInstanceApresRetrait(user.role, user.memberships.filter(m => !organizationIds.includes(m.organizationId)).map(m => m.role)) as UserRole

  const accesSupprimes = await prisma.$transaction(async tx => {
    await tx.orgMembership.deleteMany({ where: { userId, organizationId: { in: organizationIds } } })
    const acces = perdues.length
      ? await tx.analyseAcces.deleteMany({ where: { userId, analyse: { organizationId: { in: perdues } } } })
      : { count: 0 }
    for (const t of transferts) {
      await tx.analyse.updateMany({ where: { id: { in: t.analyseIds }, userId }, data: { userId: t.repreneur } })
      // Le repreneur devient propriétaire : son éventuel accès nominatif fait double emploi.
      await tx.analyseAcces.deleteMany({ where: { userId: t.repreneur, analyseId: { in: t.analyseIds } } })
    }
    if (roleApres !== user.role) await tx.user.update({ where: { id: userId }, data: { role: roleApres } })
    return acces.count
  })
  await revoquerClesHorsPerimetre(userId)

  for (const t of transferts) {
    await auditLog('ANALYSE_REASSIGNED', {
      userId: acteur?.id, userRole: acteur?.role, targetId: userId, targetType: 'user', organizationId: t.orgId, ip: p.ip,
      details: { from: userId, to: t.repreneur, count: t.analyseIds.length, analyseIds: t.analyseIds.slice(0, 100), reason: 'member-detached' },
    })
  }
  const analysesReattribuees = transferts.reduce((n, t) => n + t.analyseIds.length, 0)
  return {
    ok: true, analysesReattribuees, analysesSansRepreneur: possedees.length - analysesReattribuees, accesSupprimes,
    roleInstanceAbaisse: roleApres !== user.role ? roleApres : null,
  }
}
