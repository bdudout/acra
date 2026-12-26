/**
 * Un plan d'action : fiche (GET), mise à jour (champs + ajout/retrait de liens) et suppression.
 * Lecture : mêmes droits que la liste, réduite pour un responsable à qui la source est fermée (404 sinon).
 * Écriture : réservée aux rôles de gouvernance, sur une action qu'ils lisent en entier. Rattacher un objet passe par un
 * ajustement, soumis à l'accord du responsable si l'organisation le demande.
 */
import { NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { Prisma } from '@prisma/client'
import { peutGererPlansAction } from '@/lib/permissions'
import { withAccess } from '@/lib/with-access.server'
import { cleanPriorite, RISK_ACTION_STATUTS } from '@/lib/risk-action'
import { sanitizeLien } from '@/lib/plan-action'
import { normaliserLienExterne } from '@/lib/plan-action-ajustement'
import { ActionPartagee, journaliserComplement, rattacher, retirerLiens } from '@/lib/plan-action-ajustements.server'
import { liensReserves } from '@/lib/plan-action-origines.server'
import { majPorteurId } from '@/lib/plan-action-porteur.server'
import { saisiePorteur } from '@/lib/porteur'
import { chargerPlan, liensLus, lireFichePlan, verifierLien, type Acteur } from '@/lib/plan-action-fiche.server'
import { lockPlanAction } from '@/lib/row-lock.server'
import { normaliserIdentifiants } from '@/lib/strategie'
import { donneesIdentifiants } from '@/lib/strategie.server'
import { entiteIdPourTexte } from '@/lib/entites.server'
import { auditLog, getClientIp } from '@/lib/logger'

export const dynamic = 'force-dynamic'
const access = { org: { param: 'orgId' }, allow: peutGererPlansAction, rateLimit: { bucket: 'plans-actions' } } as const

/** Plan que la personne lit EN ENTIER, comme la fiche et sans l'option de lecture de la 2ᵉ ligne (404 sinon, aucune divulgation). */
async function planModifiable(orgId: string, id: string, acteur: Acteur) {
  const c = await chargerPlan(orgId, id, acteur, true)
  return c?.complet ? c : null
}
const refus = (r: { status: number; error: string }) => NextResponse.json({ error: r.error }, { status: r.status })
/** Une origine existe, mais n'est pas ouverte à cette personne : elle ne peut ni la retirer, ni supprimer l'action. */
const NON_LISIBLE = 'origine_non_lisible'
const introuvable = () => NextResponse.json({ error: 'Plan d\'action introuvable' }, { status: 404 })

// GET /api/organizations/[orgId]/plans-actions/[id] — fiche : champs, origines lisibles, ajustements et droits de l'utilisateur.
export const GET = withAccess({ org: { param: 'orgId' } }, async (_req, { user, role, orgId, params: { id } }) => {
  const fiche = await lireFichePlan(orgId, id, { id: user.id, role })
  return fiche ? NextResponse.json(fiche) : introuvable()
})

// PATCH /api/organizations/[orgId]/plans-actions/[id] — met à jour un plan d'action unifié (champs et/ou liens de rattachement).
export const PATCH = withAccess(access, async (req, { user, role, orgId, params: { id } }) => {
  const acteur = { id: user.id, role }
  const charge = await planModifiable(orgId, id, acteur)
  if (!charge) return introuvable()
  const body = await req.json().catch(() => ({}))

  const { plan } = charge
  const data: Prisma.PlanActionUpdateInput = {}
  if (typeof body?.titre === 'string' && body.titre.trim()) data.titre = body.titre.trim().slice(0, 200)
  if (typeof body?.description === 'string') data.description = body.description.trim().slice(0, 4000) || null
  if (typeof body?.porteur === 'string') {
    Object.assign(data, await majPorteurId(orgId, plan.porteur, saisiePorteur(body.porteur)))
  }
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
  const demande = body?.addLien ? sanitizeLien(body.addLien) : null
  const ajout = demande ? await verifierLien(orgId, demande, acteur) : null
  if (ajout && !ajout.ok) return refus(ajout)
  const retrait = typeof body?.removeLienId === 'string' ? plan.liens.find(l => l.id === body.removeLienId) : undefined
  if (retrait && (await liensReserves(charge.lecture, [retrait], charge.origines)).length) return refus({ status: 403, error: NON_LISIBLE })

  // Sous verrou du plan : deux rattachements simultanés au même objet n'en créent qu'un. Retrait refusé : rien n'est écrit.
  const complement = await prisma.$transaction(async tx => {
    await lockPlanAction(tx, id)
    const r = ajout?.ok ? await rattacher(tx, charge, ajout.lien, acteur) : null
    if (retrait) await retirerLiens(tx, id, l => l.id === retrait.id)
    await tx.planAction.update({ where: { id }, data })
    return r
  }).catch(e => { if (e instanceof ActionPartagee) return e; throw e })
  if (complement instanceof ActionPartagee) return refus(complement)
  if (complement) await journaliserComplement(orgId, id, complement, acteur, { ip: getClientIp(req), source: 'rattachement' })
  await auditLog('PLAN_ACTION_UPDATED', { userId: user.id, userRole: role, organizationId: orgId, ip: getClientIp(req), targetType: 'plan_action', targetId: id, details: { action: 'update', champs: [...Object.keys(data), ...(ajout || retrait ? ['liens'] : [])] } })
  const apres = await planModifiable(orgId, id, acteur)
  if (!apres) return NextResponse.json({ plan: { id } }) // le retrait de l'origine lisible a fermé l'action
  const { liens: _l, ajustements: _a, porteurId: _p, ...champs } = apres.plan
  return NextResponse.json({
    plan: { ...champs, liens: liensLus(apres.plan, apres.origines) },
    ...(complement ? { ajustement: { id: complement.ajustement.id, statut: complement.ajustement.statut } } : {}),
  })
})

// DELETE /api/organizations/[orgId]/plans-actions/[id] — supprime un plan d'action unifié.
export const DELETE = withAccess(access, async (req, { user, role, orgId, params: { id } }) => {
  const charge = await planModifiable(orgId, id, { id: user.id, role })
  if (!charge) return introuvable()
  if ((await liensReserves(charge.lecture, charge.plan.liens, charge.origines)).length) return refus({ status: 409, error: NON_LISIBLE })
  await prisma.planAction.delete({ where: { id } })
  await auditLog('PLAN_ACTION_UPDATED', { userId: user.id, userRole: role, organizationId: orgId, ip: getClientIp(req), targetType: 'plan_action', targetId: id, details: { action: 'delete' } })
  return NextResponse.json({ ok: true })
})
