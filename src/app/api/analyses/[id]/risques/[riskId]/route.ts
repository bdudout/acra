// ─── Saisie directe — mise à jour / suppression d'un risque ──────────────────
// PATCH  — met à jour un risque (recalcule le niveau si G ou V change).
// DELETE — supprime un risque.
// Mêmes gardes que la collection (accès, méthode à saisie directe, édition, gel)
// + le risque doit appartenir à l'analyse ciblée (sinon 404, sans divulgation).

import { decisionSuppression, peutValiderSuppression, validateurSuppression } from '@/lib/projet360-suppression'
import { violationsCotation } from '@/lib/cotation-risque'
import { NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { withAccess } from '@/lib/with-access.server'
import { auditLog, getClientIp } from '@/lib/logger'
import { guardDirectRisk, guardValidationSuppression } from '@/lib/analyse-direct-risk.server'
import { getEffectiveScaleConfig } from '@/lib/configuration-server'
import { patchQualiteSurEdition } from '@/lib/double-validation'
import { sanitizeDirectRisquePatch, recomputeDirectNiveaux, DIRECT_RISK_SELECT } from '@/lib/risque-direct'

export const dynamic = 'force-dynamic'

/** Charge un risque en s'assurant qu'il appartient bien à l'analyse ciblée. */
async function riskOfAnalyse(riskId: string, analyseId: string) {
  return prisma.risque.findFirst({
    where: { id: riskId, analyseId },
    select: {
      id: true, gravite: true, vraisemblance: true,
      graviteActuelle: true, vraisemblanceActuelle: true,
      graviteResiduelle: true, vraisemblanceResiduelle: true,
      domaine: true, suppressionDemandeeLe: true,
    },
  })
}

// PATCH /api/analyses/:id/risques/:riskId
export const PATCH = withAccess({ org: 'none', rateLimit: { bucket: 'analyse-risques' } }, async (req, { user, params: { id, riskId } }) => {
  const raw = await req.json().catch(() => ({})) as Record<string, unknown>
  // Le validateur d'une demande de suppression (projet 360) peut ne pas avoir le droit d'éditer : garde dédiée.
  const g = raw.refuserSuppression === true ? await guardValidationSuppression(id, user.id, user.role) : await guardDirectRisk(id, user.id, user.role)
  if (!g.ok) return NextResponse.json({ error: g.error }, { status: g.status })

  const existing = await riskOfAnalyse(riskId, g.analyse.id)
  if (!existing) return NextResponse.json({ error: 'Risque introuvable' }, { status: 404 })

  // Projet 360 : refus d'une demande de suppression, par le validateur (RM, ou RSSI si risque cyber).
  if (raw.refuserSuppression === true) {
    if (!existing.suppressionDemandeeLe || !peutValiderSuppression(g.role ?? user.role, existing.domaine, { petiteStructure: g.petiteStructure })) return NextResponse.json({ error: 'Validation non autorisée' }, { status: 403 })
    const risque = await prisma.risque.update({ where: { id: riskId }, data: { suppressionDemandeePar: null, suppressionDemandeeLe: null }, select: DIRECT_RISK_SELECT })
    await auditLog('WORKSHOP_SAVED', { userId: user.id, userRole: g.role ?? user.role, organizationId: g.analyse.organizationId, targetId: g.analyse.id, targetType: 'analyse', ip: getClientIp(req), details: { scope: 'risque-direct', action: 'suppression-refusee', riskId } })
    return NextResponse.json({ risque })
  }
  // Cotation bornée par l'échelle de l'organisation (4 ou 5 niveaux).
  const { nbNiveaux } = await getEffectiveScaleConfig(g.analyse.organizationId)
  const patch = sanitizeDirectRisquePatch(raw, nbNiveaux)
  if (patch.nom !== undefined && patch.nom.trim() === '') {
    return NextResponse.json({ error: 'intitule_requis' }, { status: 400 })
  }
  // Cohérence de la cotation (actuel ≤ brut, résiduel ≤ actuel), contrôlée seulement si la requête la modifie.
  const COTATION = ['gravite', 'vraisemblance', 'graviteActuelle', 'vraisemblanceActuelle', 'graviteResiduelle', 'vraisemblanceResiduelle'] as const
  if (COTATION.some(k => (patch as Record<string, unknown>)[k] !== undefined)) {
    const violations = violationsCotation({ ...existing, ...patch } as Parameters<typeof violationsCotation>[0])
    if (violations.length) return NextResponse.json({ error: 'cotation_incoherente', violations }, { status: 400 })
  }
  // Recalcule les niveaux (brut/actuel/résiduel) touchés, valeurs FUSIONNÉES (existant ⊕ patch).
  const data: Record<string, unknown> = { ...patch, ...recomputeDirectNiveaux(patch, existing) }
  // Donnée golden (G2d) : un champ non neutre réellement modifié fait redescendre un risque validé en BROUILLON.
  // Écriture conditionnée au statut qualité lu (une validation concurrente → 409).
  const avant = await prisma.risque.findFirst({ where: { id: riskId, analyseId: g.analyse.id } })
  if (!avant) return NextResponse.json({ error: 'Risque introuvable' }, { status: 404 })
  const qualite = patchQualiteSurEdition(avant.statutQualite, avant, data)
  const n = await prisma.risque.updateMany({ where: { id: riskId, analyseId: g.analyse.id, statutQualite: avant.statutQualite }, data: { ...data, ...qualite } })
  if (n.count === 0) return NextResponse.json({ error: 'conflit_concurrent' }, { status: 409 })
  const risque = await prisma.risque.findFirst({ where: { id: riskId, analyseId: g.analyse.id }, select: DIRECT_RISK_SELECT })
  await auditLog('WORKSHOP_SAVED', {
    userId: user.id, userRole: user.role, organizationId: g.analyse.organizationId,
    targetId: g.analyse.id, targetType: 'analyse', ip: getClientIp(req),
    details: { scope: 'risque-direct', action: 'update', riskId },
  })
  return NextResponse.json({ risque })
})

// DELETE /api/analyses/:id/risques/:riskId
export const DELETE = withAccess({ org: 'none', rateLimit: { bucket: 'analyse-risques' } }, async (req, { user, params: { id, riskId } }) => {
  const edition = await guardDirectRisk(id, user.id, user.role)
  // Sans droit d'édition, seul le validateur d'une demande en attente peut supprimer (validation).
  const g = edition.ok ? edition : await guardValidationSuppression(id, user.id, user.role)
  if (!g.ok) return NextResponse.json({ error: edition.ok ? g.error : (edition as { error: string }).error }, { status: edition.ok ? g.status : (edition as { status: number }).status })

  const existing = await riskOfAnalyse(riskId, g.analyse.id)
  if (!existing) return NextResponse.json({ error: 'Risque introuvable' }, { status: 404 })
  if (!edition.ok && !(existing.suppressionDemandeeLe && peutValiderSuppression(g.role ?? user.role, existing.domaine, { petiteStructure: g.petiteStructure }))) {
    return NextResponse.json({ error: (edition as { error: string }).error }, { status: (edition as { status: number }).status })
  }

  // Projet 360 (selon la configuration) : hors validateur, la suppression devient une demande à valider.
  const role = g.role ?? user.role
  if (decisionSuppression({ methode: g.analyse.methode, validationActive: !!g.projetSuppressionValidation, role, domaine: existing.domaine, petiteStructure: g.petiteStructure }) === 'DEMANDER') {
    const risque = await prisma.risque.update({ where: { id: riskId }, data: { suppressionDemandeePar: user.id, suppressionDemandeeLe: new Date() }, select: DIRECT_RISK_SELECT })
    await auditLog('WORKSHOP_SAVED', { userId: user.id, userRole: role, organizationId: g.analyse.organizationId, targetId: g.analyse.id, targetType: 'analyse', ip: getClientIp(req), details: { scope: 'risque-direct', action: 'suppression-demandee', riskId } })
    return NextResponse.json({ pending: true, validateur: validateurSuppression(existing.domaine), risque }, { status: 202 })
  }

  await prisma.risque.delete({ where: { id: riskId } })
  await auditLog('WORKSHOP_SAVED', {
    userId: user.id, userRole: role, organizationId: g.analyse.organizationId,
    targetId: g.analyse.id, targetType: 'analyse', ip: getClientIp(req),
    details: { scope: 'risque-direct', action: existing.suppressionDemandeeLe ? 'suppression-validee' : 'delete', riskId },
  })
  return NextResponse.json({ ok: true })
})
