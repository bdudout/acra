import { prisma } from '@/lib/prisma'
import { analyseAccessWhere, getAccessibleOrgIds, roleSurRessource } from '@/lib/org-context.server'
import { droitLectureAnalyse } from '@/lib/analyse-lecture.server'
import { aTrancheDerogation } from '@/lib/derogations-registre'
import { getOrgConfig } from '@/lib/org-config.server'
import { canEditAnalyse } from '@/lib/permissions'
import { withAccess } from '@/lib/with-access.server'
import {
  calcDateFin, dateFinActivation, depasseDelaiMax, statutApresAvisRssi, statutApresDoubleRegard, prolongationEntry,
  canTrancherDerogation, canAvisRssiDerogation, canDoubleRegardDerogation, canValiderDerogation,
  canRevoquerDerogation, canCloturerDerogation, canModifierDerogation, canRetirerDerogation, validateDerogationInput,
  type DerogationStatut, type DerogationWorkflow,
} from '@/lib/derogation'
import { auditLog, getClientIp, type AuditAction } from '@/lib/logger'
import { sanitizePreuves } from '@/lib/preuves'
import { NextResponse } from 'next/server'

// GET /api/derogations/[id] — détail complet d'une dérogation (motif, mesures
// compensatoires, dates, avis RSSI…), pour la vue « voir le contenu » du registre.
// Pas d'organisation ciblée par la route : périmètre contrôlé ci-dessous (rôle effectif).
export const GET = withAccess({ org: 'none' }, async (_req, { user, params: { id } }) => {
  const userId = user.id
  const userRole = user.role

  const derog = await prisma.derogation.findUnique({
    where: { id },
    include: { analyse: { select: { nom: true } } },
  })
  if (!derog) return NextResponse.json({ error: 'Introuvable' }, { status: 404 })

  // Contrôle d'accès en LECTURE : organisation visible (dérogation autonome) ou, comme le registre, analyse lisible,
  // demande faite par l'utilisateur, à trancher ou déjà tranchée par lui (même si l'analyse est EN_COURS).
  if (derog.analyseId) {
    const analyse = await prisma.analyse.findFirst({
      where: await analyseAccessWhere(userId, userRole, derog.analyseId),
      select: { organizationId: true, userId: true, statut: true, deletedAt: true, accesUtilisateurs: { select: { userId: true, permission: true } } },
    })
    if (!analyse || analyse.deletedAt) return NextResponse.json({ error: 'Introuvable' }, { status: 404 })
    if (derog.demandeurId !== userId && !aTrancheDerogation(userId, derog) && !(await droitLectureAnalyse(user, analyse)).lisible) {
      const cfg = await getOrgConfig(derog.organizationId)
      const decideur = { id: userId, role: await roleSurRessource(userId, userRole, derog.organizationId) }
      const rbac = { statut: derog.statut as DerogationStatut, demandeurId: derog.demandeurId, avisRssiPar: derog.avisRssiPar }
      if (!canTrancherDerogation(decideur, rbac, cfg)) return NextResponse.json({ error: 'Introuvable' }, { status: 404 })
    }
  } else {
    const { all, ids } = await getAccessibleOrgIds(userId, userRole)
    if (!all && !ids.includes(derog.organizationId)) return NextResponse.json({ error: 'Introuvable' }, { status: 404 })
  }

  return NextResponse.json({
    id: derog.id, statut: derog.statut, portee: derog.portee,
    referentiel: derog.referentiel, ref: derog.ref, intitule: derog.intitule,
    motif: derog.motif, mesuresCompensatoires: derog.mesuresCompensatoires,
    dateDebut: derog.dateDebut, dateFin: derog.dateFin,
    demandeurId: derog.demandeurId,
    avisRssiPar: derog.avisRssiPar, avisRssiLe: derog.avisRssiLe,
    avisRssiFavorable: derog.avisRssiFavorable, avisRssiCommentaire: derog.avisRssiCommentaire, avisRssiReserves: derog.avisRssiReserves,
    retireeLe: derog.retireeLe, retraitMotif: derog.retraitMotif,
    doubleRegardCommentaire: derog.doubleRegardCommentaire,
    valideePar: derog.valideePar, valideeLe: derog.valideeLe,
    rejeteeLe: derog.rejeteeLe, rejetMotif: derog.rejetMotif,
    clotureCommentaire: derog.clotureCommentaire, revoqueMotif: derog.revoqueMotif,
    prolongations: Array.isArray(derog.prolongations) ? derog.prolongations : [],
    analyseId: derog.analyseId, analyseNom: derog.analyse?.nom ?? null,
    createdAt: derog.createdAt,
  })
})

// PATCH /api/derogations/[id] — transition du workflow (body: { action, ... }).
// Périmètre et permissions de transition résolus ci-dessous (rôle effectif de l'org de la dérogation).
export const PATCH = withAccess({ org: 'none', rateLimit: { bucket: 'derogations' } }, async (req, { user, params: { id } }) => {
  const userId = user.id
  const userRole = user.role

  const derog = await prisma.derogation.findUnique({ where: { id } })
  if (!derog) return NextResponse.json({ error: 'Introuvable' }, { status: 404 })
  // Édition et transitions : rôle EFFECTIF dans l'organisation de la dérogation (F01, CWE-863),
  // jamais le rôle d'instance ; aucune appartenance couvrante → LECTEUR.
  const decideur = { id: userId, role: await roleSurRessource(userId, userRole, derog.organizationId) }

  // Contrôle d'accès : dérogation portée par une analyse → l'analyse doit rester
  // accessible ; dérogation autonome (org) → l'organisation doit être visible.
  let peutEditer: boolean
  if (derog.analyseId) {
    const analyse = await prisma.analyse.findFirst({
      where: await analyseAccessWhere(userId, userRole, derog.analyseId),
      select: { id: true, userId: true, accesUtilisateurs: true, deletedAt: true },
    })
    if (!analyse || analyse.deletedAt) return NextResponse.json({ error: 'Introuvable' }, { status: 404 })
    peutEditer = canEditAnalyse(decideur, { userId: analyse.userId, accesUtilisateurs: analyse.accesUtilisateurs })
  } else {
    const { all, ids } = await getAccessibleOrgIds(userId, userRole)
    if (!all && !ids.includes(derog.organizationId)) return NextResponse.json({ error: 'Introuvable' }, { status: 404 })
    // Pas de propriété d'analyse : le porteur (demandeur) ou un admin peut « éditer » (clôturer).
    peutEditer = derog.demandeurId === userId
  }

  const orgConfig = await getOrgConfig(derog.organizationId)
  const rbac = { statut: derog.statut as DerogationStatut, demandeurId: derog.demandeurId, avisRssiPar: derog.avisRssiPar }

  const body = await req.json().catch(() => ({})) as Record<string, unknown>
  const action = String(body.action ?? '')
  const commentaire = body.commentaire != null ? String(body.commentaire).slice(0, 5000) : null
  const now = new Date()

  const audit = (a: AuditAction, details: Record<string, unknown>) =>
    auditLog(a, { userId, userRole: decideur.role, organizationId: derog.organizationId, targetId: id, targetType: 'derogation', ip: getClientIp(req), details: { nom: derog.intitule, ...details } })

  const save = (data: Record<string, unknown>) => prisma.derogation.update({ where: { id }, data })
  // Niveau de workflow effectif + activation (fixe la période quand la dérogation devient active).
  const workflow = orgConfig.derogationWorkflow as DerogationWorkflow
  // Échéance proposée à la demande (dateFin posée avant toute activation) retenue si future et sous le plafond (C-5).
  const finActivation = () => dateFinActivation({ dateDebut: derog.dateDebut, dateFinDemandee: derog.dateFin }, now, orgConfig.derogationDureeDefautJours, orgConfig.derogationDureeMaxJours)
  const activation = () => ({ dateDebut: derog.dateDebut ?? now, dateFin: finActivation(), alerteeLe: null })

  switch (action) {
    // ── Avis RSSI (favorable, favorable avec réserves, défavorable ; + double regard) ──
    case 'AVIS_RSSI': {
      if (!canAvisRssiDerogation(decideur, rbac, { petiteStructure: orgConfig.petiteStructure })) return NextResponse.json({ error: 'Action non autorisée' }, { status: 403 })
      const favorable = body.favorable === true
      const doubleRegard = body.demandeDoubleRegard === true
      if (!favorable && !commentaire?.trim()) return NextResponse.json({ error: 'Un commentaire est requis pour un avis défavorable' }, { status: 400 })
      // « Favorable avec réserves » : même circuit qu'un avis favorable, réserves obligatoires.
      const avecReserves = body.reserves !== undefined && body.reserves !== null
      const reserves = avecReserves ? String(body.reserves).trim().slice(0, 5000) : ''
      if (avecReserves && (!favorable || !reserves)) return NextResponse.json({ error: 'Des réserves non vides accompagnent un avis favorable' }, { status: 400 })
      const statut = statutApresAvisRssi(favorable, doubleRegard, workflow, orgConfig.derogationDoubleRegard)
      const updated = await save({
        statut,
        avisRssiPar: userId, avisRssiLe: now, avisRssiFavorable: favorable, avisRssiCommentaire: commentaire,
        avisRssiReserves: reserves || null,
        // Niveau RSSI : l'avis favorable active directement (le RSSI est le valideur).
        ...(statut === 'ACTIVE' ? { valideePar: userId, valideeLe: now, ...activation() } : {}),
        ...(statut === 'REJETEE' ? { rejeteePar: userId, rejeteeLe: now, rejetMotif: commentaire } : {}),
      })
      await audit(statut === 'ACTIVE' ? 'DEROGATION_VALIDATED' : 'DEROGATION_RSSI_OPINION', { favorable, avecReserves: !!reserves, doubleRegard, statut, ...(orgConfig.petiteStructure ? { petiteStructure: true, parLeDemandeur: userId === derog.demandeurId } : {}) })
      return NextResponse.json(updated)
    }

    // ── Double regard (RSSI groupe) ──
    case 'DOUBLE_REGARD': {
      if (!canDoubleRegardDerogation(decideur, rbac, { petiteStructure: orgConfig.petiteStructure })) return NextResponse.json({ error: 'Action non autorisée' }, { status: 403 })
      const favorable = body.favorable === true
      if (!favorable && !commentaire?.trim()) return NextResponse.json({ error: 'Un commentaire est requis pour un avis défavorable' }, { status: 400 })
      const statut = statutApresDoubleRegard(favorable, workflow)
      const updated = await save({
        statut,
        doubleRegardPar: userId, doubleRegardLe: now, doubleRegardFavorable: favorable, doubleRegardCommentaire: commentaire,
        ...(statut === 'ACTIVE' ? { valideePar: userId, valideeLe: now, ...activation() } : {}),
        ...(statut === 'REJETEE' ? { rejeteePar: userId, rejeteeLe: now, rejetMotif: commentaire } : {}),
      })
      await audit(statut === 'ACTIVE' ? 'DEROGATION_VALIDATED' : 'DEROGATION_DOUBLE_REVIEW', { favorable, statut, ...(orgConfig.petiteStructure ? { petiteStructure: true, memePersonneQueLAvis: userId === derog.avisRssiPar } : {}) })
      return NextResponse.json(updated)
    }

    // ── Validation métier → ACTIVE (ou application d'une prolongation) ──
    case 'VALIDER': {
      if (!canValiderDerogation(decideur, rbac, { secondeLigneActive: orgConfig.secondeLigneActive })) return NextResponse.json({ error: 'Action non autorisée' }, { status: 403 })
      const prolongation = derog.prolongationDemandee != null
      const dateFin = prolongation ? derog.prolongationDemandee! : finActivation()
      const historique = prolongation
        ? [...(Array.isArray(derog.prolongations) ? derog.prolongations : []), prolongationEntry(derog.dateFin, dateFin, 'prolongation validée', userId, now)]
        : (derog.prolongations as unknown[])
      const updated = await save({
        statut: 'ACTIVE',
        valideePar: userId, valideeLe: now,
        dateDebut: derog.dateDebut ?? now,
        dateFin,
        prolongationDemandee: null,
        prolongations: historique,
        alerteeLe: null, // nouvelle période → l'alerte pourra repartir
      })
      await audit(prolongation ? 'DEROGATION_EXTENDED' : 'DEROGATION_VALIDATED', { dateFin: dateFin.toISOString() })
      return NextResponse.json(updated)
    }

    // ── Refus métier (au stade VALIDATION_METIER) ──
    case 'REJETER': {
      if (!canValiderDerogation(decideur, rbac, { secondeLigneActive: orgConfig.secondeLigneActive })) return NextResponse.json({ error: 'Action non autorisée' }, { status: 403 })
      if (!commentaire?.trim()) return NextResponse.json({ error: 'Un commentaire est requis pour le refus' }, { status: 400 })
      const updated = await save({ statut: 'REJETEE', rejeteePar: userId, rejeteeLe: now, rejetMotif: commentaire })
      await audit('DEROGATION_REJECTED', {})
      return NextResponse.json(updated)
    }

    // ── Demande de prolongation (rouvre un cycle de revue) ──
    case 'PROLONGER': {
      if (!(peutEditer || decideur.role === 'RSSI') || derog.statut !== 'ACTIVE') return NextResponse.json({ error: 'Action non autorisée' }, { status: 403 })
      if (!commentaire?.trim()) return NextResponse.json({ error: 'Un motif de prolongation est requis' }, { status: 400 })
      const nd = body.nouvelleDateFin ? new Date(String(body.nouvelleDateFin)) : calcDateFin(derog.dateFin ?? now, orgConfig.derogationDureeDefautJours)
      if (isNaN(nd.getTime())) return NextResponse.json({ error: 'Date de fin invalide' }, { status: 400 })
      // Plafond : la date butoir ne peut dépasser le délai maximal (config org).
      if (depasseDelaiMax(derog.dateDebut ?? now, nd, orgConfig.derogationDureeMaxJours)) {
        return NextResponse.json({ error: `La date de fin dépasse le délai maximal autorisé (${orgConfig.derogationDureeMaxJours} jours).` }, { status: 400 })
      }
      const historique = [...(Array.isArray(derog.prolongations) ? derog.prolongations : []), prolongationEntry(derog.dateFin, nd, commentaire, userId, now)]
      // En mode AUTONOME (aucun valideur), la prolongation s'applique directement ;
      // sinon elle rouvre un cycle de revue (retour DEMANDEE).
      const updated = workflow === 'AUTONOME'
        ? await save({ statut: 'ACTIVE', dateFin: nd, prolongations: historique, alerteeLe: null })
        : await save({
            statut: 'DEMANDEE',
            prolongationDemandee: nd,
            prolongations: historique,
            avisRssiPar: null, avisRssiLe: null, avisRssiFavorable: null, avisRssiCommentaire: null,
            doubleRegardPar: null, doubleRegardLe: null, doubleRegardFavorable: null, doubleRegardCommentaire: null,
          })
      await audit('DEROGATION_EXTENDED', { requested: nd.toISOString() })
      return NextResponse.json(updated)
    }

    // ── Clôture avec preuves (non-conformité résolue) ──
    case 'CLOTURER': {
      if (!canCloturerDerogation(decideur, rbac, peutEditer)) return NextResponse.json({ error: 'Action non autorisée' }, { status: 403 })
      const preuves = sanitizePreuves(body.preuves)
      if (preuves.length === 0) return NextResponse.json({ error: 'Au moins une preuve est requise pour clôturer' }, { status: 400 })
      const updated = await save({ statut: 'CLOTUREE', clotureePar: userId, clotureeLe: now, clotureCommentaire: commentaire, preuves })
      await audit('DEROGATION_CLOSED', { preuves: preuves.length })
      return NextResponse.json(updated)
    }

    // ── Révocation d'une dérogation active ──
    case 'REVOQUER': {
      if (!canRevoquerDerogation(decideur, rbac)) return NextResponse.json({ error: 'Action non autorisée' }, { status: 403 })
      if (!commentaire?.trim()) return NextResponse.json({ error: 'Un motif de révocation est requis' }, { status: 400 })
      const updated = await save({ statut: 'REVOQUEE', revoqueePar: userId, revoqueeLe: now, revoqueMotif: commentaire })
      await audit('DEROGATION_REVOKED', {})
      return NextResponse.json(updated)
    }

    // ── Modification de la demande par son demandeur (avant tout avis RSSI) ──
    case 'MODIFIER': {
      if (!canModifierDerogation(decideur, rbac)) return NextResponse.json({ error: 'Action non autorisée' }, { status: 403 })
      const texte = (v: unknown, max: number) => String(v ?? '').trim().slice(0, max)
      const data = { intitule: texte(body.intitule, 300), motif: texte(body.motif, 5000), mesuresCompensatoires: texte(body.mesuresCompensatoires, 5000) }
      const invalid = validateDerogationInput({ ...data, portee: derog.portee, referentiel: derog.referentiel, ref: derog.ref, risqueId: derog.risqueId })
      if (invalid) return NextResponse.json({ error: invalid }, { status: 400 })
      const updated = await save(data)
      await audit('DEROGATION_UPDATED', { champs: Object.keys(data).filter(k => data[k as keyof typeof data] !== (derog as Record<string, unknown>)[k]) })
      return NextResponse.json(updated)
    }

    // ── Retrait de la demande par son demandeur (en revue) — conservée pour l'audit ──
    case 'RETIRER': {
      if (!canRetirerDerogation(decideur, rbac)) return NextResponse.json({ error: 'Action non autorisée' }, { status: 403 })
      const updated = await save({ statut: 'RETIREE', retireeLe: now, retraitMotif: commentaire?.trim() || null })
      await audit('DEROGATION_WITHDRAWN', { statutPrecedent: derog.statut })
      return NextResponse.json(updated)
    }

    default:
      return NextResponse.json({ error: 'Action inconnue' }, { status: 400 })
  }
})
