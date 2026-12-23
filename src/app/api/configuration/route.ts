import { NextResponse } from 'next/server'
import { Prisma } from '@prisma/client'
import { prisma } from '@/lib/prisma'
import { buildDefaultConfig } from '@/lib/configuration-defaults'
import { getAnalyseScope } from '@/lib/org-context.server'
import { resolveScaleConfigTargetId, ROOT_ORG_ID } from '@/lib/configuration-server'
import { echellesSchema, peutEditerEchelles, SELECT_ECHELLES } from '@/lib/configuration-schema'
import { auditLog, getClientIp } from '@/lib/logger'
import { withAccess } from '@/lib/with-access.server'
import type { SessionUser } from '@/lib/route-guard.server'
import { canAdminInstance } from '@/lib/permissions'

// Configuration à manipuler selon le mode (SHARED → racine ; PER_ORG → org active) et droit de la modifier, sur le rôle
// EFFECTIF dans l'organisation active (A01/CWE-863). La ligne racine « global » est partagée par toute l'instance et porte
// aussi ses réglages (modules, API, démo…) : seuls ses champs d'échelle sont écrits ici, par le SUPER_ADMIN, ou par
// l'ADMIN de l'organisation « global » si l'instance n'en a pas d'autre (audit 2026-12-23, constat 2).
async function cibleEchelles(user: SessionUser): Promise<{ id: string; modifiable: boolean }> {
  const { activeOrgId, role } = await getAnalyseScope(user.id, user.role)
  const id = await resolveScaleConfigTargetId(activeOrgId)
  const autresOrganisations = id === ROOT_ORG_ID && !canAdminInstance(user)
    ? await prisma.organization.count({ where: { id: { not: ROOT_ORG_ID } } })
    : 0
  return { id, modifiable: peutEditerEchelles({ instanceRole: user.role, role, activeOrgId, cible: id, autresOrganisations }) }
}

// Même trace que le réglage de portée des échelles (admin/scales-scope).
const journaliser = (req: Request, user: SessionUser, id: string, echelles: string) => auditLog('ORGANIZATION_CONFIG_UPDATED', {
  userId: user.id, userRole: user.role, ...(id === ROOT_ORG_ID ? {} : { organizationId: id }),
  targetId: id, targetType: 'organization', ip: getClientIp(req as never), details: { echelles },
})

// Toutes les méthodes fonctionnent sans organisation active (échelle racine) : org: 'none',
// rôle EFFECTIF résolu dans le handler.

// GET /api/configuration — échelle de l'organisation active (selon le mode de portée), pour tout utilisateur
// authentifié : champs d'échelle seulement, `modifiable` (droit d'écriture sur la cible), valeurs par défaut sinon.
export const GET = withAccess({ org: 'none' }, async (_req, { user }) => {
  const { id, modifiable } = await cibleEchelles(user)
  const config = await prisma.configuration.findUnique({ where: { id }, select: SELECT_ECHELLES })
  if (!config) return NextResponse.json({ ...buildDefaultConfig(4), isDefault: true, modifiable })
  return NextResponse.json({ ...config, modifiable })
})

// PUT /api/configuration — créer ou mettre à jour l'échelle (ADMIN de l'organisation ; échelle commune : voir cibleEchelles)
export const PUT = withAccess({ org: 'none', rateLimit: { bucket: 'configuration' } }, async (req, { user }) => {
  const { id, modifiable } = await cibleEchelles(user)
  if (!modifiable) return NextResponse.json({ error: 'Seul un administrateur peut modifier les échelles' }, { status: 403 })

  const lu = echellesSchema.safeParse(await req.json().catch(() => null))
  if (!lu.success) return NextResponse.json({ error: 'Données invalides', fields: [...new Set(lu.error.issues.map(i => i.path.join('.')))] }, { status: 400 })

  const { seuilsMatrice, matriceQualitative, ...reste } = lu.data
  const data = {
    ...reste,
    seuilsMatrice: seuilsMatrice ?? undefined,
    matriceQualitative: reste.matriceMode === 'QUALITATIVE' && matriceQualitative ? matriceQualitative : Prisma.DbNull,
  }
  const config = await prisma.configuration.upsert({ where: { id }, create: { id, ...data }, update: data, select: SELECT_ECHELLES })
  await journaliser(req, user, id, 'modifiees')
  return NextResponse.json(config)
})

// DELETE /api/configuration — remettre l'échelle par défaut. Ligne racine : seuls les champs d'échelle changent (elle porte
// les réglages d'instance). Ligne d'une organisation : supprimée, l'échelle héritée s'applique de nouveau.
export const DELETE = withAccess({ org: 'none', rateLimit: { bucket: 'configuration' } }, async (req, { user }) => {
  const { id, modifiable } = await cibleEchelles(user)
  if (!modifiable) return NextResponse.json({ error: 'Seul un administrateur peut réinitialiser les échelles' }, { status: 403 })

  if (id === ROOT_ORG_ID) {
    await prisma.configuration.updateMany({ where: { id }, data: { ...buildDefaultConfig(4), matriceMode: 'QUANTITATIVE', matriceQualitative: Prisma.DbNull } })
  } else {
    await prisma.configuration.deleteMany({ where: { id } })
  }
  await journaliser(req, user, id, 'reinitialisees')
  return NextResponse.json({ ok: true })
})
