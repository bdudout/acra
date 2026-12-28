// ─── Ajustements d'un plan d'action — écritures ──────────────────────────────
// docs/specs/plan-action-unique.md, R2 et R4. Toute écriture se fait sous verrou de la ligne PlanAction : deux compléments
// simultanés ne créent pas deux fois le même lien, deux réponses simultanées n'en font qu'une (409 pour la seconde).
import type { Prisma } from '@prisma/client'
import { prisma } from './prisma'
import { auditLog } from './logger'
import { lockPlanAction } from './row-lock.server'
import type { PlanActionLien } from './plan-action'
import { decisionAjustement, lienApportePar, liensNatifs, propreAObjet, statutInitialAjustement } from './plan-action-ajustement'
import { RISK_ACTION_STATUTS } from './risk-action'
import { chargerPlan, verifierLien, vueAjustement, type Acteur, type PlanCharge } from './plan-action-fiche.server'

type Tx = Prisma.TransactionClient
/** Provenance de l'écriture, pour le journal d'audit. */
export interface Trace { ip?: string; source: string }

export interface DemandeAjustement {
  intitule: string; motif: string | null; echeanceSouhaitee: Date | null; lien: PlanActionLien | null
  /** Simple rattachement d'un objet, sans travail demandé : tracé, mais ne rouvre pas une action terminée. */
  rattachement?: boolean
}

/** Ajoute le lien s'il manque (sous verrou du plan : pas de doublon). `createdAt` : date commune avec l'ajustement qui l'apporte. */
async function ajouterLienSiAbsent(tx: Tx, planActionId: string, lien: PlanActionLien, createdAt = new Date()): Promise<boolean> {
  const { type, targetId } = lien, ref = lien.ref ?? null
  if (await tx.planActionLien.findFirst({ where: { planActionId, type, targetId, ref }, select: { id: true } })) return false
  await tx.planActionLien.create({ data: { planActionId, type, targetId, ref, label: lien.label ?? null, createdAt } })
  return true
}

/**
 * Complète un plan DÉJÀ contrôlé (`charge`, lecture complète) dans la transaction fournie. Une action terminée repasse
 * « En cours » dès que l'ajustement est retenu : tout de suite, ou à l'accord du responsable si l'organisation le demande.
 * null : plan supprimé entre-temps.
 */
export async function completerPlan(tx: Tx, charge: PlanCharge, d: DemandeAjustement, acteur: Acteur) {
  const id = charge.plan.id
  await lockPlanAction(tx, id)
  const plan = await tx.planAction.findUnique({ where: { id }, select: { statut: true, porteur: true, porteurId: true } })
  if (!plan) return null
  const maintenant = new Date()
  const demandeurEstResponsable = plan.porteurId === acteur.id
  const initial = statutInitialAjustement({ accord: charge.cfg.ajustementsAccordPorteurActive, porteur: plan.porteur, demandeurEstResponsable })
  const statut = d.rattachement && initial === 'RETENU' && plan.statut === 'FAIT' ? 'FAIT' : initial
  if (d.lien) await ajouterLienSiAbsent(tx, id, d.lien, maintenant)
  const ajustement = await tx.planActionAjustement.create({
    data: {
      planActionId: id, intitule: d.intitule, motif: d.motif, echeanceSouhaitee: d.echeanceSouhaitee, statut,
      lienType: d.lien?.type ?? null, lienTargetId: d.lien?.targetId ?? null, lienRef: d.lien?.ref ?? null, lienLabel: d.lien?.label ?? null,
      demandeurId: acteur.id, demandeurNom: charge.moi.name ?? charge.moi.email,
      vuLe: demandeurEstResponsable ? maintenant : null, createdAt: maintenant,
    },
  })
  const rouvert = plan.statut === 'FAIT' && statut === 'RETENU'
  if (rouvert) await tx.planAction.update({ where: { id }, data: { statut: 'EN_COURS' } })
  return { ajustement, rouvert }
}

export async function journaliserComplement(orgId: string, planId: string, r: { ajustement: { id: string; statut: string; lienType: string | null }; rouvert: boolean }, acteur: Acteur, trace: Trace) {
  await auditLog('PLAN_ACTION_UPDATED', {
    userId: acteur.id, userRole: acteur.role, organizationId: orgId, ip: trace.ip, targetType: 'plan_action', targetId: planId,
    details: { action: 'ajustement_create', source: trace.source, ajustementId: r.ajustement.id, statut: r.ajustement.statut, lien: r.ajustement.lienType, rouvert: r.rouvert },
  })
}

type Echec = { ok: false; status: number; error: string }
const introuvable: Echec = { ok: false, status: 404, error: 'Plan d\'action introuvable' }

/**
 * « Compléter » depuis un objet déjà contrôlé par la route (`demande.lien` de confiance) : le droit d'écrire sur l'objet
 * ne suffit pas, l'action complétée doit être lue EN ENTIER par l'acteur (404 sinon, sans divulgation).
 */
export async function planACompleter(orgId: string, planId: unknown, acteur: Acteur): Promise<PlanCharge | null> {
  if (typeof planId !== 'string' || !planId || planId.length > 64) return null
  const c = await chargerPlan(orgId, planId, acteur, true)
  return c?.complet ? c : null
}

export async function completer(orgId: string, planId: unknown, d: DemandeAjustement, acteur: Acteur, trace: Trace) {
  const charge = await planACompleter(orgId, planId, acteur)
  if (!charge) return introuvable
  const r = await prisma.$transaction(tx => completerPlan(tx, charge, d, acteur))
  if (!r) return introuvable
  await journaliserComplement(orgId, charge.plan.id, r, acteur, trace)
  const plan = await prisma.planAction.findUniqueOrThrow({ where: { id: charge.plan.id } })
  return { ok: true as const, plan, ajustement: r.ajustement }
}

/** Ajustement saisi depuis la fiche ou la liste : l'objet rattaché doit exister et être lisible (il pourra perdre sa ligne). */
export async function ajouterAjustement(orgId: string, planId: string, d: DemandeAjustement, acteur: Acteur, trace: Trace) {
  let lien = d.lien
  if (lien) {
    const v = await verifierLien(orgId, lien, acteur)
    if (!v.ok) return v
    lien = v.lien
  }
  const r = await completer(orgId, planId, { ...d, lien }, acteur, trace)
  if (!r.ok) return r
  const apres = await chargerPlan(orgId, planId, acteur)
  const a = apres?.plan.ajustements.find(x => x.id === r.ajustement.id)
  return a && apres ? { ok: true as const, ajustement: vueAjustement(a, apres.origines, acteur.role, apres.responsable) } : introuvable
}

/** Réponse du responsable, ou avancement d'un ajustement. */
export async function changerStatutAjustement(orgId: string, planId: string, ajId: string, corps: unknown, acteur: Acteur, trace: Trace) {
  const charge = await chargerPlan(orgId, planId, acteur)
  const avant = charge?.plan.ajustements.find(a => a.id === ajId)
  if (!charge || !avant) return introuvable
  const d = decisionAjustement(avant.statut, corps, charge.droits)
  if (!d.ok) return d
  const conflit: Echec = { ok: false, status: 409, error: 'conflit_concurrent' }
  const fait = await prisma.$transaction(async tx => {
    await lockPlanAction(tx, planId)
    // Le droit de répondre dépend du responsable : relu sous verrou.
    const plan = await tx.planAction.findUnique({ where: { id: planId }, select: { porteurId: true, statut: true } })
    if (!plan || plan.porteurId !== charge.plan.porteurId) return false
    const maintenant = new Date()
    const reponse = avant.statut === 'PROPOSE'
    const { count } = await tx.planActionAjustement.updateMany({
      where: { id: ajId, planActionId: planId, statut: avant.statut },
      data: {
        statut: d.statut, motifRefus: d.motifRefus,
        ...(reponse ? { decideLe: maintenant, decideParId: acteur.id } : {}),
        ...(charge.responsable && !avant.vuLe ? { vuLe: maintenant } : {}),
      },
    })
    if (count === 0) return false
    if (d.statut === 'RETENU' && plan.statut === 'FAIT') await tx.planAction.update({ where: { id: planId }, data: { statut: 'EN_COURS' } })
    if (d.statut === 'REFUSE') await retirerLienRefuse(tx, planId, avant)
    return true
  })
  if (!fait) return conflit
  await auditLog('PLAN_ACTION_UPDATED', {
    userId: acteur.id, userRole: acteur.role, organizationId: orgId, ip: trace.ip, targetType: 'plan_action', targetId: planId,
    details: { action: 'ajustement_statut', ajustementId: ajId, avant: avant.statut, apres: d.statut },
  })
  const a = await prisma.planActionAjustement.findUniqueOrThrow({ where: { id: ajId } })
  return { ok: true as const, ajustement: vueAjustement(a, charge.origines, acteur.role, charge.responsable) }
}

/** Ajustement refusé : le lien qu'il avait apporté est retiré (l'action ne traite pas l'objet, qui garde sa ligne), sauf si un autre ajustement s'y rattache. */
async function retirerLienRefuse(tx: Tx, planActionId: string, a: { id: string; lienType: string | null; lienTargetId: string | null; lienRef: string | null; createdAt: Date; statut: string }) {
  if (!a.lienType || !a.lienTargetId) return
  const cible = { lienType: a.lienType, lienTargetId: a.lienTargetId, lienRef: a.lienRef }
  const autres = await tx.planActionAjustement.findMany({
    where: { planActionId, id: { not: a.id }, statut: { not: 'REFUSE' }, ...cible }, select: { statut: true, createdAt: true }, orderBy: { createdAt: 'asc' },
  })
  if (autres.some(x => x.statut !== 'PROPOSE')) return
  const liens = await tx.planActionLien.findMany({ where: { planActionId, type: a.lienType, targetId: a.lienTargetId, ref: a.lienRef } })
  const ids = liens.filter(l => lienApportePar(l, a)).map(l => l.id)
  if (!ids.length) return
  // Une autre demande encore proposée porte sur le même objet : le lien dépend désormais d'elle (même date).
  if (autres.length) await tx.planActionLien.updateMany({ where: { id: { in: ids } }, data: { createdAt: autres[0].createdAt } })
  else await tx.planActionLien.deleteMany({ where: { id: { in: ids } } })
}

/** Avancement de l'action (statut seul) : le compte désigné comme responsable, ou la gouvernance qui la lit en entier. */
export async function changerAvancement(orgId: string, planId: string, corps: unknown, acteur: Acteur, trace: Trace) {
  const charge = await chargerPlan(orgId, planId, acteur, true)
  if (!charge) return introuvable
  if (!charge.droits.avancer) return { ok: false as const, status: 403, error: 'forbidden' }
  const demande = (corps as { statut?: unknown } | null)?.statut
  const statut = RISK_ACTION_STATUTS.find(s => s === demande)
  if (!statut) return { ok: false as const, status: 400, error: 'statut_invalide' }
  const avant = await prisma.$transaction(async tx => {
    await lockPlanAction(tx, planId)
    // Le droit dépend du responsable : relu sous verrou.
    const plan = await tx.planAction.findUnique({ where: { id: planId }, select: { porteurId: true, statut: true } })
    if (!plan || plan.porteurId !== charge.plan.porteurId) return null
    if (plan.statut !== statut) await tx.planAction.update({ where: { id: planId }, data: { statut } })
    return plan.statut
  })
  if (avant === null) return { ok: false as const, status: 409, error: 'conflit_concurrent' }
  if (avant !== statut) await auditLog('PLAN_ACTION_UPDATED', {
    userId: acteur.id, userRole: acteur.role, organizationId: orgId, ip: trace.ip, targetType: 'plan_action', targetId: planId,
    details: { action: 'avancement', avant, apres: statut },
  })
  return { ok: true as const, statut }
}

/** Le responsable a ouvert la fiche : ses ajustements ne sont plus nouveaux. Sans effet pour les autres. */
export async function marquerVus(orgId: string, planId: string, acteur: Acteur, trace: Trace): Promise<boolean> {
  const charge = await chargerPlan(orgId, planId, acteur)
  if (!charge) return false
  if (!charge.responsable) return true
  // Seuls les ajustements présents à la lecture : un ajustement arrivé entre-temps reste nouveau.
  const ids = charge.plan.ajustements.filter(a => !a.vuLe).map(a => a.id)
  if (!ids.length) return true
  const { count } = await prisma.planActionAjustement.updateMany({ where: { id: { in: ids }, planActionId: planId, vuLe: null }, data: { vuLe: new Date() } })
  if (count) await auditLog('PLAN_ACTION_UPDATED', {
    userId: acteur.id, userRole: acteur.role, organizationId: orgId, ip: trace.ip, targetType: 'plan_action', targetId: planId,
    details: { action: 'ajustements_vus', nombre: count },
  })
  return true
}

/**
 * Rattache un objet DÉJÀ contrôlé (verifierLien) à une action : toujours par un ajustement, soumis comme les autres à
 * l'accord du responsable. null : déjà rattaché, rien à tracer.
 */
export async function rattacher(tx: Tx, charge: PlanCharge, lien: PlanActionLien, acteur: Acteur) {
  await lockPlanAction(tx, charge.plan.id)
  const { type, targetId } = lien
  if (await tx.planActionLien.findFirst({ where: { planActionId: charge.plan.id, type, targetId, ref: lien.ref ?? null }, select: { id: true } })) return null
  return completerPlan(tx, charge, { intitule: lien.label || charge.plan.titre, motif: null, echeanceSouhaitee: null, lien, rattachement: true }, acteur)
}

/** Retrait refusé : l'action perdrait sa dernière origine native, dont dépend sa visibilité. */
export class ActionPartagee extends Error { readonly status = 409; readonly error = 'action_partagee' }

/**
 * Retire des liens (sous verrou du plan). La dernière origine native ne part JAMAIS seule
 * (ActionPartagee, qui annule la transaction ; l'action se supprime, elle ne se détache pas) : la visibilité de l'action en dépend, une action née dans un
 * périmètre fermé s'ouvrirait à toute l'organisation.
 */
export async function retirerLiens(tx: Tx, planActionId: string, aRetirer: (l: { id: string; type: string; targetId: string }) => boolean): Promise<void> {
  const [liens, ajustements] = await Promise.all([
    tx.planActionLien.findMany({ where: { planActionId } }), tx.planActionAjustement.findMany({ where: { planActionId } }),
  ])
  const restants = liens.filter(l => !aRetirer(l))
  if (restants.length === liens.length) return
  if (liensNatifs(liens, ajustements).length && !liensNatifs(restants, ajustements).length) throw new ActionPartagee()
  await tx.planActionLien.deleteMany({ where: { id: { in: liens.filter(aRetirer).map(l => l.id) } } })
}

/**
 * « Supprimer » une action depuis UN risque. Elle n'est supprimée que si elle est née sur ce risque et ne répond à aucune
 * autre demande. Née ailleurs aussi, seul le lien vers ce risque est retiré. Née ici seulement, mais complétée depuis :
 * refus `action_partagee`, rien n'est écrit.
 */
export async function detacherOuSupprimer(planActionId: string, lien: { type: string; targetId: string }): Promise<'detachee' | 'supprimee' | 'action_partagee'> {
  const surObjet = (l: { type: string; targetId: string }) => l.type === lien.type && l.targetId === lien.targetId
  return prisma.$transaction(async tx => {
    await lockPlanAction(tx, planActionId)
    const [liens, ajustements] = await Promise.all([
      tx.planActionLien.findMany({ where: { planActionId } }), tx.planActionAjustement.findMany({ where: { planActionId } }),
    ])
    if (propreAObjet(liens, ajustements, surObjet)) {
      await tx.planAction.deleteMany({ where: { id: planActionId } })
      return 'supprimee' as const
    }
    await retirerLiens(tx, planActionId, surObjet)
    return 'detachee' as const
  }).catch(e => { if (e instanceof ActionPartagee) return e.error; throw e })
}
