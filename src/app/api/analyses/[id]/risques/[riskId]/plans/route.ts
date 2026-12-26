// ─── Plans d'action rattachés à un risque d'analyse (saisie directe) ─────────
// GET  — liste les plans d'action (objet PlanAction unifié) rattachés au risque.
// POST — crée un plan d'action rattaché au risque (lien RISQUE_ANALYSE → réduction
//        actuel → résiduel). Réutilise l'objet PlanAction (visible dans /plans-actions).
// Mêmes gardes que la collection risques (accès, méthode à saisie directe, édition,
// gel) + le risque doit appartenir à l'analyse ciblée (sinon 404, sans divulgation).

import { NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { withAccess } from '@/lib/with-access.server'
import { auditLog, getClientIp } from '@/lib/logger'
import { guardDirectRisk, HORS_CONTENU } from '@/lib/analyse-direct-risk.server'
import { validatePlanActionInput, cleanPlanActionInput } from '@/lib/plan-action'
import { createAnalyseRiskPlanAction, findAnalyseRiskPlanActions } from '@/lib/plan-action.server'
import { completer } from '@/lib/plan-action-ajustements.server'
import { plansLisiblesSurObjet } from '@/lib/plan-action-fiche.server'
import { champsPorteur } from '@/lib/plan-action-porteur.server'
import { getEffectiveRoleForOrg } from '@/lib/org-context.server'

export const dynamic = 'force-dynamic'

/** Charge le risque (intitulé) en s'assurant qu'il appartient à l'analyse ciblée. */
async function riskOfAnalyse(riskId: string, analyseId: string) {
  return prisma.risque.findFirst({ where: { id: riskId, analyseId }, select: { id: true, nom: true } })
}

/** Projette un PlanAction vers la forme compacte consommée par le panneau du risque. */
function toPlanRow(p: { id: string; titre: string; statut: string; priorite: string; echeance: Date | null; porteur: string | null }) {
  return { id: p.id, titre: p.titre, statut: p.statut, priorite: p.priorite, echeance: p.echeance ? p.echeance.toISOString() : null, porteur: p.porteur }
}

// GET /api/analyses/:id/risques/:riskId/plans
export const GET = withAccess({ org: 'none' }, async (_req, { user, params: { id, riskId } }) => {
  const g = await guardDirectRisk(id, user.id, user.role, HORS_CONTENU)
  if (!g.ok) return NextResponse.json({ error: g.error }, { status: g.status })
  const organizationId = g.analyse.organizationId
  if (!organizationId) return NextResponse.json({ error: 'org_requise' }, { status: 400 })
  if (!(await riskOfAnalyse(riskId, g.analyse.id))) return NextResponse.json({ error: 'Risque introuvable' }, { status: 404 })

  const tous = await findAnalyseRiskPlanActions(prisma, organizationId, riskId)
  // Personne extérieure à l'organisation (analyse partagée) : lue comme un LECTEUR sans accès propre.
  const role = (await getEffectiveRoleForOrg(user.id, user.role, organizationId)) ?? 'LECTEUR'
  const plans = await plansLisiblesSurObjet(organizationId, tous, l => l.type === 'RISQUE_ANALYSE' && l.targetId === riskId, { id: user.id, role })
  return NextResponse.json({ plans: plans.map(toPlanRow) })
})

// POST /api/analyses/:id/risques/:riskId/plans — rattache un plan d'action au risque. `completer: <planActionId>` :
// complète l'action existante au lieu d'en créer une (le titre et la description deviennent l'ajustement).
export const POST = withAccess({ org: 'none', rateLimit: { bucket: 'analyse-risques' } }, async (req, { user, params: { id, riskId } }) => {
  const g = await guardDirectRisk(id, user.id, user.role, HORS_CONTENU)
  if (!g.ok) return NextResponse.json({ error: g.error }, { status: g.status })
  const organizationId = g.analyse.organizationId
  if (!organizationId) return NextResponse.json({ error: 'org_requise' }, { status: 400 })
  const risque = await riskOfAnalyse(riskId, g.analyse.id)
  if (!risque) return NextResponse.json({ error: 'Risque introuvable' }, { status: 404 })

  const body = await req.json().catch(() => ({}))
  const err = validatePlanActionInput(body)
  if (err) return NextResponse.json({ error: err }, { status: 400 })
  const clean = cleanPlanActionInput(body)

  if (body?.completer != null) {
    const echeance = clean.echeance ? new Date(clean.echeance) : null
    // Analyse partagée avec une personne extérieure à l'organisation : elle n'en lit pas les actions, elle n'en complète pas.
    const role = await getEffectiveRoleForOrg(user.id, user.role, organizationId)
    if (!role) return NextResponse.json({ error: 'Plan d\'action introuvable' }, { status: 404 })
    const r = await completer(organizationId, body.completer, {
      intitule: clean.titre, motif: clean.description, echeanceSouhaitee: echeance && !Number.isNaN(echeance.getTime()) ? echeance : null,
      lien: { type: 'RISQUE_ANALYSE', targetId: riskId, ref: g.analyse.id, label: risque.nom.slice(0, 200) },
    }, { id: user.id, role }, { ip: getClientIp(req), source: 'risque-analyse' })
    if (!r.ok) return NextResponse.json({ error: r.error }, { status: r.status })
    return NextResponse.json({ plan: toPlanRow(r.plan), ajustementId: r.ajustement.id, ajustementStatut: r.ajustement.statut }, { status: 201 })
  }

  const plan = await createAnalyseRiskPlanAction(prisma, {
    organizationId,
    risqueId: riskId,
    analyseId: g.analyse.id,
    titre: clean.titre,
    description: clean.description,
    ...(await champsPorteur(organizationId, clean.porteur)),
    entite: clean.entite,
    echeance: clean.echeance ? new Date(clean.echeance) : null,
    statut: clean.statut,
    priorite: clean.priorite,
    createdById: user.id,
    riskLabel: risque.nom,
  })
  await auditLog('WORKSHOP_SAVED', {
    userId: user.id, userRole: user.role, organizationId: g.analyse.organizationId,
    targetId: g.analyse.id, targetType: 'analyse', ip: getClientIp(req),
    details: { scope: 'risque-plan-action', action: 'create', riskId, planId: plan.id },
  })
  return NextResponse.json({ plan: toPlanRow(plan) }, { status: 201 })
})
