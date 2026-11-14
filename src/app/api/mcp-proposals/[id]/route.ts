// ─── File de propositions MCP (validation : accepter / rejeter) ───────────────
// L'acceptation applique le RBAC de l'ANCRE (« qui peut agir sur le parent peut
// valider » — une proposition n'élève jamais les droits) :
//  • risk / measure → ancre ANALYSE : édition de l'analyse (rôle EFFECTIF, F01) ;
//  • plan_action    → ancre org-scopée (RISQUE/CONFORMITE/CONTROLE/AUDIT/INCIDENT/
//    ANALYSE) : rôle de gouvernance de l'organisation (comme /plans-actions).
// L'ancre doit exister et être dans l'organisation (sinon 404, sans divulgation).

import { NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { lockConformite } from '@/lib/row-lock.server'
import { canCreateAnalyse, canEditAnalyse, peutGererConformite, peutGererPlansAction, peutGererReferentiels, resolveAnalyseRole, type UserRole } from '@/lib/permissions'
import { analyseAccessWhere, getEffectiveRoleForOrg } from '@/lib/org-context.server'
import { withAccess } from '@/lib/with-access.server'
import { auditLog, getClientIp } from '@/lib/logger'
import { getOrgConfig, optionsStructure } from '@/lib/org-config.server'
import { getEffectiveScaleConfig } from '@/lib/configuration-server'
import { createAnalyseRiskPlanAction } from '@/lib/plan-action.server'
import { isProjet360ProposalValid, sanitizeProjet360Proposal } from '@/lib/mcp/projet360-proposal'
import { creerProjet360 } from '@/lib/projet360-creation.server'
import { plafondDemoAtteint } from '@/lib/analyse-create-guard.server'
import { analyseGelee } from '@/lib/gel-analyse'
import { anchorExistsInOrg } from '@/lib/mcp/anchors.server'
import {
  sanitizeRiskProposal, isRiskProposalValid, riskProposalToCreate,
  sanitizeMeasureProposal, isMeasureProposalValid, measureProposalToCreate,
  sanitizePlanActionProposal, isPlanActionProposalValid, planActionProposalToCreate,
  sanitizeConformiteProposal, isConformiteProposalValid,
} from '@/lib/mcp/proposals'
import { sanitizeConformite, applyConformiteEntry } from '@/lib/conformite'
import type { Prisma } from '@prisma/client'
import { applyAnalysisImportContent, executeAnalysisImport, parseAnalysisImportRequest } from '@/lib/analysis-import'
import { isPssiProposalValid, sanitizePssiProposal } from '@/lib/mcp/pssi-proposal'
import { importerPssi } from '@/lib/mcp/pssi-import.server'
import { usesConformiteEntity } from '@/lib/conformite-config'
import { erreurConflitConcurrent, estConflitConcurrent } from '@/lib/double-validation'
import { ACCEPTATION_TOTALE, appliquerSelection, champsAcceptation, estExpiree, natureDuType, transitionAutorisee, type AcceptationLot } from '@/lib/mcp/tampon'

export const dynamic = 'force-dynamic'

/** Rôles de gouvernance autorisés à gérer les plans d'action (cf. /plans-actions). */
const canManagePlanAction = peutGererPlansAction

/** Rôles autorisés à gérer la conformité d'une organisation (cf. /organizations/[orgId]/conformite). */
/** Gestion de la conformité : même règle que l'écran (gouvernance, dont CONFORMITE et DPO). */
const canManageOrgConformite = (role: UserRole): boolean => peutGererConformite(role)

type ApplyResult = { ok: true; appliedId: string } | { ok: false; error: string; status?: number }
/** Ce que le relecteur accepte : le payload (sélection appliquée pour un LOT) et la décision totale / partielle. */
type Selection = { payload: unknown; acceptation: AcceptationLot }
type Gate =
  | { ok: true; validatorRole: UserRole; apply: (userId: string, note: string | undefined, sel: Selection) => Promise<ApplyResult> }
  | { ok: false; status: number; error: string }

// PATCH /api/mcp-proposals/:id — { action: 'accept' | 'reject', note?: string, lignes?: number[] }
// `lignes` (LOT seulement) : indices des lignes retenues (cf. lignesDuLot) ; absent = tout le lot.
// Codes stables : 410 `proposition_expiree` (échéance passée), 400 `selection_invalide`.
// Organisation et RBAC résolus par `resolveGate` selon l'ancre de la proposition (rôle d'instance en entrée).
export const PATCH = withAccess({ org: 'none', rateLimit: { bucket: 'mcp-proposals' } }, async (req, { user, params: { id } }) => {
  const userId = user.id
  const instanceRole = user.role

  const body = await req.json().catch(() => ({})) as { action?: string; note?: string; lignes?: unknown }
  const action = body.action
  if (action !== 'accept' && action !== 'reject') {
    return NextResponse.json({ error: 'action invalide' }, { status: 400 })
  }

  const proposal = await prisma.mcpProposal.findUnique({ where: { id } })
  if (!proposal) return NextResponse.json({ error: 'Proposition introuvable' }, { status: 404 })

  // Contrôle d'accès AVANT tout autre signal : le statut d'une proposition hors périmètre ne doit pas fuiter (409).
  const gate = await resolveGate(proposal, userId, instanceRole)
  if (!gate.ok) return NextResponse.json({ error: gate.error }, { status: gate.status })
  // Échéance passée (le cron ne l'a peut-être pas encore marquée) : ni acceptation ni rejet.
  if (estExpiree(proposal, new Date())) return NextResponse.json({ error: 'proposition_expiree' }, { status: 410 })
  if (!transitionAutorisee(proposal.statut, action === 'accept' ? 'ACCEPTEE' : 'REJETEE')) {
    return NextResponse.json({ error: 'Proposition déjà traitée' }, { status: 409 })
  }

  const ip = getClientIp(req)
  const auditDetails = { type: proposal.type, targetType: proposal.targetType, targetId: proposal.targetId }

  if (action === 'reject') {
    // Conditionné au statut lu : acceptée ou expirée entre-temps → 409.
    const { count } = await prisma.mcpProposal.updateMany({
      where: enAttente(proposal),
      data: { statut: 'REJETEE', reviewedById: userId, reviewedAt: new Date(), reviewNote: (body.note ?? '').slice(0, 2000) || null },
    })
    if (count === 0) return NextResponse.json({ error: 'conflit_concurrent' }, { status: 409 })
    await auditLog('MCP_PROPOSAL_REVIEWED', {
      userId, userRole: gate.validatorRole, organizationId: proposal.organizationId,
      targetId: id, targetType: 'mcp-proposal', ip, details: { decision: 'reject', ...auditDetails },
    })
    return NextResponse.json({ ok: true, statut: 'REJETEE' })
  }

  // accept : sélection ligne par ligne (LOT seulement), puis création de l'objet réel par le chemin existant.
  if (body.lignes !== undefined && body.lignes !== null && natureDuType(proposal.type) !== 'LOT') {
    return NextResponse.json({ error: 'selection_invalide' }, { status: 400 })
  }
  const sel = appliquerSelection(proposal.type, proposal.payload, body.lignes)
  if (!sel.ok) return NextResponse.json({ error: sel.erreur }, { status: 400 })
  let applied: ApplyResult
  try {
    applied = await gate.apply(userId, body.note, { payload: sel.payload, acceptation: { acceptation: sel.acceptation, lignesAcceptees: sel.lignesAcceptees } })
  } catch (e) {
    // Décidée ou expirée entre la lecture et l'écriture : la transaction de création est annulée.
    if (estConflitConcurrent(e)) return NextResponse.json({ error: 'conflit_concurrent' }, { status: 409 })
    throw e
  }
  if (!applied.ok) return NextResponse.json({ error: applied.error }, { status: applied.status ?? 422 })

  await auditLog('MCP_PROPOSAL_REVIEWED', {
    userId, userRole: gate.validatorRole, organizationId: proposal.organizationId,
    targetId: id, targetType: 'mcp-proposal', ip, details: { decision: 'accept', ...auditDetails, appliedId: applied.appliedId, acceptation: sel.acceptation, ...(sel.lignesAcceptees ? { lignesAcceptees: sel.lignesAcceptees.length } : {}) },
  })
  return NextResponse.json({ ok: true, statut: 'ACCEPTEE', appliedId: applied.appliedId })
})

type ProposalRow = NonNullable<Awaited<ReturnType<typeof prisma.mcpProposal.findUnique>>>

/**
 * Résout, selon le type de proposition, l'ancre + le rôle validateur + la fonction
 * d'application. Applique le RBAC de l'ancre (échec → status + message).
 */
async function resolveGate(proposal: ProposalRow, userId: string, instanceRole: UserRole): Promise<Gate> {
  // ── Enfants d'une ANALYSE (risque, mesure) : RBAC = édition de l'analyse ──
  if (proposal.type === 'risk' || proposal.type === 'measure' || proposal.type === 'analysis_import') {
    if (proposal.targetType !== 'ANALYSE') return { ok: false, status: 400, error: 'Type d\'ancre non supporté' }
    const analyse = await prisma.analyse.findFirst({
      where: await analyseAccessWhere(userId, instanceRole, proposal.targetId),
      include: { accesUtilisateurs: true },
    })
    if (!analyse || analyse.deletedAt) return { ok: false, status: 404, error: 'Analyse introuvable' }
    const effRole = resolveAnalyseRole(
      instanceRole, analyse.organizationId,
      analyse.organizationId ? await getEffectiveRoleForOrg(userId, instanceRole, analyse.organizationId) : null,
    )
    if (!canEditAnalyse({ id: userId, role: effRole }, { userId: analyse.userId, accesUtilisateurs: analyse.accesUtilisateurs })) {
      return { ok: false, status: 403, error: 'Édition non autorisée sur l\'analyse cible' }
    }
    // Gel après acceptation des risques résiduels : aucune écriture dans l'analyse
    // (même garde que la saisie directe) ; le rejet reste possible.
    const orgConfig = await getOrgConfig(analyse.organizationId)
    if (analyseGelee(analyse.risquesResiduelsStatut, orgConfig.gelApresAcceptationActive)) {
      return { ok: true, validatorRole: effRole, apply: async () => ({ ok: false, status: 403, error: 'ANALYSE_GELEE' }) }
    }
    return { ok: true, validatorRole: effRole, apply: (uid, note, sel) => proposal.type === 'analysis_import' ? applyAnalysisImportProposal(proposal, sel, analyse.id, uid, note) : applyAnalyseChild(proposal, analyse.id, uid, note) }
  }

  // ── Projet 360 : ancre = l'organisation ; RBAC = droit de créer une analyse (comme le formulaire) ──
  if (proposal.type === 'projet360') {
    if (proposal.targetType !== 'ORGANISATION' || !(await anchorExistsInOrg('ORGANISATION', proposal.targetId, proposal.organizationId))) {
      return { ok: false, status: 400, error: 'Type d\'ancre non supporté' }
    }
    const role = await getEffectiveRoleForOrg(userId, instanceRole, proposal.organizationId)
    if (!role) return { ok: false, status: 403, error: 'Organisation hors périmètre' }
    if (!canCreateAnalyse({ id: userId, role }, await optionsStructure(proposal.organizationId))) return { ok: false, status: 403, error: 'Validation non autorisée' }
    const cfg = await getOrgConfig(proposal.organizationId)
    if (!cfg.projets360Active) return { ok: false, status: 403, error: 'Module Projets 360 désactivé' }
    // Plafond d'analyses de l'instance de démonstration (comme le formulaire) ; le rejet reste possible.
    if (await plafondDemoAtteint(proposal.organizationId)) return { ok: true, validatorRole: role, apply: async () => ({ ok: false, status: 403, error: 'DEMO_CAP' }) }
    return { ok: true, validatorRole: role, apply: (uid, note) => applyProjet360(proposal, cfg.patternsArchiMax, uid, note) }
  }

  // ── Nouvelle analyse (expression de besoins ou analyse historique) : même règle que le projet 360 ──
  if (proposal.type === 'analysis_create') {
    if (proposal.targetType !== 'ORGANISATION' || !(await anchorExistsInOrg('ORGANISATION', proposal.targetId, proposal.organizationId))) {
      return { ok: false, status: 400, error: 'Type d\'ancre non supporté' }
    }
    const role = await getEffectiveRoleForOrg(userId, instanceRole, proposal.organizationId)
    if (!role) return { ok: false, status: 403, error: 'Organisation hors périmètre' }
    if (!canCreateAnalyse({ id: userId, role }, await optionsStructure(proposal.organizationId))) return { ok: false, status: 403, error: 'Validation non autorisée' }
    if (await plafondDemoAtteint(proposal.organizationId)) return { ok: true, validatorRole: role, apply: async () => ({ ok: false, status: 403, error: 'DEMO_CAP' }) }
    return { ok: true, validatorRole: role, apply: (uid, note, sel) => applyNouvelleAnalyse(proposal, sel, uid, note) }
  }

  // ── PSSI : ancre = l'organisation ; RBAC = création d'un référentiel (administrateur), module conformité actif ──
  if (proposal.type === 'pssi') {
    if (proposal.targetType !== 'ORGANISATION' || !(await anchorExistsInOrg('ORGANISATION', proposal.targetId, proposal.organizationId))) {
      return { ok: false, status: 400, error: 'Type d\'ancre non supporté' }
    }
    const role = await getEffectiveRoleForOrg(userId, instanceRole, proposal.organizationId)
    if (!role) return { ok: false, status: 403, error: 'Organisation hors périmètre' }
    if (!peutGererReferentiels(role)) return { ok: false, status: 403, error: 'Validation non autorisée' }
    const cfg = await getOrgConfig(proposal.organizationId)
    if (!cfg.conformiteActive) return { ok: false, status: 403, error: 'Module conformité désactivé' }
    return { ok: true, validatorRole: role, apply: (uid, note, sel) => applyPssi(proposal, sel, usesConformiteEntity(cfg.conformiteNiveau), uid, note) }
  }

  // ── Plan d'action : ancre org-scopée, RBAC = gouvernance de l'organisation ──
  if (proposal.type === 'plan_action') {
    if (!(await anchorExistsInOrg(proposal.targetType, proposal.targetId, proposal.organizationId))) {
      return { ok: false, status: 404, error: 'Origine introuvable' }
    }
    const role = await getEffectiveRoleForOrg(userId, instanceRole, proposal.organizationId)
    if (!role) return { ok: false, status: 403, error: 'Organisation hors périmètre' }
    if (!canManagePlanAction(role)) return { ok: false, status: 403, error: 'Validation non autorisée' }
    return { ok: true, validatorRole: role, apply: (uid, note) => applyPlanAction(proposal, uid, note) }
  }

  // ── Conformité : ancre CONFORMITE (référentiel org), RBAC = gestion conformité ──
  if (proposal.type === 'conformite') {
    if (proposal.targetType !== 'CONFORMITE') return { ok: false, status: 400, error: 'Type d\'ancre non supporté' }
    if (!(await anchorExistsInOrg('CONFORMITE', proposal.targetId, proposal.organizationId))) {
      return { ok: false, status: 404, error: 'Référentiel de conformité introuvable' }
    }
    const role = await getEffectiveRoleForOrg(userId, instanceRole, proposal.organizationId)
    if (!role) return { ok: false, status: 403, error: 'Organisation hors périmètre' }
    if (!canManageOrgConformite(role)) return { ok: false, status: 403, error: 'Validation non autorisée' }
    return { ok: true, validatorRole: role, apply: (uid, note) => applyConformite(proposal, uid, note) }
  }

  return { ok: false, status: 400, error: 'Type de proposition non supporté' }
}

/** Crée le projet 360 proposé (mêmes briques que le formulaire) puis marque la proposition acceptée. */
async function applyProjet360(proposal: ProposalRow, patternsMax: number, userId: string, note?: string): Promise<ApplyResult> {
  const payload = sanitizeProjet360Proposal(proposal.payload, { patternsMax })
  if (!isProjet360ProposalValid(payload)) return { ok: false, error: 'Proposition invalide' }
  // Création non transactionnelle : la proposition est d'abord RÉSERVÉE (acceptation conditionnée au statut lu), puis
  // le projet créé ; un échec de création rend la proposition EN_ATTENTE.
  const { appliedId: _a, ...reservation } = donneesAcceptee('', userId, note)
  void _a
  const { count } = await prisma.mcpProposal.updateMany({ where: enAttente(proposal), data: reservation })
  if (count === 0) throw erreurConflitConcurrent()
  let id: string
  try {
    ({ id } = await creerProjet360(payload, { userId, organizationId: proposal.organizationId }))
  } catch (e) {
    const { count: rendue } = await prisma.mcpProposal.updateMany({
      where: { id: proposal.id, organizationId: proposal.organizationId, statut: 'ACCEPTEE', appliedId: null },
      data: { statut: 'EN_ATTENTE', reviewedById: null, reviewedAt: null, reviewNote: null, acceptation: null },
    })
    await auditLog('MCP_PROPOSAL_REVIEWED', {
      userId, organizationId: proposal.organizationId, targetId: proposal.id, targetType: 'mcp-proposal',
      details: { decision: 'accept_echec_retour_en_attente', type: proposal.type, retourEnAttente: rendue > 0 },
    })
    throw e
  }
  // Rattachement du projet créé, conditionné à la réservation (acceptée par ce relecteur, encore sans objet appliqué).
  await prisma.mcpProposal.updateMany({ where: { id: proposal.id, organizationId: proposal.organizationId, statut: 'ACCEPTEE', appliedId: null }, data: { appliedId: id } })
  return { ok: true, appliedId: id }
}

/** Crée la nouvelle analyse par l'import historique (transaction et reçu d'idempotence), le relecteur en est le créateur. */
async function applyNouvelleAnalyse(proposal: ProposalRow, sel: Selection, userId: string, note?: string): Promise<ApplyResult> {
  let payload
  try { payload = parseAnalysisImportRequest(sel.payload) } catch { return { ok: false, error: 'Proposition d’analyse invalide' } }
  // Marquage dans la transaction de création : une course l'annule entièrement (aucune analyse créée).
  const res = await executeAnalysisImport(payload, {
    organizationId: proposal.organizationId, userId, source: 'MCP',
    avantCommit: (tx, analyseId) => marquerAcceptee(tx, proposal, analyseId, userId, note, sel.acceptation),
  })
  const appliedId = (res as { analyseId: string }).analyseId
  // Rejeu du reçu d'idempotence (aucune transaction n'a tourné) : marquage gardé hors transaction.
  if ((res as { replayed?: boolean }).replayed) await marquerAcceptee(prisma, proposal, appliedId, userId, note, sel.acceptation)
  return { ok: true, appliedId }
}

/** Importe la PSSI : référentiel PSSI, document de la bibliothèque et suivi de conformité (cf. pssi-import.server). */
async function applyPssi(proposal: ProposalRow, sel: Selection, suiviPossible: boolean, userId: string, note?: string): Promise<ApplyResult> {
  const payload = sanitizePssiProposal(sel.payload)
  if (!isPssiProposalValid(payload)) return { ok: false, error: 'Proposition invalide' }
  const res = await importerPssi(payload, { organizationId: proposal.organizationId, userId, proposalId: proposal.id, note, suiviConformite: payload.suivreConformite && suiviPossible, acceptation: sel.acceptation })
  return res.ok ? { ok: true, appliedId: res.referentielId } : { ok: false, error: res.error, status: res.status }
}

/** Applique atomiquement le paquet MCP après l'accord explicite du relecteur. */
async function applyAnalysisImportProposal(proposal: ProposalRow, sel: Selection, analyseId: string, userId: string, note?: string): Promise<ApplyResult> {
  try {
    const payload = parseAnalysisImportRequest(sel.payload)
    await applyAnalysisImportContent(payload, {
      organizationId: proposal.organizationId, userId, analyseId,
      avantCommit: tx => marquerAcceptee(tx, proposal, analyseId, userId, note, sel.acceptation),
    })
    return { ok: true, appliedId: analyseId }
  } catch (e) {
    if (estConflitConcurrent(e)) throw e
    return { ok: false, error: 'Proposition d’import invalide' }
  }
}

/** Champs d'une proposition acceptée (acceptation totale par défaut : proposition unitaire ou lot pris en entier). */
function donneesAcceptee(appliedId: string, userId: string, note?: string, acceptation: AcceptationLot = ACCEPTATION_TOTALE) {
  return { statut: 'ACCEPTEE', reviewedById: userId, reviewedAt: new Date(), appliedId, reviewNote: (note ?? '').slice(0, 2000) || null, ...champsAcceptation(acceptation) }
}

/** Garde de décision : la proposition lue, encore EN_ATTENTE, dans son organisation. */
function enAttente(proposal: Pick<ProposalRow, 'id' | 'organizationId'>) {
  return { id: proposal.id, organizationId: proposal.organizationId, statut: 'EN_ATTENTE' }
}

/**
 * Marque la proposition ACCEPTEE, conditionné au statut lu (dans la transaction de l'application quand il y en a une).
 * Décidée ou expirée entre-temps → `conflit_concurrent`, qui annule la transaction (aucun objet créé).
 */
async function marquerAcceptee(
  db: Pick<Prisma.TransactionClient, 'mcpProposal'>, proposal: Pick<ProposalRow, 'id' | 'organizationId'>,
  appliedId: string, userId: string, note?: string, acceptation: AcceptationLot = ACCEPTATION_TOTALE,
): Promise<void> {
  const { count } = await db.mcpProposal.updateMany({ where: enAttente(proposal), data: donneesAcceptee(appliedId, userId, note, acceptation) })
  if (count === 0) throw erreurConflitConcurrent()
}

/** Applique un enfant d'analyse (risque ou mesure) à l'acceptation. */
async function applyAnalyseChild(proposal: ProposalRow, analyseId: string, userId: string, note?: string): Promise<ApplyResult> {
  if (proposal.type === 'risk') {
    // Ré-assaini à l'acceptation sur l'échelle ACTUELLE de l'organisation (elle a pu changer depuis le dépôt).
    const { nbNiveaux } = await getEffectiveScaleConfig(proposal.organizationId)
    const payload = sanitizeRiskProposal(proposal.payload, nbNiveaux)
    if (!isRiskProposalValid(payload)) return { ok: false, error: 'Proposition invalide' }
    const appliedId = await prisma.$transaction(async tx => {
      const r = await tx.risque.create({ data: riskProposalToCreate(payload, analyseId), select: { id: true, nom: true } })
      // Mesures et plans proposés avec le risque : créés dans la même transaction (plans liés RISQUE_ANALYSE).
      if (payload.mesures?.length) {
        await tx.mesure.createMany({ data: payload.mesures.map(m => ({ analyseId, risqueId: r.id, nom: m.nom, type: m.type, statut: 'A_FAIRE' as const })) })
      }
      for (const pl of payload.plans ?? []) {
        await createAnalyseRiskPlanAction(tx, {
          organizationId: proposal.organizationId, risqueId: r.id, analyseId, titre: pl.titre, porteur: pl.porteur ?? null,
          echeance: pl.echeance ? new Date(pl.echeance) : null, priorite: pl.priorite, createdById: userId, riskLabel: r.nom,
        })
      }
      // L'atelier 5 change hors éditeur : sa révision avance, un éditeur ouvert ne l'écrasera pas (T9).
      await tx.analyse.update({ where: { id: analyseId }, data: { revisionAtelier5: { increment: 1 } } })
      await marquerAcceptee(tx, proposal, r.id, userId, note)
      return r.id
    })
    return { ok: true, appliedId }
  }
  const payload = sanitizeMeasureProposal(proposal.payload)
  if (!isMeasureProposalValid(payload)) return { ok: false, error: 'Proposition invalide' }
  const appliedId = await prisma.$transaction(async tx => {
    const m = await tx.mesure.create({ data: measureProposalToCreate(payload, analyseId), select: { id: true } })
    // L'atelier 5 change hors éditeur : sa révision avance, un éditeur ouvert ne l'écrasera pas (T9).
    await tx.analyse.update({ where: { id: analyseId }, data: { revisionAtelier5: { increment: 1 } } })
    await marquerAcceptee(tx, proposal, m.id, userId, note)
    return m.id
  })
  return { ok: true, appliedId }
}

/** Applique un plan d'action (org-scopé) + son lien polymorphe vers l'ancre. */
async function applyPlanAction(proposal: ProposalRow, userId: string, note?: string): Promise<ApplyResult> {
  const payload = sanitizePlanActionProposal(proposal.payload)
  if (!isPlanActionProposalValid(payload)) return { ok: false, error: 'Proposition invalide' }
  const appliedId = await prisma.$transaction(async tx => {
    const p = await tx.planAction.create({
      data: planActionProposalToCreate(payload, proposal.organizationId, proposal.targetType, proposal.targetId, userId),
      select: { id: true },
    })
    await marquerAcceptee(tx, proposal, p.id, userId, note)
    return p.id
  })
  return { ok: true, appliedId }
}

/** Applique un statut de conformité (par `ref`) aux entrées du référentiel cible. */
async function applyConformite(proposal: ProposalRow, userId: string, note?: string): Promise<ApplyResult> {
  const payload = sanitizeConformiteProposal(proposal.payload)
  if (!isConformiteProposalValid(payload)) return { ok: false, error: 'Proposition invalide' }
  const record = await prisma.conformite.findFirst({
    where: { id: proposal.targetId, organizationId: proposal.organizationId },
    select: { id: true },
  })
  if (!record) return { ok: false, error: 'Référentiel de conformité introuvable' }
  const appliedId = await prisma.$transaction(async tx => {
    // Fusion sous verrou de ligne (audit 2026-09-30, D2).
    await lockConformite(tx, record.id)
    const fresh = await tx.conformite.findUniqueOrThrow({ where: { id: record.id }, select: { entries: true } })
    const next = applyConformiteEntry(sanitizeConformite(fresh.entries), payload.ref, { statut: payload.statut, commentaire: payload.commentaire ?? null })
    await tx.conformite.update({ where: { id: record.id }, data: { entries: next as unknown as Prisma.InputJsonValue } })
    await marquerAcceptee(tx, proposal, record.id, userId, note)
    return record.id
  })
  return { ok: true, appliedId }
}
