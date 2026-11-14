import { NextResponse } from 'next/server'
import { Prisma } from '@prisma/client'
import { getOrgConfig, upsertOrgConfigSiInchange } from '@/lib/org-config.server'
import { isAdminRole } from '@/lib/permissions'
import { withAccess } from '@/lib/with-access.server'
import { peutLireRapports } from '@/lib/rapport-acces'
import { accesModuleRapports } from '@/lib/rapport-model'
import { sanitizeRapportsConfig, fusionnerRapportsConfig } from '@/lib/rapport-masquage'
import { auditLog, getClientIp } from '@/lib/logger'
import { prisma } from '@/lib/prisma'
import { ligneOptionsGolden } from '@/lib/options-golden'

export const dynamic = 'force-dynamic'

// GET /api/rapports/config — gabarits surchargés (titre, introduction, sections masquées) de l'organisation.
export const GET = withAccess({ org: 'active', allow: peutLireRapports }, async (_req, { role, orgId }) => {
  const cfg = await getOrgConfig(orgId)
  if (!accesModuleRapports(cfg)) return NextResponse.json({ error: 'module_inactif' }, { status: 404 })
  return NextResponse.json({ canEdit: isAdminRole(role), config: sanitizeRapportsConfig(cfg.rapportsConfig) })
})

// PUT /api/rapports/config — ADMIN de l'organisation uniquement.
export const PUT = withAccess({ org: 'active', allow: isAdminRole, rateLimit: { bucket: 'rapports-config' } }, async (req, { user, role, orgId }) => {
  const config = fusionnerRapportsConfig(await req.json().catch(() => null), (await getOrgConfig(orgId)).rapportsConfig)
  // Options golden (D14) portées par le même JSON : celles propres à l'organisation sont conservées.
  // Écriture conditionnée à la version lue : une modification concurrente du même JSON → 409 au lieu d'être écrasée.
  const propre = await prisma.organizationConfig.findUnique({ where: { id: orgId }, select: { rapportsConfig: true, updatedAt: true } })
  const propres = ligneOptionsGolden(propre?.rapportsConfig)
  const json = (propres === undefined ? config : { ...config, optionsGolden: propres }) as unknown as Prisma.InputJsonValue
  if (!(await upsertOrgConfigSiInchange(orgId, { rapportsConfig: json }, propre?.updatedAt ?? null))) return NextResponse.json({ error: 'conflit_concurrent' }, { status: 409 })
  await auditLog('ORGANIZATION_CONFIG_UPDATED', { userId: user.id, userRole: role, organizationId: orgId, ip: getClientIp(req), details: { scope: 'rapport', action: 'config' } })
  return NextResponse.json({ config })
})
