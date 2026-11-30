// ─── Double validation : création, décision et exécution des demandes (cf. lib/double-validation) ───────────────────
// L'action demandée n'est exécutée qu'à l'APPROBATION, dans la même transaction que la décision, après un nouveau contrôle
// des conditions (la cible a pu changer ou disparaître entre-temps). Chaque étape est journalisée.
import type { Prisma } from '@prisma/client'
import { prisma } from '@/lib/prisma'
import { getOrgConfig } from '@/lib/org-config.server'
import { roleSurRessource } from '@/lib/org-context.server'
import { auditLog } from '@/lib/logger'
import { canAcceptResidualRisks, peutGererRegistreTic, peutGouvernerAppetit, type UserRole } from '@/lib/permissions'
import { motifBlocageAcceptation, resumeRisquesResiduels } from '@/lib/acceptation-residuels'
import { NIVEAUX_CRITICITE } from '@/lib/registre-tic'
import { cibleRegistreModifiee, controlerDecision, instantaneRegistre, MAX_MOTIF, type DecisionDemande, type InstantaneRegistre, type TypeDemande } from '@/lib/double-validation'

type Demande = { id: string; organizationId: string; type: string; cibleId: string; libelle: string; payload: Prisma.JsonValue; statut: string; demandeurId: string }

/**
 * Crée la demande, ou renvoie celle déjà EN_ATTENTE pour la même action sur la même cible (aucun doublon).
 * `existante` = true dans ce dernier cas.
 */
export async function creerDemande(input: { organizationId: string; type: TypeDemande; cibleId: string; libelle: string; payload?: Record<string, unknown>; demandeurId: string; demandeurRole: string; ip?: string }) {
  const enAttente = { type: input.type, cibleId: input.cibleId, statut: 'EN_ATTENTE' }
  const existante = await prisma.demandeValidation.findFirst({ where: enAttente })
  if (existante) return { demande: existante, existante: true }
  let demande
  try {
    demande = await prisma.demandeValidation.create({ data: {
      organizationId: input.organizationId, type: input.type, cibleId: input.cibleId, libelle: input.libelle.slice(0, 300),
      payload: (input.payload ?? {}) as Prisma.InputJsonValue, demandeurId: input.demandeurId,
    } })
  } catch (e) {
    // Course : une demande concurrente vient d'être créée (index unique partiel (type, cibleId) WHERE EN_ATTENTE).
    if ((e as { code?: string })?.code !== 'P2002') throw e
    const gagnante = await prisma.demandeValidation.findFirst({ where: enAttente })
    if (!gagnante) throw e
    return { demande: gagnante, existante: true }
  }
  await auditLog('DOUBLE_VALIDATION_DEMANDEE', { userId: input.demandeurId, userRole: input.demandeurRole, organizationId: input.organizationId, ip: input.ip, targetId: input.cibleId, details: { demandeId: demande.id, type: input.type, libelle: demande.libelle } })
  return { demande, existante: false }
}

type CtxTrancher = { cfg: Pick<Awaited<ReturnType<typeof getOrgConfig>>, 'acceptationRisquesActive' | 'interdireAutoApprobation'>; auteurAnalyse: string | null | undefined }
type CibleDemande = Pick<Demande, 'type' | 'organizationId' | 'cibleId'>

/** Règle de décision, une fois la configuration de l'organisation et l'auteur de l'analyse connus. */
function decide(demande: CibleDemande, role: UserRole, userId: string, ctx: () => CtxTrancher): boolean {
  if (demande.type === 'SUPPRESSION_CONTRAT_TIC' || demande.type === 'ABAISSEMENT_CRITICITE_TIC') return peutGererRegistreTic(role)
  if (demande.type === 'ACCEPTATION_RISQUE_REGISTRE') return peutGouvernerAppetit(role)
  if (demande.type === 'ACCEPTATION_RISQUES_ANALYSE') {
    const { cfg, auteurAnalyse } = ctx()
    if (!canAcceptResidualRisks({ id: userId, role }, cfg.acceptationRisquesActive)) return false
    if (cfg.interdireAutoApprobation && auteurAnalyse === userId) return false // l'auteur de l'analyse n'accepte pas ses propres risques
    return true
  }
  return false
}

/** Droit de trancher une demande, évalué sur le rôle effectif DANS l'organisation de la demande. */
export async function peutTrancher(demande: CibleDemande, role: UserRole, userId: string): Promise<boolean> {
  if (demande.type !== 'ACCEPTATION_RISQUES_ANALYSE') return decide(demande, role, userId, () => { throw new Error('inutile') })
  const cfg = await getOrgConfig(demande.organizationId)
  const auteurAnalyse = cfg.interdireAutoApprobation ? (await prisma.analyse.findUnique({ where: { id: demande.cibleId }, select: { userId: true } }))?.userId : null
  return decide(demande, role, userId, () => ({ cfg, auteurAnalyse }))
}

/**
 * `peutTrancher` pour une liste (écran des validations) : configuration chargée une fois par organisation et auteurs
 * des analyses en une seule requête, au lieu de deux requêtes par ligne.
 */
export async function peutTrancherLot(demandes: CibleDemande[], roleDans: (orgId: string) => Promise<UserRole>, userId: string): Promise<boolean[]> {
  const analyses = demandes.filter(d => d.type === 'ACCEPTATION_RISQUES_ANALYSE')
  const orgs = [...new Set(analyses.map(d => d.organizationId))]
  const cfgs = new Map(await Promise.all(orgs.map(async o => [o, await getOrgConfig(o)] as const)))
  const ids = [...new Set(analyses.map(d => d.cibleId))]
  const auteurs = new Map(ids.length ? (await prisma.analyse.findMany({ where: { id: { in: ids } }, select: { id: true, userId: true } })).map(a => [a.id, a.userId]) : [])
  return Promise.all(demandes.map(async d => decide(d, await roleDans(d.organizationId), userId, () => ({ cfg: cfgs.get(d.organizationId)!, auteurAnalyse: auteurs.get(d.cibleId) }))))
}

type Acteur = { userId: string; userRole: string; ip?: string }
/**
 * Annule les demandes d'acceptation EN_ATTENTE d'un risque du registre dont l'instantané (cotation résiduelle,
 * catégorie) ne correspond plus à `etat` : le valideur ne doit jamais approuver une cotation qu'il n'a pas vue.
 * Renvoie le nombre de demandes annulées (motif `cible_modifiee`, journalisé).
 */
export async function annulerDemandesRegistreObsoletes(cibleId: string, etat: InstantaneRegistre, acteur?: Acteur): Promise<number> {
  const enAttente = await prisma.demandeValidation.findMany({ where: { type: 'ACCEPTATION_RISQUE_REGISTRE', cibleId, statut: 'EN_ATTENTE' } })
  const obsoletes = enAttente.filter(d => cibleRegistreModifiee(d.payload, etat))
  if (!obsoletes.length) return 0
  const r = await prisma.demandeValidation.updateMany({ where: { id: { in: obsoletes.map(d => d.id) }, statut: 'EN_ATTENTE' }, data: { statut: 'ANNULEE', motifDecision: 'cible_modifiee', decideLe: new Date() } })
  for (const d of obsoletes) {
    await auditLog('DOUBLE_VALIDATION_DECIDEE', { userId: acteur?.userId ?? d.demandeurId, userRole: acteur?.userRole ?? 'SYSTEM', organizationId: d.organizationId, ip: acteur?.ip, targetId: d.cibleId, details: { demandeId: d.id, type: 'ACCEPTATION_RISQUE_REGISTRE', libelle: d.libelle, statut: 'ANNULEE', demandeurId: d.demandeurId, motif: 'cible_modifiee' } })
  }
  return r.count
}

/**
 * Demande d'acceptation d'un risque du registre hors appétit : le payload porte l'instantané de la cotation demandée
 * (vérifié à l'exécution). Une demande EN_ATTENTE sur la même cotation est réutilisée ; sur une autre cotation, elle
 * est annulée et remplacée (sinon l'approbation porterait sur un état que le demandeur n'a pas soumis).
 */
export async function demanderAcceptationRegistre(input: { organizationId: string; cibleId: string; libelle: string; etat: InstantaneRegistre; demandeurId: string; demandeurRole: string; ip?: string }) {
  const etat = instantaneRegistre(input.etat)
  const existante = await prisma.demandeValidation.findFirst({ where: { type: 'ACCEPTATION_RISQUE_REGISTRE', cibleId: input.cibleId, statut: 'EN_ATTENTE' } })
  if (existante && !cibleRegistreModifiee(existante.payload, etat)) return { demande: existante, existante: true }
  if (existante) await annulerDemandesRegistreObsoletes(input.cibleId, etat, { userId: input.demandeurId, userRole: input.demandeurRole, ip: input.ip })
  return creerDemande({ organizationId: input.organizationId, type: 'ACCEPTATION_RISQUE_REGISTRE', cibleId: input.cibleId, libelle: input.libelle, payload: etat, demandeurId: input.demandeurId, demandeurRole: input.demandeurRole, ip: input.ip })
}

type Execution = { ok: true } | { ok: false; error: string }
/** Exécute l'action approuvée (dans la transaction de la décision) après avoir revérifié ses conditions. */
async function executer(tx: Prisma.TransactionClient, d: Demande): Promise<Execution> {
  const payload = (d.payload ?? {}) as Record<string, unknown>
  if (d.type === 'SUPPRESSION_CONTRAT_TIC') {
    const a = await tx.arrangementTic.findFirst({ where: { id: d.cibleId, organizationId: d.organizationId }, select: { id: true } })
    if (!a) return { ok: false, error: 'cible_introuvable' }
    await tx.arrangementTic.delete({ where: { id: a.id } })
    return { ok: true }
  }
  if (d.type === 'ABAISSEMENT_CRITICITE_TIC') {
    const a = await tx.arrangementTic.findFirst({ where: { id: d.cibleId, organizationId: d.organizationId }, select: { id: true } })
    if (!a) return { ok: false, error: 'cible_introuvable' }
    const criticite = payload.criticite
    if (typeof criticite !== 'string' || !(NIVEAUX_CRITICITE as readonly string[]).includes(criticite)) return { ok: false, error: 'execution_impossible' }
    await tx.arrangementTic.update({ where: { id: a.id }, data: { criticite } })
    return { ok: true }
  }
  if (d.type === 'ACCEPTATION_RISQUE_REGISTRE') {
    const r = await tx.riskItem.findFirst({ where: { id: d.cibleId, organizationId: d.organizationId }, select: { id: true, graviteResiduelle: true, vraisemblanceResiduelle: true, taxonomieCode: true } })
    if (!r) return { ok: false, error: 'cible_introuvable' }
    // La cotation approuvée doit être celle qui a été demandée (instantané du payload) : sinon refus (cible_modifiee).
    if (cibleRegistreModifiee(payload, r)) return { ok: false, error: 'cible_modifiee' }
    // Écriture conditionnée à la cotation lue (compare-and-set) : une re-cotation concurrente (republication,
    // PATCH) commitée entre la lecture et l'écriture fait échouer l'approbation au lieu d'accepter une cotation non vue.
    const maj = await tx.riskItem.updateMany({
      where: { id: r.id, organizationId: d.organizationId, graviteResiduelle: r.graviteResiduelle, vraisemblanceResiduelle: r.vraisemblanceResiduelle, taxonomieCode: r.taxonomieCode },
      data: { statut: 'ACCEPTE' },
    })
    if (maj.count === 0) return { ok: false, error: 'cible_modifiee' }
    return { ok: true }
  }
  if (d.type === 'ACCEPTATION_RISQUES_ANALYSE') {
    const a = await tx.analyse.findFirst({ where: { id: d.cibleId, organizationId: d.organizationId }, select: { id: true, statut: true } })
    if (!a) return { ok: false, error: 'cible_introuvable' }
    const risques = await tx.risque.findMany({ where: { analyseId: a.id }, select: { niveauResiduel: true } })
    const motif = motifBlocageAcceptation(a.statut, resumeRisquesResiduels(risques))
    if (motif) return { ok: false, error: motif }
    const commentaire = typeof payload.commentaire === 'string' && payload.commentaire.trim() ? payload.commentaire.trim() : null
    await tx.analyse.update({ where: { id: a.id }, data: { risquesResiduelsStatut: 'ACCEPTES', risquesResiduelsPar: d.demandeurId, risquesResiduelsLe: new Date(), risquesResiduelsCommentaire: commentaire } })
    return { ok: true }
  }
  return { ok: false, error: 'type_inconnu' }
}

/**
 * Tranche une demande : APPROUVER (exécute l'action), REJETER (motif obligatoire), ANNULER (demandeur seulement).
 * Concurrence : la demande n'est close qu'une fois (mise à jour conditionnée au statut EN_ATTENTE).
 */
export async function trancherDemande(input: { demandeId: string; userId: string; instanceRole: UserRole; decision: DecisionDemande; motif?: string | null; ip?: string }):
  Promise<{ ok: true; statut: string } | { ok: false; status: number; error: string }> {
  const d = await prisma.demandeValidation.findUnique({ where: { id: input.demandeId } })
  if (!d) return { ok: false, status: 404, error: 'not_found' }
  const role = await roleSurRessource(input.userId, input.instanceRole, d.organizationId)
  const motif = input.motif?.trim().slice(0, MAX_MOTIF) || null
  const autorise = input.decision === 'ANNULER' ? true : await peutTrancher(d, role, input.userId)
  const err = controlerDecision({ statut: d.statut, demandeurId: d.demandeurId, valideurId: input.userId, decision: input.decision, autorise, motif })
  if (err) return { ok: false, status: err === 'demande_close' ? 409 : err === 'motif_requis' ? 400 : 403, error: err }
  const statut = input.decision === 'APPROUVER' ? 'APPROUVEE' : input.decision === 'REJETER' ? 'REJETEE' : 'ANNULEE'
  const res = await prisma.$transaction(async tx => {
    const close = await tx.demandeValidation.updateMany({ where: { id: d.id, statut: 'EN_ATTENTE' }, data: { statut, valideurId: input.userId, motifDecision: motif, decideLe: new Date() } })
    if (close.count === 0) return { ok: false as const, status: 409, error: 'demande_close' }
    if (input.decision === 'APPROUVER') {
      const ex = await executer(tx, d)
      if (!ex.ok) throw Object.assign(new Error(ex.error), { code: ex.error })
    }
    return { ok: true as const, statut }
  }).catch((e: { code?: string }) => ({ ok: false as const, status: 409, error: e.code ?? 'execution_impossible' }))
  // Cotation modifiée depuis la demande : la demande ne pourra jamais être exécutée telle quelle → annulée (le demandeur
  // la renouvelle sur la cotation actuelle), au lieu de rester en attente indéfiniment.
  if (!res.ok && res.error === 'cible_modifiee') {
    const r = await prisma.riskItem.findUnique({ where: { id: d.cibleId }, select: { graviteResiduelle: true, vraisemblanceResiduelle: true, taxonomieCode: true } })
    if (r) await annulerDemandesRegistreObsoletes(d.cibleId, r, { userId: input.userId, userRole: role, ip: input.ip })
  }
  if (res.ok) await auditLog('DOUBLE_VALIDATION_DECIDEE', { userId: input.userId, userRole: role, organizationId: d.organizationId, ip: input.ip, targetId: d.cibleId, details: { demandeId: d.id, type: d.type, libelle: d.libelle, statut, demandeurId: d.demandeurId, motif: motif ?? undefined } })
  return res
}
