// ─── Préparation NIS 2 : saisie d'une organisation (docs/specs/preparation-nis2.md) ───
import { NextResponse } from 'next/server'
import { Prisma } from '@prisma/client'
import { prisma } from '@/lib/prisma'
import { withAccess } from '@/lib/with-access.server'
import { peutGererConformite } from '@/lib/permissions'
import { getOrgConfig } from '@/lib/org-config.server'
import { listReferentiels } from '@/lib/referentiel.server'
import { getServerLocale } from '@/lib/i18n'
import { schemaSaisieNis2 } from '@/lib/nis2-preparation-schema'
import { auditLog, getClientIp } from '@/lib/logger'

const refus = (status: number, error: string, extra?: Record<string, unknown>) => NextResponse.json({ error, ...extra }, { status })
const enDate = (v: string | null) => (v ? new Date(`${v}T00:00:00Z`) : null)

/**
 * PATCH : enregistre les seuls champs envoyés (statut et réponses, dates, contact, référentiel suivi). Gestion de la
 * conformité, sur le rôle effectif dans l'organisation visée. L'évaluation de conformité n'est jamais modifiée ici.
 */
export const PATCH = withAccess({ org: { param: 'orgId' }, allow: peutGererConformite, rateLimit: { bucket: 'org-nis2' }, body: schemaSaisieNis2 }, async (req, { user, role, orgId, body }) => {
  // Un super-administrateur a un rôle partout : l'organisation doit exister.
  if (!(await prisma.organization.findUnique({ where: { id: orgId }, select: { id: true } }))) return refus(404, 'not_found')
  if (!(await getOrgConfig(orgId)).nis2Active) return refus(403, 'module_inactif')
  if (body.referentiel) {
    const connus = await listReferentiels(orgId, await getServerLocale())
    if (!connus.some(r => r.code === body.referentiel && r.actif && r.code !== 'CUSTOM')) return refus(400, 'invalid_body', { fields: ['referentiel'] })
  }

  const { statut, reponses, contactNom, contactEmail, referentiel, preEnregistreLe, mesuresApprouveesLe, directionFormeeLe, contactAnssiVerifieLe, exerciceLe } = body
  const dates = Object.fromEntries(Object.entries({ preEnregistreLe, mesuresApprouveesLe, directionFormeeLe, contactAnssiVerifieLe, exerciceLe })
    .flatMap(([k, v]) => (v === undefined ? [] : [[k, enDate(v)]])))
  const data = {
    ...dates,
    ...(contactNom !== undefined && { contactNom }),
    ...(contactEmail !== undefined && { contactEmail }),
    ...(referentiel !== undefined && { referentiel }),
    ...(reponses !== undefined && { reponses: reponses ?? Prisma.DbNull }),
    ...(statut !== undefined && { statut, statutConfirmeLe: statut === 'A_DETERMINER' ? null : new Date() }),
  }
  const avant = await prisma.preparationNis2.findUnique({ where: { organizationId: orgId }, select: { statut: true } })
  await prisma.preparationNis2.upsert({ where: { organizationId: orgId }, create: { organizationId: orgId, ...data }, update: data })
  // Noms des champs seulement : ni nom ni adresse du contact dans le journal.
  await auditLog('NIS2_PREPARATION_UPDATED', {
    userId: user.id, userRole: role, organizationId: orgId, ip: getClientIp(req), targetType: 'preparation_nis2', targetId: orgId,
    details: { champs: Object.keys(body).sort(), ...(statut !== undefined && { statutAvant: avant?.statut ?? 'A_DETERMINER', statutApres: statut }) },
  })
  return NextResponse.json({ ok: true })
})
