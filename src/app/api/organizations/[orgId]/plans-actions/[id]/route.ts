/**
 * Un plan d'action : fiche (GET), mise à jour (champs + ajout/retrait de liens) et suppression.
 * Lecture : mêmes droits que la liste, réduite pour un responsable à qui la source est fermée (404 sinon).
 * Écriture : réservée aux rôles de gouvernance.
 */
import { NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { Prisma } from '@prisma/client'
import { peutGererPlansAction } from '@/lib/permissions'
import { withAccess } from '@/lib/with-access.server'
import { cleanPriorite, RISK_ACTION_STATUTS } from '@/lib/risk-action'
import { sanitizeLien } from '@/lib/plan-action'
import { normaliserLienExterne } from '@/lib/plan-action-ajustement'
import { ajouterLienSiAbsent } from '@/lib/plan-action-ajustements.server'
import { lireFichePlan } from '@/lib/plan-action-fiche.server'
import { lockPlanAction } from '@/lib/row-lock.server'
import { normaliserIdentifiants } from '@/lib/strategie'
import { donneesIdentifiants } from '@/lib/strategie.server'
import { entiteIdPourTexte } from '@/lib/entites.server'
import { auditLog, getClientIp } from '@/lib/logger'

export const dynamic = 'force-dynamic'
const access = { org: { param: 'orgId' }, allow: peutGererPlansAction, rateLimit: { bucket: 'plans-actions' } } as const

/** Plan d'action de l'organisation (404 sinon, aucune divulgation). */
const planExiste = (orgId: string, id: string) => prisma.planAction.findFirst({ where: { id, organizationId: orgId }, select: { id: true } })
const introuvable = () => NextResponse.json({ error: 'Plan d\'action introuvable' }, { status: 404 })

// GET /api/organizations/[orgId]/plans-actions/[id] — fiche : champs, origines lisibles, ajustements et droits de l'utilisateur.
export const GET = withAccess({ org: { param: 'orgId' } }, async (_req, { user, role, orgId, params: { id } }) => {
  const fiche = await lireFichePlan(orgId, id, { id: user.id, role })
  return fiche ? NextResponse.json(fiche) : introuvable()
})

// PATCH /api/organizations/[orgId]/plans-actions/[id] — met à jour un plan d'action unifié (champs et/ou liens de rattachement).
export const PATCH = withAccess(access, async (req, { user, role, orgId, params: { id } }) => {
  if (!(await planExiste(orgId, id))) return introuvable()
  const body = await req.json().catch(() => ({}))

  const data: Prisma.PlanActionUpdateInput = {}
  if (typeof body?.titre === 'string' && body.titre.trim()) data.titre = body.titre.trim().slice(0, 200)
  if (typeof body?.description === 'string') data.description = body.description.trim().slice(0, 4000) || null
  if (typeof body?.porteur === 'string') data.porteur = body.porteur.trim().slice(0, 120) || null
  if (typeof body?.entite === 'string') {
    const entite = body.entite.trim().slice(0, 120) || null
    data.entite = entite
    // Lien au référentiel recalculé (texte identique) ou retiré (lot E5).
    const entiteId = await entiteIdPourTexte(orgId, entite)
    data.entiteRef = entiteId ? { connect: { id: entiteId } } : { disconnect: true }
  }
  if (typeof body?.echeance === 'string') { const d = new Date(body.echeance); data.echeance = body.echeance && !isNaN(d.getTime()) ? d : null }
  if (body?.priorite != null) data.priorite = cleanPriorite(body.priorite)
  if (typeof body?.statut === 'string' && (RISK_ACTION_STATUTS as readonly string[]).includes(body.statut)) data.statut = body.statut

  // Références vers les outils de suivi (R5) : même validation que les stratégies ; lien https seulement.
  const ids = normaliserIdentifiants(body)
  if (!ids.ok) return NextResponse.json({ error: ids.error }, { status: 400 })
  Object.assign(data, donneesIdentifiants(ids.value))
  if (body?.lienExterne !== undefined) {
    const l = normaliserLienExterne(body.lienExterne)
    if (!l.ok) return NextResponse.json({ error: l.error }, { status: 400 })
    data.lienExterne = l.value
  }

  // Ajout / retrait d'un lien source (multi-sources).
  const ajout = body?.addLien ? sanitizeLien(body.addLien) : null
  if (typeof body?.removeLienId === 'string' && body.removeLienId) {
    data.liens = { deleteMany: [{ id: body.removeLienId }] }
  }

  const modifier = (db: Prisma.TransactionClient | typeof prisma) => db.planAction.update({ where: { id }, data, include: { liens: true } })
  // Ajout de lien sous verrou du plan : deux rattachements simultanés au même objet n'en créent qu'un.
  const updated = ajout
    ? await prisma.$transaction(async tx => { await lockPlanAction(tx, id); await ajouterLienSiAbsent(tx, id, ajout); return modifier(tx) })
    : await modifier(prisma)
  await auditLog('PLAN_ACTION_UPDATED', { userId: user.id, userRole: role, organizationId: orgId, ip: getClientIp(req), targetType: 'plan_action', targetId: id, details: { action: 'update', champs: [...Object.keys(data), ...(ajout ? ['liens'] : [])] } })
  return NextResponse.json({ plan: updated })
})

// DELETE /api/organizations/[orgId]/plans-actions/[id] — supprime un plan d'action unifié.
export const DELETE = withAccess(access, async (req, { user, role, orgId, params: { id } }) => {
  if (!(await planExiste(orgId, id))) return introuvable()
  await prisma.planAction.delete({ where: { id } })
  await auditLog('PLAN_ACTION_UPDATED', { userId: user.id, userRole: role, organizationId: orgId, ip: getClientIp(req), targetType: 'plan_action', targetId: id, details: { action: 'delete' } })
  return NextResponse.json({ ok: true })
})
