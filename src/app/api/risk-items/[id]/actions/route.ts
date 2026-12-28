import { NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { getAnalyseScope, roleSurRessource } from '@/lib/org-context.server'
import { getOrgConfig } from '@/lib/org-config.server'
import { withAccess } from '@/lib/with-access.server'
import { type SessionUser } from '@/lib/route-guard.server'
import { validateRiskActionInput, cleanRiskActionInput, effectiveStatut, summarizeActions, defaultEcheanceForPriorite } from '@/lib/risk-action'
import { toRiskActionShape } from '@/lib/plan-action'
import { createRiskLinkedPlanAction, findRiskLinkedPlanActions } from '@/lib/plan-action.server'
import { completer } from '@/lib/plan-action-ajustements.server'
import { propreAObjet } from '@/lib/plan-action-ajustement'
import { plansLisiblesSurObjet } from '@/lib/plan-action-fiche.server'
import { champsPorteur } from '@/lib/plan-action-porteur.server'
import { auditLog, getClientIp } from '@/lib/logger'

export const dynamic = 'force-dynamic'

// Charge le risque parent dans le périmètre de l'utilisateur. `write` = exclut LECTEUR.
// Périmètre visible complet (SUPER_ADMIN non focalisé inclus) → les handlers utilisent `org: 'none'`.
async function loadRisk(user: SessionUser, id: string, write: boolean) {
  const userId = user.id
  const scope = await getAnalyseScope(userId, user.role)
  const orgIds = scope.scope.isSuperAdmin ? null : scope.scope.visibleOrgIds
  const risk = await prisma.riskItem.findFirst({
    where: { id, ...(orgIds ? { organizationId: { in: orgIds } } : {}) },
    select: { id: true, organizationId: true, intitule: true },
  })
  if (!risk) return { error: NextResponse.json({ error: 'Introuvable' }, { status: 404 }) }
  // Rôle EFFECTIF dans l'organisation DE LA RESSOURCE, jamais celui de l'org active (CWE-863).
  const userRole = await roleSurRessource(userId, user.role, risk.organizationId)
  if (write && userRole === 'LECTEUR') return { error: NextResponse.json({ error: 'Rôle non autorisé' }, { status: 403 }) }
  const orgConfig = await getOrgConfig(risk.organizationId)
  if (!orgConfig.registreRisquesActive) return { error: NextResponse.json({ error: 'Module non activé' }, { status: 403 }) }
  return { error: null, userId, userRole, orgId: risk.organizationId, orgConfig, intitule: risk.intitule }
}

// GET /api/risk-items/[id]/actions — plan d'action du risque (+ statut effectif, synthèse).
export const GET = withAccess({ org: 'none' }, async (_req, { user, params: { id } }) => {
  const ctx = await loadRisk(user, id, false)
  if (ctx.error) return ctx.error

  const plans = await findRiskLinkedPlanActions(prisma, ctx.orgId, id)
  const surRisque = (l: { type: string; targetId: string }) => l.type === 'RISQUE' && l.targetId === id
  const lisibles = await plansLisiblesSurObjet(ctx.orgId, plans, surRisque, { id: ctx.userId, role: ctx.userRole })
  // `partagee` : l'action sert aussi ailleurs (la retirer d'ici ne la supprime pas). L'origine elle-même n'est pas donnée.
  const rows = lisibles.map(p => ({ ...toRiskActionShape(p), partagee: !propreAObjet(p.liens, p.ajustements, surRisque) }))
  const now = new Date()
  const actions = rows.map(a => ({ ...a, statutEffectif: effectiveStatut(a, now) }))
  return NextResponse.json({ actions, summary: summarizeActions(rows, now) })
})

// POST /api/risk-items/[id]/actions — ajouter une action (non-LECTEUR, module actif). `completer: <planActionId>` :
// complète l'action existante au lieu d'en créer une (l'intitulé et la description deviennent l'ajustement).
export const POST = withAccess({ org: 'none', rateLimit: { bucket: 'risk-actions' } }, async (req, { user, params: { id } }) => {
  const ctx = await loadRisk(user, id, true)
  if (ctx.error) return ctx.error

  const body = await req.json().catch(() => ({}))
  const erreur = validateRiskActionInput(body)
  if (erreur) return NextResponse.json({ error: erreur }, { status: 400 })
  const data = cleanRiskActionInput(body)
  if (body?.completer != null) {
    const r = await completer(ctx.orgId, body.completer, {
      intitule: data.intitule, motif: data.description, echeanceSouhaitee: data.echeance, lien: { type: 'RISQUE', targetId: id, label: ctx.intitule?.slice(0, 200) },
    }, { id: ctx.userId, role: ctx.userRole }, { ip: getClientIp(req), source: 'risque' })
    if (!r.ok) return NextResponse.json({ error: r.error }, { status: r.status })
    return NextResponse.json({ ...toRiskActionShape(r.plan), ajustementId: r.ajustement.id, ajustementStatut: r.ajustement.statut }, { status: 201 })
  }
  // Échéance par défaut (si non fournie) selon la priorité + délais configurés de l'org.
  const echeance = data.echeance ?? new Date(defaultEcheanceForPriorite(data.priorite, ctx.orgConfig.actionDelaisMois))
  const created = await createRiskLinkedPlanAction(prisma, {
    organizationId: ctx.orgId, riskItemId: id,
    titre: data.intitule, description: data.description, ...(await champsPorteur(ctx.orgId, data.responsable)),
    echeance, statut: data.statut, priorite: data.priorite, createdById: ctx.userId, riskLabel: ctx.intitule?.slice(0, 200),
  })
  await auditLog('ORGANIZATION_CONFIG_UPDATED', { userId: ctx.userId, userRole: ctx.userRole, ip: getClientIp(req), details: { scope: 'risk-action', action: 'create', riskItemId: id, id: created.id } })
  return NextResponse.json(toRiskActionShape(created), { status: 201 })
})
