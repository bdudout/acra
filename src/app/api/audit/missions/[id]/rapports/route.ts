/**
 * POST /api/audit/missions/[id]/rapports — uploader un rapport/preuve (PDF, doc…)
 * rattaché à une mission d'audit. Multipart (champ `file`). Auditeur / admin.
 * Les octets vivent hors base (document-storage) ; seules les métadonnées sont
 * stockées dans le champ JSON `rapports` de la mission.
 */
import { NextResponse } from 'next/server'
import { randomUUID, createHash } from 'node:crypto'
import { withAccess } from '@/lib/with-access.server'
import type { SessionUser } from '@/lib/route-guard.server'
import { prisma } from '@/lib/prisma'
import { Prisma } from '@prisma/client'
import { getAnalyseScope, roleSurRessource } from '@/lib/org-context.server'
import { getOrgConfig } from '@/lib/org-config.server'
import { peutEcrireAudit } from '@/lib/permissions'
import { mimeAutorise, contentMatchesMime, sanitizeFilename, storageKeyFor, MAX_DOCUMENT_SIZE } from '@/lib/document'
import { getDocumentStorage } from '@/lib/document-storage'
import { LIMIT_UPLOAD } from '@/lib/rate-limit'
import { refusQuotaStockage } from '@/lib/stockage-quota.server'
import { auditLog, getClientIp } from '@/lib/logger'

export const dynamic = 'force-dynamic'

// Mission cherchée dans le périmètre visible, sans organisation active exigée : `org: 'none'`.
async function loadInScope(user: SessionUser, id: string) {
  const userId = user.id
  const scope = await getAnalyseScope(userId, user.role)
  const orgIds = scope.scope.isSuperAdmin ? null : scope.scope.visibleOrgIds
  const mission = await prisma.auditMission.findFirst({
    where: { id, ...(orgIds ? { organizationId: { in: orgIds } } : {}) },
    select: { id: true, organizationId: true, rapports: true },
  })
  if (!mission) return { error: NextResponse.json({ error: 'Introuvable' }, { status: 404 }) }
  // Rôle EFFECTIF dans l'organisation DE LA RESSOURCE, jamais celui de l'org active (CWE-863).
  const userRole = await roleSurRessource(userId, user.role, mission.organizationId)
  const cfg = await getOrgConfig(mission.organizationId)
  if (!cfg.auditInterneActive) return { error: NextResponse.json({ error: 'Module non activé' }, { status: 403 }) }
  if (!peutEcrireAudit(userRole)) return { error: NextResponse.json({ error: 'Rôle non autorisé' }, { status: 403 }) }
  return { userId, userRole, mission }
}

// POST /api/audit/missions/[id]/rapports — archive (téléverse) un rapport pour une mission d'audit.
export const POST = withAccess({ org: 'none', rateLimit: { bucket: 'depot-fichier', ...LIMIT_UPLOAD } }, async (req, { user, params: { id } }) => {
  const c = await loadInScope(user, id)
  if (c.error) return c.error

  const form = await req.formData().catch(() => null)
  const file = form?.get('file')
  if (!(file instanceof File) || file.size === 0) return NextResponse.json({ error: 'fichier_requis' }, { status: 400 })
  if (file.size > MAX_DOCUMENT_SIZE) return NextResponse.json({ error: 'fichier_trop_gros' }, { status: 400 })
  if (!mimeAutorise(file.type)) return NextResponse.json({ error: 'mime_interdit' }, { status: 400 })

  const rapportId = randomUUID()
  const refusQuota = await refusQuotaStockage(c.mission.organizationId, file.size)
  if (refusQuota) return refusQuota
  const bytes = Buffer.from(await file.arrayBuffer())
  if (!contentMatchesMime(file.type, bytes.subarray(0, 1024))) return NextResponse.json({ error: 'mime_interdit' }, { status: 400 })
  const checksum = createHash('sha256').update(bytes).digest('hex')
  const storageKey = storageKeyFor(c.mission.organizationId, `audit-${id}-${rapportId}`, file.name)
  const storage = await getDocumentStorage()
  await storage.put(storageKey, bytes, file.type)

  const entry = {
    id: rapportId, nom: sanitizeFilename(file.name), mime: file.type, taille: file.size,
    storageKey, checksum, uploadedLe: new Date().toISOString(), uploadedBy: c.userId,
  }
  const rapports = [...(Array.isArray(c.mission.rapports) ? (c.mission.rapports as unknown[]) : []), entry]
  await prisma.auditMission.update({ where: { id }, data: { rapports: rapports as unknown as Prisma.InputJsonValue } })
  await auditLog('ORGANIZATION_CONFIG_UPDATED', {
    userId: c.userId, userRole: c.userRole, organizationId: c.mission.organizationId, ip: getClientIp(req),
    details: { scope: 'audit-mission', action: 'rapport-upload', id, rapportId, taille: file.size },
  })
  return NextResponse.json(entry, { status: 201 })
})
