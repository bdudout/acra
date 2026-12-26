// ─── Plan d'action d'un risque d'analyse — mise à jour / suppression ─────────
// PATCH  — met à jour un plan d'action (statut, priorité, échéance, titre, porteur).
// DELETE — supprime le plan né sur ce risque, ou l'en détache s'il est né ailleurs ; 409 `action_partagee` s'il y est né et
// répond aussi à d'autres demandes.
// Mêmes gardes que la collection + le plan doit appartenir à l'org de l'analyse ET
// porter un lien RISQUE_ANALYSE vers le risque ciblé (isolation, sinon 404).

import { NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { withAccess } from '@/lib/with-access.server'
import { auditLog, getClientIp } from '@/lib/logger'
import { guardDirectRisk, HORS_CONTENU } from '@/lib/analyse-direct-risk.server'
import { cleanPriorite, RISK_ACTION_STATUTS } from '@/lib/risk-action'
import { detacherOuSupprimer } from '@/lib/plan-action-ajustements.server'
import { refusModifierDepuis } from '@/lib/plan-action-fiche.server'
import { majPorteurId } from '@/lib/plan-action-porteur.server'
import { saisiePorteur } from '@/lib/porteur'
import { getEffectiveRoleForOrg } from '@/lib/org-context.server'

export const dynamic = 'force-dynamic'

/** Plan de l'organisation portant un lien RISQUE_ANALYSE vers ce risque de l'analyse éditée ; null sinon. */
async function planOfRisk(planId: string, riskId: string, analyseId: string, organizationId: string): Promise<{ porteur: string | null } | null> {
  if ((await prisma.risque.count({ where: { id: riskId, analyseId } })) === 0) return null
  return prisma.planAction.findFirst({
    where: { id: planId, organizationId, liens: { some: { type: 'RISQUE_ANALYSE', targetId: riskId } } }, select: { porteur: true },
  })
}

/** Champs assainis d'une mise à jour partielle d'un plan d'action de risque. */
function sanitizePlanPatch(body: Record<string, unknown>): Record<string, unknown> {
  const out: Record<string, unknown> = {}
  if (typeof body.titre === 'string' && body.titre.trim()) out.titre = body.titre.trim().slice(0, 200)
  if ('porteur' in body) out.porteur = saisiePorteur(body.porteur)
  if ('echeance' in body) {
    const d = typeof body.echeance === 'string' && body.echeance ? new Date(body.echeance) : null
    if (d === null || !Number.isNaN(d.getTime())) out.echeance = d // date illisible : ignorée
  }
  if ('priorite' in body) out.priorite = cleanPriorite(body.priorite)
  if ('statut' in body && (RISK_ACTION_STATUTS as readonly string[]).includes(String(body.statut))) out.statut = String(body.statut)
  return out
}

// PATCH /api/analyses/:id/risques/:riskId/plans/:planId
export const PATCH = withAccess({ org: 'none', rateLimit: { bucket: 'analyse-risques' } }, async (req, { user, params: { id, riskId, planId } }) => {
  const g = await guardDirectRisk(id, user.id, user.role, HORS_CONTENU)
  if (!g.ok) return NextResponse.json({ error: g.error }, { status: g.status })
  const organizationId = g.analyse.organizationId
  if (!organizationId) return NextResponse.json({ error: 'org_requise' }, { status: 400 })
  const avant = await planOfRisk(planId, riskId, g.analyse.id, organizationId)
  if (!avant) return NextResponse.json({ error: 'Plan introuvable' }, { status: 404 })

  const data = sanitizePlanPatch(await req.json().catch(() => ({})))
  if (Object.keys(data).length === 0) return NextResponse.json({ error: 'aucun_champ' }, { status: 400 })
  // Action commune à d'autres origines : la compléter ne donne pas le droit de la modifier.
  const role = await getEffectiveRoleForOrg(user.id, user.role, organizationId)
  const refus = await refusModifierDepuis(organizationId, planId, { type: 'RISQUE_ANALYSE', targetId: riskId }, { id: user.id, role })
  if (refus) return NextResponse.json({ error: refus.error }, { status: refus.status })
  if ('porteur' in data) Object.assign(data, await majPorteurId(organizationId, avant.porteur, data.porteur as string | null))
  const p = await prisma.planAction.update({
    where: { id: planId }, data,
    select: { id: true, titre: true, statut: true, priorite: true, echeance: true, porteur: true },
  })
  await auditLog('WORKSHOP_SAVED', {
    userId: user.id, userRole: user.role, organizationId: g.analyse.organizationId,
    targetId: g.analyse.id, targetType: 'analyse', ip: getClientIp(req),
    details: { scope: 'risque-plan-action', action: 'update', riskId, planId },
  })
  return NextResponse.json({ plan: { ...p, echeance: p.echeance ? p.echeance.toISOString() : null } })
})

// DELETE /api/analyses/:id/risques/:riskId/plans/:planId
export const DELETE = withAccess({ org: 'none', rateLimit: { bucket: 'analyse-risques' } }, async (req, { user, params: { id, riskId, planId } }) => {
  const g = await guardDirectRisk(id, user.id, user.role, HORS_CONTENU)
  if (!g.ok) return NextResponse.json({ error: g.error }, { status: g.status })
  const organizationId = g.analyse.organizationId
  if (!organizationId) return NextResponse.json({ error: 'org_requise' }, { status: 400 })
  if (!(await planOfRisk(planId, riskId, g.analyse.id, organizationId))) return NextResponse.json({ error: 'Plan introuvable' }, { status: 404 })

  const effet = await detacherOuSupprimer(planId, { type: 'RISQUE_ANALYSE', targetId: riskId })
  if (effet === 'action_partagee') return NextResponse.json({ error: effet }, { status: 409 })
  await auditLog('WORKSHOP_SAVED', {
    userId: user.id, userRole: user.role, organizationId: g.analyse.organizationId,
    targetId: g.analyse.id, targetType: 'analyse', ip: getClientIp(req),
    details: { scope: 'risque-plan-action', action: 'delete', effet, riskId, planId },
  })
  return NextResponse.json({ ok: true, effet })
})
