// ─── File de propositions MCP (validation : accepter / rejeter) ───────────────
// L'acceptation applique le RBAC de l'ANCRE (« qui peut agir sur le parent peut
// valider » — une proposition n'élève jamais les droits) :
//  • risk / measure → ancre ANALYSE : édition de l'analyse (rôle EFFECTIF, F01) ; le REJET (qui n'écrit rien dans
//    l'analyse) est aussi ouvert à un RM / RSSI / ADMIN qui peut lire l'analyse (O6, rejeu v2-2 2026-12-16) ;
//  • plan_action    → ancre org-scopée (RISQUE/CONFORMITE/CONTROLE/AUDIT/INCIDENT/
//    ANALYSE) : rôle de gouvernance de l'organisation (comme /plans-actions).
// L'ancre doit exister et être dans l'organisation (sinon 404, sans divulgation).

import { NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { lockConformite } from '@/lib/row-lock.server'
import { canEditAnalyse, canViewAnalyse, resolveAnalyseRole, type UserRole } from '@/lib/permissions'
import { analyseAccessWhere, getEffectiveRoleForOrg } from '@/lib/org-context.server'
import { withAccess } from '@/lib/with-access.server'
import { auditLog, getClientIp } from '@/lib/logger'
import { getOrgConfig, optionsStructure } from '@/lib/org-config.server'
import { getEffectiveScaleConfig } from '@/lib/configuration-server'
import { verifierLien } from '@/lib/plan-action-fiche.server'
import { champsPorteur } from '@/lib/plan-action-porteur.server'
import { createAnalyseRiskPlanAction } from '@/lib/plan-action.server'
import { completerPlan, journaliserComplement, planACompleter } from '@/lib/plan-action-ajustements.server'
import type { PlanActionLienType } from '@/lib/plan-action'
import { isProjet360ProposalValid, sanitizeProjet360Proposal } from '@/lib/mcp/projet360-proposal'
import { creerProjet360, PROJET360_TX_OPTIONS } from '@/lib/projet360-creation.server'
import { plafondDemoAtteint } from '@/lib/analyse-create-guard.server'
import { analyseGelee } from '@/lib/gel-analyse'
import { verrouStatut } from '@/lib/analyse-statut-transition'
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
import {
  ERREUR_DEJA_TRAITEE, TYPES_ENFANT_ANALYSE, STATUT_EN_ATTENTE,
  decisionPropositionAnalysePermise, enregistrerObjetApplique, libererReservationsEchues, peutValiderPropositionOrg, reservationEchue,
} from '@/lib/mcp-proposal-review.server'

export const dynamic = 'force-dynamic'

/** Gel constaté DANS la transaction d'application (accepté entre le contrôle d'accès et l'écriture). */
class AnalyseGeleeEnCours extends Error {}

type ApplyResult = { ok: true; appliedId: string } | { ok: false; error: string; status?: number }
/** Ce que le relecteur accepte : le payload (sélection appliquée pour un LOT) et la décision totale / partielle. */
type Selection = { payload: unknown; acceptation: AcceptationLot; completer?: unknown }
type Gate =
  | { ok: true; validatorRole: UserRole; apply: (userId: string, note: string | undefined, sel: Selection) => Promise<ApplyResult> }
  | { ok: false; status: number; error: string }

// PATCH /api/mcp-proposals/:id — { action: 'accept' | 'reject', note?: string, lignes?: number[] }
// `completer: <planActionId>` (plan_action seulement) : complète l'action existante au lieu d'en créer une.
// `lignes` (LOT seulement) : indices des lignes retenues (cf. lignesDuLot) ; absent = tout le lot.
// Codes stables : 410 `proposition_expiree` (échéance passée), 400 `selection_invalide`.
// Organisation et RBAC résolus par `resolveGate` selon l'ancre de la proposition (rôle d'instance en entrée).
export const PATCH = withAccess({ org: 'none', rateLimit: { bucket: 'mcp-proposals' } }, async (req, { user, params: { id } }) => {
  const userId = user.id
  const instanceRole = user.role

  const body = await req.json().catch(() => ({})) as { action?: string; note?: string; lignes?: unknown; completer?: unknown }
  const action = body.action
  if (action !== 'accept' && action !== 'reject') {
    return NextResponse.json({ error: 'action invalide' }, { status: 400 })
  }

  const proposal = await prisma.mcpProposal.findUnique({ where: { id } })
  // KO-I1 (recette v2 2026-12-16) : une proposition d'une organisation hors périmètre répond EXACTEMENT comme un id
  // inexistant (404, même corps), avant tout autre contrôle : ni son existence, ni son type, ni son état ne fuitent.
  // Enfant d'analyse : périmètre = accès à l'analyse (un partage peut l'ouvrir hors appartenance), contrôlé par resolveGate.
  const introuvable = () => NextResponse.json({ error: 'Proposition introuvable' }, { status: 404 })
  if (!proposal) return introuvable()
  if (!TYPES_ENFANT_ANALYSE.includes(proposal.type) && !(await getEffectiveRoleForOrg(userId, instanceRole, proposal.organizationId))) return introuvable()

  // Contrôle d'accès AVANT tout autre signal : le statut d'une proposition hors périmètre ne doit pas fuiter (409).
  const gate = await resolveGate(proposal, userId, instanceRole, action)
  if (!gate.ok) return gate.status === 404 ? introuvable() : NextResponse.json({ error: gate.error }, { status: gate.status })
  // Réservation abandonnée par une acceptation interrompue (crash) : rendue à la file, puis décidée normalement.
  if (reservationEchue(proposal) && (await libererReservationsEchues(prisma, { id })) > 0) proposal.statut = STATUT_EN_ATTENTE
  // Échéance passée (le cron ne l'a peut-être pas encore marquée) : ni acceptation ni rejet.
  if (estExpiree(proposal, new Date())) return NextResponse.json({ error: 'proposition_expiree' }, { status: 410 })
  // Déjà décidée, ou réservée par une acceptation en cours (EN_COURS récente) : 409.
  if (proposal.statut !== STATUT_EN_ATTENTE || !transitionAutorisee(proposal.statut, action === 'accept' ? 'ACCEPTEE' : 'REJETEE')) {
    return NextResponse.json({ error: ERREUR_DEJA_TRAITEE }, { status: 409 })
  }

  const ip = getClientIp(req)
  const auditDetails = { type: proposal.type, targetType: proposal.targetType, targetId: proposal.targetId }

  if (action === 'reject') {
    // Rejet conditionné au statut lu : acceptée, rejetée ou expirée entre-temps → 409.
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
  // Décision exclusive (MCP-3) : la proposition n'est marquée ACCEPTEE que si elle était encore EN_ATTENTE,
  // dans la transaction d'application ; sinon tout est annulé → 409 conflit_concurrent.
  if (body.lignes !== undefined && body.lignes !== null && natureDuType(proposal.type) !== 'LOT') {
    return NextResponse.json({ error: 'selection_invalide' }, { status: 400 })
  }
  if (body.completer != null && proposal.type !== 'plan_action') return NextResponse.json({ error: 'completer_invalide' }, { status: 400 })
  const sel = appliquerSelection(proposal.type, proposal.payload, body.lignes)
  if (!sel.ok) return NextResponse.json({ error: sel.erreur }, { status: 400 })
  let applied: ApplyResult
  try {
    applied = await gate.apply(userId, body.note, { payload: sel.payload, acceptation: { acceptation: sel.acceptation, lignesAcceptees: sel.lignesAcceptees }, completer: body.completer })
  } catch (e) {
    // Décidée ou expirée entre la lecture et l'écriture : la transaction de création est annulée.
    if (estConflitConcurrent(e)) return NextResponse.json({ error: 'conflit_concurrent' }, { status: 409 })
    // Gel constaté sous verrou dans la transaction d'application (MCP-17).
    if (e instanceof AnalyseGeleeEnCours) return NextResponse.json({ error: 'ANALYSE_GELEE' }, { status: 403 })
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
async function resolveGate(proposal: ProposalRow, userId: string, instanceRole: UserRole, action: 'accept' | 'reject'): Promise<Gate> {
  // ── Enfants d'une ANALYSE (risque, mesure) : RBAC = édition de l'analyse ; rejet aussi ouvert à un valideur lecteur (O6) ──
  if (TYPES_ENFANT_ANALYSE.includes(proposal.type)) {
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
    const editable = canEditAnalyse({ id: userId, role: effRole }, { userId: analyse.userId, accesUtilisateurs: analyse.accesUtilisateurs })
    // O6 (rejeu v2-2 2026-12-16) : le rejet n'écrit rien dans l'analyse → un RM / RSSI / ADMIN qui la LIT peut rejeter ;
    // l'acceptation exige l'édition de l'ancre (et, plus bas, ni gel ni statut figé).
    const lisible = canViewAnalyse({ id: userId, role: effRole }, { userId: analyse.userId, accesUtilisateurs: analyse.accesUtilisateurs, statut: analyse.statut })
    if (!decisionPropositionAnalysePermise(action, effRole, { editable, lisible })) {
      return { ok: false, status: 403, error: 'Édition non autorisée sur l\'analyse cible' }
    }
    // Rejet par un valideur non éditeur : aucune application possible (garde redondante, l'acceptation est déjà refusée).
    if (!editable) return { ok: true, validatorRole: effRole, apply: async () => ({ ok: false, status: 403, error: 'Édition non autorisée sur l\'analyse cible' }) }
    // Gel après acceptation des risques résiduels : aucune écriture dans l'analyse
    // (même garde que la saisie directe) ; le rejet reste possible.
    const orgConfig = await getOrgConfig(analyse.organizationId)
    const gelActive = orgConfig.gelApresAcceptationActive
    if (analyseGelee(analyse.risquesResiduelsStatut, gelActive)) {
      return { ok: true, validatorRole: effRole, apply: async () => ({ ok: false, status: 403, error: 'ANALYSE_GELEE' }) }
    }
    // Statut figé (SOUMIS ; approuvée : APPROUVE, TERMINE / ARCHIVE issue d'une approbation — KO-R1) : même règle que
    // les routes de l'analyse (ADMIN d'instance exempté sur une analyse approuvée) ; le rejet reste possible.
    const motif = verrouStatut(analyse.statut, instanceRole, { approuvee: !!analyse.approuveLe })
    if (motif) return { ok: true, validatorRole: effRole, apply: async () => ({ ok: false, status: 403, error: motif }) }
    return { ok: true, validatorRole: effRole, apply: (uid, note, sel) => proposal.type === 'analysis_import' ? applyAnalysisImportProposal(proposal, sel, analyse.id, gelActive, uid, note) : applyAnalyseChild(proposal, analyse.id, gelActive, uid, note) }
  }

  // ── Projet 360 : ancre = l'organisation ; RBAC = droit de créer une analyse (comme le formulaire) ──
  if (proposal.type === 'projet360') {
    if (proposal.targetType !== 'ORGANISATION' || !(await anchorExistsInOrg('ORGANISATION', proposal.targetId, proposal.organizationId))) {
      return { ok: false, status: 400, error: 'Type d\'ancre non supporté' }
    }
    const role = await getEffectiveRoleForOrg(userId, instanceRole, proposal.organizationId)
    if (!role) return { ok: false, status: 404, error: 'Proposition introuvable' }
    if (!peutValiderPropositionOrg(proposal.type, role, userId, await optionsStructure(proposal.organizationId))) return { ok: false, status: 403, error: 'Validation non autorisée' }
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
    if (!role) return { ok: false, status: 404, error: 'Proposition introuvable' }
    if (!peutValiderPropositionOrg(proposal.type, role, userId, await optionsStructure(proposal.organizationId))) return { ok: false, status: 403, error: 'Validation non autorisée' }
    if (await plafondDemoAtteint(proposal.organizationId)) return { ok: true, validatorRole: role, apply: async () => ({ ok: false, status: 403, error: 'DEMO_CAP' }) }
    return { ok: true, validatorRole: role, apply: (uid, note, sel) => applyNouvelleAnalyse(proposal, sel, uid, note) }
  }

  // ── PSSI : ancre = l'organisation ; RBAC = création d'un référentiel (administrateur), module conformité actif ──
  if (proposal.type === 'pssi') {
    if (proposal.targetType !== 'ORGANISATION' || !(await anchorExistsInOrg('ORGANISATION', proposal.targetId, proposal.organizationId))) {
      return { ok: false, status: 400, error: 'Type d\'ancre non supporté' }
    }
    const role = await getEffectiveRoleForOrg(userId, instanceRole, proposal.organizationId)
    if (!role) return { ok: false, status: 404, error: 'Proposition introuvable' }
    if (!peutValiderPropositionOrg(proposal.type, role, userId, {})) return { ok: false, status: 403, error: 'Validation non autorisée' }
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
    if (!role) return { ok: false, status: 404, error: 'Proposition introuvable' }
    if (!peutValiderPropositionOrg(proposal.type, role, userId, {})) return { ok: false, status: 403, error: 'Validation non autorisée' }
    return { ok: true, validatorRole: role, apply: (uid, note, sel) => applyPlanAction(proposal, { id: uid, role }, note, sel.completer) }
  }

  // ── Conformité : ancre CONFORMITE (référentiel org), RBAC = gestion conformité ──
  if (proposal.type === 'conformite') {
    if (proposal.targetType !== 'CONFORMITE') return { ok: false, status: 400, error: 'Type d\'ancre non supporté' }
    if (!(await anchorExistsInOrg('CONFORMITE', proposal.targetId, proposal.organizationId))) {
      return { ok: false, status: 404, error: 'Référentiel de conformité introuvable' }
    }
    const role = await getEffectiveRoleForOrg(userId, instanceRole, proposal.organizationId)
    if (!role) return { ok: false, status: 404, error: 'Proposition introuvable' }
    if (!peutValiderPropositionOrg(proposal.type, role, userId, {})) return { ok: false, status: 403, error: 'Validation non autorisée' }
    return { ok: true, validatorRole: role, apply: (uid, note) => applyConformite(proposal, uid, note) }
  }

  return { ok: false, status: 400, error: 'Type de proposition non supporté' }
}

/**
 * Crée le projet 360 proposé (mêmes briques que le formulaire) dans la transaction de décision :
 * décision, analyse et peuplement sont validés ou annulés ensemble (aucun doublon possible).
 */
async function applyProjet360(proposal: ProposalRow, patternsMax: number, userId: string, note?: string): Promise<ApplyResult> {
  const payload = sanitizeProjet360Proposal(proposal.payload, { patternsMax })
  if (!isProjet360ProposalValid(payload)) return { ok: false, error: 'Proposition invalide' }
  // Décision et création dans UNE transaction (MCP-3) : décision prise en tête, projet et peuplement validés ou annulés ensemble.
  const appliedId = await appliquerEnTransaction(proposal, userId, note, async tx =>
    (await creerProjet360(payload, { userId, organizationId: proposal.organizationId }, tx)).id, PROJET360_TX_OPTIONS)
  return { ok: true, appliedId }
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
  // importerPssi marque lui-même la proposition ACCEPTEE dans sa transaction, conditionné au statut lu.
  const res = await importerPssi(payload, { organizationId: proposal.organizationId, userId, proposalId: proposal.id, note, suiviConformite: payload.suivreConformite && suiviPossible, acceptation: sel.acceptation })
  return res.ok ? { ok: true, appliedId: res.referentielId } : { ok: false, error: res.error, status: res.status }
}

/**
 * Applique atomiquement le paquet MCP (sélection du relecteur) après son accord explicite : la décision et
 * le gel relu sous verrou (révision de l'atelier 5) sont pris EN TÊTE de la transaction d'import.
 */
async function applyAnalysisImportProposal(proposal: ProposalRow, sel: Selection, analyseId: string, gelActive: boolean, userId: string, note?: string): Promise<ApplyResult> {
  let payload
  try { payload = parseAnalysisImportRequest(sel.payload) } catch { return { ok: false, error: 'Proposition d’import invalide' } }
  try {
    await applyAnalysisImportContent(payload, { organizationId: proposal.organizationId, userId, analyseId }, {
      avantEcriture: async tx => {
        await marquerAcceptee(tx, proposal, analyseId, userId, note, sel.acceptation)
        await avancerRevisionHorsGel(tx, analyseId, gelActive)
      },
    })
    return { ok: true, appliedId: analyseId }
  } catch (e) {
    if (estConflitConcurrent(e) || e instanceof AnalyseGeleeEnCours) throw e
    return { ok: false, error: 'Proposition d’import invalide' }
  }
}

/** Champs d'une proposition acceptée (acceptation totale par défaut : proposition unitaire ou lot pris en entier). */
function donneesAcceptee(appliedId: string | null, userId: string, note?: string, acceptation: AcceptationLot = ACCEPTATION_TOTALE) {
  return { statut: 'ACCEPTEE', reviewedById: userId, reviewedAt: new Date(), appliedId, reviewNote: (note ?? '').slice(0, 2000) || null, ...champsAcceptation(acceptation) }
}

/** Garde de décision : la proposition lue, encore EN_ATTENTE, dans son organisation. */
function enAttente(proposal: Pick<ProposalRow, 'id' | 'organizationId'>) {
  return { id: proposal.id, organizationId: proposal.organizationId, statut: STATUT_EN_ATTENTE }
}

/**
 * Marque la proposition ACCEPTEE, conditionné au statut lu (dans la transaction de l'application, en tête quand c'est
 * possible : la ligne reste verrouillée jusqu'au commit). Décidée ou expirée entre-temps → `conflit_concurrent`, qui
 * annule la transaction (aucun objet créé).
 */
async function marquerAcceptee(
  db: Pick<Prisma.TransactionClient, 'mcpProposal'>, proposal: Pick<ProposalRow, 'id' | 'organizationId'>,
  appliedId: string | null, userId: string, note?: string, acceptation: AcceptationLot = ACCEPTATION_TOTALE,
): Promise<void> {
  const { count } = await db.mcpProposal.updateMany({ where: enAttente(proposal), data: donneesAcceptee(appliedId, userId, note, acceptation) })
  if (count === 0) throw erreurConflitConcurrent()
}

type Tx = Parameters<Parameters<typeof prisma.$transaction>[0]>[0]

/**
 * Applique une proposition dans une transaction : la décision est prise EN TÊTE (mise à jour conditionnelle
 * EN_ATTENTE → ACCEPTEE, ligne verrouillée jusqu'au commit) ; une décision concurrente lève `conflit_concurrent`
 * et annule tout (409). L'objet créé est ensuite tracé.
 */
async function appliquerEnTransaction(
  proposal: ProposalRow, userId: string, note: string | undefined, creer: (tx: Tx) => Promise<string>,
  txOptions?: { timeout: number; maxWait: number },
): Promise<string> {
  return prisma.$transaction(async tx => {
    await marquerAcceptee(tx, proposal, null, userId, note)
    const appliedId = await creer(tx)
    await enregistrerObjetApplique(tx, proposal.id, appliedId)
    return appliedId
  }, txOptions)
}

/**
 * Atelier 5 modifié hors éditeur : sa révision avance (T9) et la ligne de l'analyse reste
 * verrouillée jusqu'à la fin de la transaction. Le gel est relu sous ce verrou (MCP-17) :
 * une acceptation des risques résiduels survenue après le contrôle d'accès annule tout.
 */
async function avancerRevisionHorsGel(tx: Tx, analyseId: string, gelActive: boolean): Promise<void> {
  const a = await tx.analyse.update({ where: { id: analyseId }, data: { revisionAtelier5: { increment: 1 } }, select: { risquesResiduelsStatut: true } })
  if (analyseGelee(a?.risquesResiduelsStatut, gelActive)) throw new AnalyseGeleeEnCours()
}

/** Applique un enfant d'analyse (risque ou mesure) à l'acceptation. */
async function applyAnalyseChild(proposal: ProposalRow, analyseId: string, gelActive: boolean, userId: string, note?: string): Promise<ApplyResult> {
  if (proposal.type === 'risk') {
    // Ré-assaini à l'acceptation sur l'échelle ACTUELLE de l'organisation (elle a pu changer depuis le dépôt).
    const { nbNiveaux } = await getEffectiveScaleConfig(proposal.organizationId)
    const payload = sanitizeRiskProposal(proposal.payload, nbNiveaux)
    if (!isRiskProposalValid(payload)) return { ok: false, error: 'Proposition invalide' }
    const responsables = await Promise.all((payload.plans ?? []).map(pl => champsPorteur(proposal.organizationId, pl.porteur)))
    const appliedId = await appliquerEnTransaction(proposal, userId, note, async tx => {
      await avancerRevisionHorsGel(tx, analyseId, gelActive)
      const r = await tx.risque.create({ data: riskProposalToCreate(payload, analyseId), select: { id: true, nom: true } })
      // Mesures et plans proposés avec le risque : créés dans la même transaction (plans liés RISQUE_ANALYSE).
      if (payload.mesures?.length) {
        await tx.mesure.createMany({ data: payload.mesures.map(m => ({ analyseId, risqueId: r.id, nom: m.nom, type: m.type, statut: 'A_FAIRE' as const })) })
      }
      for (const [i, pl] of (payload.plans ?? []).entries()) {
        await createAnalyseRiskPlanAction(tx, {
          organizationId: proposal.organizationId, risqueId: r.id, analyseId, titre: pl.titre, ...responsables[i],
          echeance: pl.echeance ? new Date(pl.echeance) : null, priorite: pl.priorite, createdById: userId, riskLabel: r.nom,
        })
      }
      return r.id
    })
    return { ok: true, appliedId }
  }
  const payload = sanitizeMeasureProposal(proposal.payload)
  if (!isMeasureProposalValid(payload)) return { ok: false, error: 'Proposition invalide' }
  const appliedId = await appliquerEnTransaction(proposal, userId, note, async tx => {
    await avancerRevisionHorsGel(tx, analyseId, gelActive)
    const m = await tx.mesure.create({ data: measureProposalToCreate(payload, analyseId), select: { id: true } })
    return m.id
  })
  return { ok: true, appliedId }
}

/** Applique un plan d'action (org-scopé) + son lien polymorphe vers l'ancre. */
async function applyPlanAction(proposal: ProposalRow, acteur: { id: string; role: UserRole }, note?: string, planACible?: unknown): Promise<ApplyResult> {
  const userId = acteur.id
  const payload = sanitizePlanActionProposal(proposal.payload)
  if (!isPlanActionProposalValid(payload)) return { ok: false, error: 'Proposition invalide' }
  // Même contrôle que tout rattachement : ancre lisible par le relecteur, analyse non gelée. La proposition reste à traiter sinon.
  const v = await verifierLien(proposal.organizationId, await lienDeLAncre(proposal), acteur)
  if (!v.ok) return v
  const { lien } = v
  if (planACible != null) {
    // Compléter : l'action choisie doit être lue en entier par le relecteur (404 sinon, la proposition reste à traiter).
    const charge = await planACompleter(proposal.organizationId, planACible, acteur)
    if (!charge) return { ok: false, status: 404, error: 'Plan d\'action introuvable' }
    let fait: Awaited<ReturnType<typeof completerPlan>> = null
    const appliedId = await appliquerEnTransaction(proposal, userId, note, async tx => {
      fait = await completerPlan(tx, charge, { intitule: payload.titre, motif: payload.description, echeanceSouhaitee: payload.echeance ? new Date(payload.echeance) : null, lien }, acteur)
      if (!fait) throw erreurConflitConcurrent()
      return charge.plan.id
    })
    if (fait) await journaliserComplement(proposal.organizationId, charge.plan.id, fait, acteur, { source: 'proposition-ia' })
    return { ok: true, appliedId }
  }
  const responsable = await champsPorteur(proposal.organizationId, payload.porteur)
  const appliedId = await appliquerEnTransaction(proposal, userId, note, async tx => {
    const p = await tx.planAction.create({
      data: {
        ...planActionProposalToCreate(payload, proposal.organizationId, lien.type, lien.targetId, userId), ...responsable,
        liens: { create: [{ type: lien.type, targetId: lien.targetId, label: lien.label ?? null }] },
      },
      select: { id: true },
    })
    return p.id
  })
  return { ok: true, appliedId }
}

/** Lien du plan vers l'ancre. CONFORMITE : l'ancre est le suivi, le lien de plan porte le code du référentiel. */
async function lienDeLAncre(proposal: ProposalRow): Promise<{ type: PlanActionLienType; targetId: string }> {
  const type = proposal.targetType as PlanActionLienType
  if (type !== 'CONFORMITE') return { type, targetId: proposal.targetId }
  const suivi = await prisma.conformite.findFirst({ where: { id: proposal.targetId, organizationId: proposal.organizationId }, select: { referentiel: true } })
  return { type, targetId: suivi?.referentiel ?? proposal.targetId }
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
  const appliedId = await appliquerEnTransaction(proposal, userId, note, async tx => {
    // Fusion sous verrou de ligne (audit 2026-09-30, D2).
    await lockConformite(tx, record.id)
    const fresh = await tx.conformite.findUniqueOrThrow({ where: { id: record.id }, select: { entries: true } })
    const next = applyConformiteEntry(sanitizeConformite(fresh.entries), payload.ref, { statut: payload.statut, commentaire: payload.commentaire ?? null })
    await tx.conformite.update({ where: { id: record.id }, data: { entries: next as unknown as Prisma.InputJsonValue } })
    return record.id
  })
  return { ok: true, appliedId }
}
