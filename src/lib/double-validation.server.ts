// ─── Double validation : création, décision et exécution des demandes (cf. lib/double-validation) ───────────────────
// L'action demandée n'est exécutée qu'à l'APPROBATION, dans la même transaction que la décision, après un nouveau contrôle
// des conditions (la cible a pu changer ou disparaître entre-temps). Chaque étape est journalisée.
// Lot G2b (donnée golden) : VALIDATION_4_YEUX (étape 1 puis, si l'objet est dans le périmètre du quatre yeux, étape 2
// ouverte dans la même transaction) et REVUE_DONNEE (signalement : drapeau « contestée » posé à la création, levé à la
// décision). L'objet est toujours cherché par id ET organisation de la demande ; droit = écriture sur le type d'objet.
// Lot G2c-2 (D11-D13) : cible ANALYSE = validation au global de tous les risques de l'analyse ; risques d'analyse et du
// registre tranchés par le RM ou le RSSI seulement (peutValiderQualiteRisques), le propriétaire de l'analyse exclu.
// Gel d'analyse (D13) : AUCUNE garde de gel sur ces chemins — la validation qualité et le signalement n'écrivent que des
// champs neutres (statutQualite, qualiteValideurIds, qualiteValideLe, contestee), permis sur une analyse gelée.
import type { Prisma } from '@prisma/client'
import { prisma } from '@/lib/prisma'
import { getOrgConfig } from '@/lib/org-config.server'
import { roleSurRessource } from '@/lib/org-context.server'
import { auditLog } from '@/lib/logger'
import { canAcceptResidualRisks, isAdminRole, peutGererRegistreTic, peutGouvernerAppetit, peutValiderQualiteRisques, type UserRole } from '@/lib/permissions'
import { peutQualifierIncident } from '@/lib/incident'
import { getEffectiveScaleConfig } from '@/lib/configuration-server'
import { exigeQuatreYeux, type ObjetQualite } from '@/lib/qualite-donnee'
import { quatreYeuxCouvre, actionQuatreYeuxDeCible } from '@/lib/quatre-yeux-config'
import { motifBlocageAcceptation, resumeRisquesResiduels } from '@/lib/acceptation-residuels'
import {
  analyseValidableQualite, codeErreurPublic, controlerCibleValidation, controlerDecision, effetRevue, effetValidationAnalyse, effetValidationEtape, estCibleQualite, repartitionContesteeAnalyse, lirePayload4Yeux, MAX_MOTIF, objetQualitePour, validerPayloadRevue,
  type CibleQualite, type DecisionDemande, type PatchQualite, type TypeDemande,
} from '@/lib/double-validation'

type Demande = { id: string; organizationId: string; type: string; cibleId: string; libelle: string; payload: Prisma.JsonValue; statut: string; demandeurId: string }

type EntreeDemande = { organizationId: string; type: TypeDemande; cibleId: string; libelle: string; payload?: Record<string, unknown>; demandeurId: string; demandeurRole: string; ip?: string }

/**
 * Insère une demande EN_ATTENTE sans doublon (G2d) : l'index unique partiel (organisation, type, cible) WHERE EN_ATTENTE
 * ferme la course entre deux créations simultanées. Insertion en ON CONFLICT DO NOTHING (skipDuplicates) : aucune P2002,
 * donc une transaction appelante n'est jamais avortée ; course perdue → relecture de la demande gagnante (`existante`).
 * null seulement si la gagnante a été tranchée entre-temps (rare) : l'appelant traite comme un conflit.
 */
async function insererDemandeEnAttente<S extends Prisma.DemandeValidationSelect | undefined = undefined>(
  db: Db | typeof prisma, data: Prisma.DemandeValidationCreateManyInput, select?: S,
) {
  const [cree] = await db.demandeValidation.createManyAndReturn({ data: [data], skipDuplicates: true, ...(select ? { select } : {}) })
  if (cree) return { demande: cree, existante: false }
  const gagnante = await db.demandeValidation.findFirst({ where: { organizationId: data.organizationId, type: data.type, cibleId: data.cibleId, statut: 'EN_ATTENTE' }, ...(select ? { select } : {}) })
  return gagnante ? { demande: gagnante, existante: true } : null
}

/**
 * Crée la demande, ou renvoie celle déjà EN_ATTENTE pour la même action sur la même cible (aucun doublon, course
 * comprise : insererDemandeEnAttente). `existante` = true dans ce dernier cas. Avec un client de transaction `tx`, rien
 * n'est journalisé : l'appelant appelle journaliserDemande APRÈS la transaction (pas de trace d'une création annulée).
 */
export async function creerDemande(input: EntreeDemande, tx?: Prisma.TransactionClient) {
  const db = tx ?? prisma
  const existante = await db.demandeValidation.findFirst({ where: { organizationId: input.organizationId, type: input.type, cibleId: input.cibleId, statut: 'EN_ATTENTE' } })
  if (existante) return { demande: existante, existante: true }
  const r = await insererDemandeEnAttente(db, {
    organizationId: input.organizationId, type: input.type, cibleId: input.cibleId, libelle: input.libelle.slice(0, 300),
    payload: (input.payload ?? {}) as Prisma.InputJsonValue, demandeurId: input.demandeurId,
  })
  if (!r) throw Object.assign(new Error('conflit_concurrent'), { code: 'conflit_concurrent' })
  if (!tx && !r.existante) await journaliserDemande(input, r.demande)
  return r
}

/** Journal de la création d'une demande (DOUBLE_VALIDATION_DEMANDEE). */
export async function journaliserDemande(input: EntreeDemande, demande: { id: string; libelle: string }) {
  await auditLog('DOUBLE_VALIDATION_DEMANDEE', { userId: input.demandeurId, userRole: input.demandeurRole, organizationId: input.organizationId, ip: input.ip, targetId: input.cibleId, details: { demandeId: demande.id, type: input.type, libelle: demande.libelle } })
}

/** Droit de trancher une demande, évalué sur le rôle effectif DANS l'organisation de la demande. */
export async function peutTrancher(demande: Pick<Demande, 'type' | 'organizationId' | 'cibleId'> & { payload?: Prisma.JsonValue }, role: UserRole, userId: string): Promise<boolean> {
  if (demande.type === 'VALIDATION_4_YEUX' || demande.type === 'REVUE_DONNEE') {
    const cibleType = ((demande.payload ?? {}) as Record<string, unknown>).cibleType
    return estCibleQualite(cibleType) && peutEcrireCible(cibleType, demande.organizationId, demande.cibleId, role, userId)
  }
  if (demande.type === 'SUPPRESSION_CONTRAT_TIC') return peutGererRegistreTic(role)
  if (demande.type === 'ACCEPTATION_RISQUE_REGISTRE') return peutGouvernerAppetit(role)
  if (demande.type === 'ACCEPTATION_RISQUES_ANALYSE') {
    const cfg = await getOrgConfig(demande.organizationId)
    if (!canAcceptResidualRisks({ id: userId, role }, cfg.acceptationRisquesActive)) return false
    if (cfg.interdireAutoApprobation) {
      const a = await prisma.analyse.findUnique({ where: { id: demande.cibleId }, select: { userId: true } })
      if (a?.userId === userId) return false // l'auteur de l'analyse n'accepte pas ses propres risques
    }
    return true
  }
  return false
}


// ─── Donnée golden (G2b) : cible qualité ───
type Db = Prisma.TransactionClient
type RisqueQualite = { id: string; statutQualite: string; qualiteValideurIds: string[]; gravite: number; vraisemblance: number; reporteRegulateur: boolean }
/** Objet qualité unique, ou analyse (D11) portée par l'ensemble de ses risques. */
type CibleChargee =
  | { kind: 'objet'; id: string; libelle: string; statutQualite: string; qualiteValideurIds: string[]; auteurId: string | null; objet: ObjetQualite; analyseId?: string }
  | { kind: 'analyse'; id: string; libelle: string; auteurId: string; statut: string; risques: RisqueQualite[] }

/**
 * Droit de trancher sur le type d'objet, dans l'organisation de la demande (helpers de lib/permissions et lib/incident).
 * Risques d'analyse (ANALYSE, RISQUE) : RM ou RSSI ET pas le propriétaire de l'analyse (D11) ; registre : RM ou RSSI (D12).
 */
async function peutEcrireCible(cibleType: CibleQualite, organizationId: string, cibleId: string, role: UserRole, userId: string): Promise<boolean> {
  switch (cibleType) {
    case 'INCIDENT': return peutQualifierIncident(role, (await getOrgConfig(organizationId)).secondeLigneActive)
    case 'CONTRAT_TIC': return peutGererRegistreTic(role)
    case 'PROCESSUS': return isAdminRole(role)
    case 'RISK_ITEM': return peutValiderQualiteRisques(role)
    case 'RISQUE': {
      if (!peutValiderQualiteRisques(role)) return false
      const r = await prisma.risque.findFirst({ where: { id: cibleId, analyse: { organizationId } }, select: { analyse: { select: { userId: true } } } })
      return r != null && r.analyse.userId !== userId
    }
    case 'ANALYSE': {
      if (!peutValiderQualiteRisques(role)) return false
      const a = await prisma.analyse.findFirst({ where: { id: cibleId, organizationId }, select: { userId: true } })
      return a != null && a.userId !== userId
    }
  }
}

const SELECT_QUALITE = { id: true, statutQualite: true, qualiteValideurIds: true } as const

/** Objet cible cherché par id ET organisation (risque d'analyse : via l'organisation de l'analyse) ; absent → null. */
async function chargerCible(db: Db, cibleType: CibleQualite, id: string, organizationId: string): Promise<CibleChargee | null> {
  switch (cibleType) {
    case 'INCIDENT': {
      const x = await db.incident.findFirst({ where: { id, organizationId }, select: { ...SELECT_QUALITE, intitule: true, declarantId: true, doraClasseMajeurLe: true } })
      return x && { kind: 'objet', ...x, libelle: x.intitule, auteurId: x.declarantId, objet: objetQualitePour(cibleType, x) }
    }
    case 'CONTRAT_TIC': {
      const x = await db.arrangementTic.findFirst({ where: { id, organizationId }, select: { ...SELECT_QUALITE, reference: true } })
      return x && { kind: 'objet', ...x, libelle: x.reference, auteurId: null, objet: objetQualitePour(cibleType, {}) }
    }
    case 'PROCESSUS': {
      const x = await db.processus.findFirst({ where: { id, organizationId }, select: { ...SELECT_QUALITE, nom: true, criticiteDora: true } })
      return x && { kind: 'objet', ...x, libelle: x.nom, auteurId: null, objet: objetQualitePour(cibleType, x) }
    }
    case 'RISQUE': {
      const x = await db.risque.findFirst({ where: { id, analyse: { organizationId } }, select: { ...SELECT_QUALITE, nom: true, gravite: true, vraisemblance: true, reporteRegulateur: true, analyseId: true, analyse: { select: { userId: true } } } })
      return x && { kind: 'objet', ...x, libelle: x.nom, auteurId: x.analyse.userId, objet: objetQualitePour(cibleType, x) }
    }
    case 'RISK_ITEM': {
      // D12 : périmètre du quatre yeux calculé sur la cotation résiduelle.
      const x = await db.riskItem.findFirst({ where: { id, organizationId }, select: { ...SELECT_QUALITE, intitule: true, graviteResiduelle: true, vraisemblanceResiduelle: true, reporteRegulateur: true } })
      return x && { kind: 'objet', ...x, libelle: x.intitule, auteurId: null, objet: objetQualitePour(cibleType, x) }
    }
    case 'ANALYSE': {
      const x = await db.analyse.findFirst({
        where: { id, organizationId },
        select: { id: true, nom: true, userId: true, statut: true, risques: { select: { ...SELECT_QUALITE, gravite: true, vraisemblance: true, reporteRegulateur: true }, orderBy: { id: 'asc' } } },
      })
      return x && { kind: 'analyse', id: x.id, libelle: x.nom, auteurId: x.userId, statut: x.statut, risques: x.risques }
    }
  }
}

/**
 * Cible qualité cherchée par id ET organisation (routes /api/qualite, lot G2c-3) : id et libellé, plus statut et nombre
 * de risques pour une analyse ; absente → null.
 */
export async function chargerCibleQualite(cibleType: CibleQualite, id: string, organizationId: string): Promise<{ id: string; libelle: string; analyse?: { statut: string; nbRisques: number } } | null> {
  const c = await chargerCible(prisma as unknown as Db, cibleType, id, organizationId)
  if (!c) return null
  return c.kind === 'analyse' ? { id: c.id, libelle: c.libelle, analyse: { statut: c.statut, nbRisques: c.risques.length } } : { id: c.id, libelle: c.libelle }
}

/**
 * Applique le patch qualité à la cible (déjà contrôlée dans l'organisation par chargerCible). Avec `statutAttendu`, la
 * mise à jour est conditionnée au statut lu (verrou optimiste) : si une autre décision l'a changé entre-temps, rien
 * n'est écrit et l'appelant reçoit false (→ conflit_concurrent).
 */
async function majCible(db: Db, cibleType: CibleQualite, id: string, organizationId: string, data: PatchQualite, statutAttendu?: string): Promise<boolean> {
  // Toujours conditionnée à l'organisation (défense en profondeur, en plus de chargerCible).
  const where = statutAttendu === undefined ? { id } : { id, statutQualite: statutAttendu }
  let n: { count: number }
  switch (cibleType) {
    case 'INCIDENT': n = await db.incident.updateMany({ where: { ...where, organizationId }, data }); break
    case 'CONTRAT_TIC': n = await db.arrangementTic.updateMany({ where: { ...where, organizationId }, data }); break
    case 'PROCESSUS': n = await db.processus.updateMany({ where: { ...where, organizationId }, data }); break
    case 'RISQUE': n = await db.risque.updateMany({ where: { ...where, analyse: { organizationId } }, data }); break
    case 'RISK_ITEM': n = await db.riskItem.updateMany({ where: { ...where, organizationId }, data }); break
    // Analyse : patch appliqué à tous ses risques (drapeau « contestée » d'un signalement). `id` = analyseId.
    case 'ANALYSE': n = await db.risque.updateMany({ where: { analyseId: id, ...(statutAttendu === undefined ? {} : { statutQualite: statutAttendu }), analyse: { organizationId } }, data }); break
  }
  return n.count > 0
}

/**
 * Signale une donnée (REVUE_DONNEE) : contrôle du motif, cible cherchée dans l'organisation, demande créée (ou celle déjà
 * en attente renvoyée) et drapeau « contestée » posé. Le droit de lecture de la donnée est vérifié par l'appelant.
 */
export async function signalerDonnee(input: { organizationId: string; cibleId: string; payload: unknown; demandeurId: string; demandeurRole: string; ip?: string }):
  Promise<{ ok: true; demande: { id: string }; existante: boolean } | { ok: false; status: number; error: string }> {
  const v = validerPayloadRevue(input.payload)
  if (!v.ok) return { ok: false, status: 400, error: v.erreur }
  const cibleType = v.payload.cibleType
  // Demande et drapeau « contestée » écrits ensemble : pas de demande sans drapeau ni de drapeau sans demande.
  const r = await prisma.$transaction(async tx => {
    const c = await chargerCible(tx, cibleType, input.cibleId, input.organizationId)
    if (!c) return null
    const existante = await tx.demandeValidation.findFirst({ where: { organizationId: input.organizationId, type: 'REVUE_DONNEE', cibleId: c.id, statut: 'EN_ATTENTE' }, select: { id: true } })
    if (existante) return { demande: existante, existante: true, libelle: c.libelle }
    const ins = await insererDemandeEnAttente(tx, {
      organizationId: input.organizationId, type: 'REVUE_DONNEE', cibleId: c.id, libelle: c.libelle.slice(0, 300),
      payload: v.payload as unknown as Prisma.InputJsonValue, demandeurId: input.demandeurId,
    }, { id: true })
    if (!ins) throw Object.assign(new Error('conflit_concurrent'), { code: 'conflit_concurrent' })
    // Course perdue : la demande gagnante a déjà posé le drapeau (même transaction qu'elle).
    if (!ins.existante) await majCible(tx, cibleType, c.id, input.organizationId, { contestee: true })
    return { demande: { id: ins.demande.id }, existante: ins.existante, libelle: c.libelle }
  })
  if (!r) return { ok: false, status: 404, error: 'cible_introuvable' }
  if (!r.existante) await auditLog('DOUBLE_VALIDATION_DEMANDEE', { userId: input.demandeurId, userRole: input.demandeurRole, organizationId: input.organizationId, ip: input.ip, targetId: input.cibleId, details: { demandeId: r.demande.id, type: 'REVUE_DONNEE', libelle: r.libelle.slice(0, 300), motif: v.payload.motif } })
  return { ok: true, demande: r.demande, existante: r.existante }
}

/**
 * Décision sur une REVUE_DONNEE : effetRevue, drapeau maintenu si une autre revue reste en attente sur la même cible ou
 * une cible liée (risque ↔ son analyse) ; pour une analyse, risque par risque (repartitionContesteeAnalyse).
 */
async function appliquerRevue(tx: Db, d: Demande, decision: DecisionDemande): Promise<Execution> {
  const cibleType = ((d.payload ?? {}) as Record<string, unknown>).cibleType
  if (!estCibleQualite(cibleType)) return { ok: false, error: 'cible_type_invalide' }
  const c = await chargerCible(tx, cibleType, d.cibleId, d.organizationId)
  if (!c) return { ok: false, error: 'cible_introuvable' }
  const enAttente = { organizationId: d.organizationId, type: 'REVUE_DONNEE', statut: 'EN_ATTENTE', id: { not: d.id } }
  if (c.kind === 'analyse') {
    const autreRevueAnalyse = (await tx.demandeValidation.count({ where: { ...enAttente, cibleId: c.id } })) > 0
    const ids = c.risques.map(r => r.id)
    const propres = ids.length ? await tx.demandeValidation.findMany({ where: { ...enAttente, cibleId: { in: ids } }, select: { cibleId: true } }) : []
    const { maintenus, leves } = repartitionContesteeAnalyse(ids, propres.map(p => p.cibleId), autreRevueAnalyse)
    if (maintenus.length) await tx.risque.updateMany({ where: { id: { in: maintenus }, analyseId: c.id, analyse: { organizationId: d.organizationId } }, data: effetRevue(decision, true) })
    if (leves.length) await tx.risque.updateMany({ where: { id: { in: leves }, analyseId: c.id, analyse: { organizationId: d.organizationId } }, data: effetRevue(decision, false) })
    return { ok: true }
  }
  const lies = c.analyseId ? [d.cibleId, c.analyseId] : [d.cibleId]
  const autres = await tx.demandeValidation.count({ where: { ...enAttente, cibleId: { in: lies } } })
  await majCible(tx, cibleType, c.id, d.organizationId, effetRevue(decision, autres > 0))
  return { ok: true }
}

type Execution = { ok: true; etape2?: { id: string; libelle: string } } | { ok: false; error: string }
/** Exécute l'action approuvée (dans la transaction de la décision) après avoir revérifié ses conditions. */
async function executer(tx: Prisma.TransactionClient, d: Demande, valideurId: string): Promise<Execution> {
  const payload = (d.payload ?? {}) as Record<string, unknown>
  if (d.type === 'REVUE_DONNEE') return appliquerRevue(tx, d, 'APPROUVER')
  if (d.type === 'VALIDATION_4_YEUX') {
    const p4 = lirePayload4Yeux(d.payload)
    if (!p4) return { ok: false, error: 'cible_type_invalide' }
    // Une ancienne demande d'étape 1 sur un risque d'analyse isolé n'est plus exécutable (D11 : validation au global).
    const refus = p4.etape === 1 ? controlerCibleValidation(p4.cibleType) : null
    if (refus) return { ok: false, error: refus }
    const c = await chargerCible(tx, p4.cibleType, d.cibleId, d.organizationId)
    if (!c) return { ok: false, error: 'cible_introuvable' }
    // Analyse soumise, approuvée ou terminée ; une analyse gelée reste validable (D13, champs neutres).
    if (c.kind === 'analyse' && !analyseValidableQualite(c.statut)) return { ok: false, error: 'ANALYSE_NON_SOUMISE' }
    const cfg = await getOrgConfig(d.organizationId)
    const scale = p4.cibleType === 'RISQUE' || p4.cibleType === 'RISK_ITEM' || p4.cibleType === 'ANALYSE' ? await getEffectiveScaleConfig(d.organizationId) : null
    const doubleValidationActive = quatreYeuxCouvre(cfg, actionQuatreYeuxDeCible(p4.cibleType))
    let ouvrirEtape2: boolean
    if (c.kind === 'analyse') {
      // D11 : tous les risques de l'analyse validés ensemble ; chaque mise à jour conditionnée au statut et à la cotation
      // lus (verrou optimiste : une cotation modifiée entre-temps change le périmètre du quatre yeux).
      const lus = new Map(c.risques.map(r => [r.id, r]))
      const effet = effetValidationAnalyse({
        risques: c.risques.map(r => ({ id: r.id, statut: r.statutQualite, valideurs: r.qualiteValideurIds, quatreYeuxRequis: exigeQuatreYeux(objetQualitePour('RISQUE', r), { doubleValidationActive, scale }) })),
        auteurId: c.auteurId, valideurId, maintenant: new Date(),
      })
      if ('erreur' in effet) return { ok: false, error: effet.erreur }
      for (const pr of effet.patches) {
        const lu = lus.get(pr.id)
        if (!lu) return { ok: false, error: 'conflit_concurrent' }
        const n = await tx.risque.updateMany({
          where: { id: pr.id, analyseId: c.id, statutQualite: pr.statutAttendu, gravite: lu.gravite, vraisemblance: lu.vraisemblance, analyse: { organizationId: d.organizationId } },
          data: pr.patch,
        })
        if (n.count === 0) return { ok: false, error: 'conflit_concurrent' }
      }
      ouvrirEtape2 = effet.ouvrirEtape2
    } else {
      const quatreYeuxRequis = exigeQuatreYeux(c.objet, { doubleValidationActive, scale })
      const effet = effetValidationEtape({ statut: c.statutQualite, auteurId: c.auteurId, valideurId, valideursPrecedents: c.qualiteValideurIds, quatreYeuxRequis, maintenant: new Date(), etape: p4.etape })
      if ('rien' in effet) return { ok: true } // étape 2 devenue non requise : close sans écriture
      if ('erreur' in effet) return { ok: false, error: effet.erreur }
      if (!await majCible(tx, p4.cibleType, c.id, d.organizationId, effet.patch, c.statutQualite)) return { ok: false, error: 'conflit_concurrent' }
      ouvrirEtape2 = effet.ouvrirEtape2
    }
    if (!ouvrirEtape2) return { ok: true }
    // Étape 2 créée dans la transaction (l'étape 1 y est déjà close : pas de faux doublon), journalisée après validation.
    // Une autre demande EN_ATTENTE de même cible apparue entre-temps (index unique partiel) → conflit, décision annulée.
    const ins = await insererDemandeEnAttente(tx, {
      organizationId: d.organizationId, type: 'VALIDATION_4_YEUX', cibleId: c.id, libelle: c.libelle.slice(0, 300),
      payload: { cibleType: p4.cibleType, etape: 2 } as Prisma.InputJsonValue, demandeurId: d.demandeurId,
    }, { id: true, libelle: true })
    if (!ins || ins.existante) return { ok: false, error: 'conflit_concurrent' }
    return { ok: true, etape2: { id: ins.demande.id, libelle: ins.demande.libelle } }
  }
  if (d.type === 'SUPPRESSION_CONTRAT_TIC') {
    const a = await tx.arrangementTic.findFirst({ where: { id: d.cibleId, organizationId: d.organizationId }, select: { id: true } })
    if (!a) return { ok: false, error: 'cible_introuvable' }
    await tx.arrangementTic.delete({ where: { id: a.id } })
    return { ok: true }
  }
  if (d.type === 'ACCEPTATION_RISQUE_REGISTRE') {
    const r = await tx.riskItem.findFirst({ where: { id: d.cibleId, organizationId: d.organizationId }, select: { id: true } })
    if (!r) return { ok: false, error: 'cible_introuvable' }
    await tx.riskItem.update({ where: { id: r.id }, data: { statut: 'ACCEPTE' } })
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
    let etape2: { id: string; libelle: string } | undefined
    if (input.decision === 'APPROUVER') {
      const ex = await executer(tx, d, input.userId)
      if (!ex.ok) throw Object.assign(new Error(ex.error), { code: ex.error })
      etape2 = ex.etape2
    } else if (d.type === 'REVUE_DONNEE') {
      await appliquerRevue(tx, d, input.decision) // cible disparue : rien à lever, la décision reste valable
    }
    return { ok: true as const, statut, etape2 }
  }).catch((e: { code?: string }) => {
    const error = codeErreurPublic(e.code) // jamais de code Prisma brut (P20xx) renvoyé au client
    if (error === 'erreur_interne') console.error('[double-validation] trancherDemande', e)
    return { ok: false as const, status: error === 'erreur_interne' ? 500 : 409, error }
  })
  if (res.ok) await auditLog('DOUBLE_VALIDATION_DECIDEE', { userId: input.userId, userRole: role, organizationId: d.organizationId, ip: input.ip, targetId: d.cibleId, details: { demandeId: d.id, type: d.type, libelle: d.libelle, statut, demandeurId: d.demandeurId, motif: motif ?? undefined } })
  if (res.ok && res.etape2) await auditLog('DOUBLE_VALIDATION_DEMANDEE', { userId: input.userId, userRole: role, organizationId: d.organizationId, ip: input.ip, targetId: d.cibleId, details: { demandeId: res.etape2.id, type: d.type, libelle: res.etape2.libelle, etape: 2, demandeurId: d.demandeurId } })
  return res.ok ? { ok: true, statut: res.statut } : res
}
