/**
 * GET  /api/admin/demo-config  — Réglages démo effectifs + tableau de bord (orgs
 *                                actives, prochaines purges).
 * PUT  /api/admin/demo-config  — Enregistrer les réglages (surcharges DemoConfig).
 * POST /api/admin/demo-config  — { action: 'purge' } : purge manuelle immédiate.
 *
 * Réservé au SUPER_ADMIN, sur une instance de démo prouvée (`isDemoInstance()`).
 * Les réglages surchargent DEMO_DEFAULTS et sont persistés dans Configuration.demoConfig.
 */
import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { updateGlobalConfiguration } from '@/lib/configuration-server'
import { z } from 'zod'
import { auditLog, getClientIp } from '@/lib/logger'
import { resolveDemoConfig, orgExpiresAt, daysUntilPurge, type DemoConfig } from '@/lib/demo'
import { isDemoInstance, getDemoConfig, purgeExpiredDemoOrgs } from '@/lib/demo-server'
import { requireInstanceAdmin } from '@/lib/route-guard.server'

const ConfigSchema = z.object({
  inactivityDays:    z.coerce.number().int().min(1).max(3650),
  hardCapDays:       z.coerce.number().int().min(1).max(3650),
  warningDays:       z.coerce.number().int().min(0).max(365),
  maxAnalysesPerOrg: z.coerce.number().int().min(1).max(100000),
  maxActiveOrgs:     z.coerce.number().int().min(1).max(1000000),
})

/** Réglages de démo : SUPER_ADMIN (garde commune) ET instance de démo prouvée. */
async function requireSuperAdminDemo() {
  const g = await requireInstanceAdmin()
  if (g.error) return g
  if (!(await isDemoInstance())) return { error: NextResponse.json({ error: 'Instance non démo' }, { status: 403 }), session: null, user: null }
  return g
}

/** Tableau de bord : orgs actives + prochaines purges (les plus proches d'abord). */
async function dashboard(cfg: DemoConfig) {
  const orgs = await prisma.organization.findMany({
    where: { actif: true, id: { not: 'global' } },
    select: { id: true, nom: true, createdAt: true, lastActivityAt: true },
  })
  const now = new Date()
  const upcoming = orgs
    .map(o => ({
      id: o.id,
      nom: o.nom,
      createdAt: o.createdAt,
      lastActivityAt: o.lastActivityAt,
      expiresAt: orgExpiresAt(o, cfg),
      daysUntilPurge: daysUntilPurge(o, cfg, now),
    }))
    .sort((a, b) => a.expiresAt.getTime() - b.expiresAt.getTime())
  return { activeOrgs: orgs.length, upcoming: upcoming.slice(0, 50) }
}

// GET /api/admin/demo-config — lit la configuration du mode démo de l'instance (SUPER_ADMIN).
export async function GET() {
  const { error } = await requireSuperAdminDemo()
  if (error) return error
  const cfg = await getDemoConfig()
  const config = await prisma.configuration.findUnique({ where: { id: 'global' }, select: { demoConfig: true } })
  return NextResponse.json({
    config: cfg,
    overridesSet: config?.demoConfig != null,
    ...(await dashboard(cfg)),
  })
}

// PUT /api/admin/demo-config — met à jour la configuration du mode démo (SUPER_ADMIN).
export async function PUT(req: NextRequest) {
  const { error, session } = await requireSuperAdminDemo()
  if (error) return error

  const parsed = ConfigSchema.safeParse(await req.json().catch(() => ({})))
  if (!parsed.success) {
    return NextResponse.json({ error: 'Données invalides', details: parsed.error.flatten() }, { status: 400 })
  }
  // On persiste la config résolue (normalisée) pour éviter les valeurs partielles.
  const resolved = resolveDemoConfig(parsed.data)
  await updateGlobalConfiguration({ demoConfig: resolved as unknown as object })
  await auditLog('DEMO_CONFIG_UPDATED', {
    userId: (session!.user as { id: string }).id, ip: getClientIp(req),
    targetType: 'configuration', details: { ...resolved },
  })
  return NextResponse.json({ ok: true, config: resolved, ...(await dashboard(resolved)) })
}

// POST /api/admin/demo-config — action « purge » : supprime les organisations de démo expirées (SUPER_ADMIN).
export async function POST(req: NextRequest) {
  const { error, session } = await requireSuperAdminDemo()
  if (error) return error
  const body = await req.json().catch(() => ({}))
  if (body?.action !== 'purge') {
    return NextResponse.json({ error: 'Action inconnue' }, { status: 400 })
  }
  const { purged, orgIds, failed } = await purgeExpiredDemoOrgs()
  const userId = (session!.user as { id: string }).id
  const ip = getClientIp(req)
  await auditLog('DEMO_ORG_PURGED', {
    userId, ip, targetType: 'organization', details: { purged, orgIds, manual: true },
  })
  // Comme le cron : une organisation en échec est tracée (retentée au prochain passage).
  if (failed.length > 0) {
    await auditLog('DEMO_ORG_PURGE_FAILED', {
      userId, ip, targetType: 'organization', details: { failed: failed.length, orgIds: failed, manual: true },
    })
  }
  const cfg = await getDemoConfig()
  return NextResponse.json({ ok: true, purged, failed: failed.length, failedOrgIds: failed, ...(await dashboard(cfg)) })
}
