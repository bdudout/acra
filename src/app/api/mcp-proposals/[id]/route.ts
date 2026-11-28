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
import { canEditAnalyse, resolveAnalyseRole, type UserRole } from '@/lib/permissions'
import { analyseAccessWhere, getEffectiveRoleForOrg } from '@/lib/org-context.server'
import { withAccess } from '@/lib/with-access.server'
import { auditLog, getClientIp } from '@/lib/logger'
import { getOrgConfig, optionsStructure } from '@/lib/org-config.server'
import { getEffectiveScaleConfig } from '@/lib/configuration-server'
import { createAnalyseRiskPlanAction } from '@/lib/plan-action.server'
import { isProjet360ProposalValid, sanitizeProjet360Proposal } from '@/lib/mcp/projet360-proposal'
import { creerProjet360, PROJET360_TX_OPTIONS } from '@/lib/projet360-creation.server'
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
import {
  ERREUR_DEJA_TRAITEE, PropositionDejaTraitee, TYPES_ENFANT_ANALYSE,
  STATUT_EN_ATTENTE, avecReservation, enregistrerObjetApplique, libererReservationsEchues, marquerAccepteeDansTx, marquerRejetee,
  peutValiderPropositionOrg, reservationEchue,
} from '@/lib/mcp-proposal-review.server'

export const dynamic = 'force-dynamic'

/** Gel constaté DANS la transaction d'application (accepté entre le contrôle d'accès et l'écriture). */
class AnalyseGeleeEnCours extends Error {}

type ApplyResult = { ok: true; appliedId: string } | { ok: false; error: string; status?: number }
type Gate =
  | { ok: true; validatorRole: UserRole; apply: (userId: string, note?: string) => Promise<ApplyResult> }
  | { ok: false; status: number; error: string }

// PATCH /api/mcp-proposals/:id — { action: 'accept' | 'reject', note?: string }
// Organisation et RBAC résolus par `resolveGate` selon l'ancre de la proposition (rôle d'instance en entrée).
export const PATCH = withAccess({ org: 'none', rateLimit: { bucket: 'mcp-proposals' } }, async (req, { user, params: { id } }) => {
  const userId = user.id
  const instanceRole = user.role

  const body = await req.json().catch(() => ({})) as { action?: string; note?: string }
  const action = body.action
  if (action !== 'accept' && action !== 'reject') {
    return NextResponse.json({ error: 'action invalide' }, { status: 400 })
  }

  const proposal = await prisma.mcpProposal.findUnique({ where: { id } })
  if (!proposal) return NextResponse.json({ error: 'Proposition introuvable' }, { status: 404 })

  // Contrôle d'accès AVANT tout autre signal : le statut d'une proposition hors périmètre ne doit pas fuiter (409).
  const gate = await resolveGate(proposal, userId, instanceRole)
  if (!gate.ok) return NextResponse.json({ error: gate.error }, { status: gate.status })
  // Réservation abandonnée par une acceptation interrompue (crash) : rendue à la file, puis décidée normalement.
  if (reservationEchue(proposal) && (await libererReservationsEchues(prisma, { id })) > 0) proposal.statut = STATUT_EN_ATTENTE
  if (proposal.statut !== STATUT_EN_ATTENTE) {
    return NextResponse.json({ error: ERREUR_DEJA_TRAITEE }, { status: 409 })
  }

  const ip = getClientIp(req)
  const auditDetails = { type: proposal.type, targetType: proposal.targetType, targetId: proposal.targetId }

  if (action === 'reject') {
    // Rejet conditionnel : une décision concurrente (acceptation ou rejet) l'a peut-être précédé.
    if (!(await marquerRejetee(prisma, id, userId, body.note))) {
      return NextResponse.json({ error: ERREUR_DEJA_TRAITEE }, { status: 409 })
    }
    await auditLog('MCP_PROPOSAL_REVIEWED', {
      userId, userRole: gate.validatorRole, organizationId: proposal.organizationId,
      targetId: id, targetType: 'mcp-proposal', ip, details: { decision: 'reject', ...auditDetails },
    })
    return NextResponse.json({ ok: true, statut: 'REJETEE' })
  }

  // accept : crée l'objet réel (selon le type) + marque la proposition, atomiquement.
  // Décision exclusive (MCP-3) : la proposition n'est marquée ACCEPTEE que si elle était encore
  // EN_ATTENTE, dans la transaction d'application ; sinon tout est annulé → 409.
  let applied: ApplyResult
  try {
    applied = await gate.apply(userId, body.note)
  } catch (e) {
    if (e instanceof PropositionDejaTraitee) return NextResponse.json({ error: ERREUR_DEJA_TRAITEE }, { status: 409 })
    if (e instanceof AnalyseGeleeEnCours) return NextResponse.json({ error: 'ANALYSE_GELEE' }, { status: 403 })
    throw e
  }
  if (!applied.ok) return NextResponse.json({ error: applied.error }, { status: applied.status ?? 422 })

  await auditLog('MCP_PROPOSAL_REVIEWED', {
    userId, userRole: gate.validatorRole, organizationId: proposal.organizationId,
    targetId: id, targetType: 'mcp-proposal', ip, details: { decision: 'accept', ...auditDetails, appliedId: applied.appliedId },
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
    if (!canEditAnalyse({ id: userId, role: effRole }, { userId: analyse.userId, accesUtilisateurs: analyse.accesUtilisateurs })) {
      return { ok: false, status: 403, error: 'Édition non autorisée sur l\'analyse cible' }
    }
    // Gel après acceptation des risques résiduels : aucune écriture dans l'analyse
    // (même garde que la saisie directe) ; le rejet reste possible.
    const orgConfig = await getOrgConfig(analyse.organizationId)
    const gelActive = orgConfig.gelApresAcceptationActive
    if (analyseGelee(analyse.risquesResiduelsStatut, gelActive)) {
      return { ok: true, validatorRole: effRole, apply: async () => ({ ok: false, status: 403, error: 'ANALYSE_GELEE' }) }
    }
    return { ok: true, validatorRole: effRole, apply: (uid, note) => proposal.type === 'analysis_import' ? applyAnalysisImportProposal(proposal, analyse.id, gelActive, uid, note) : applyAnalyseChild(proposal, analyse.id, gelActive, uid, note) }
  }

  // ── Projet 360 : ancre = l'organisation ; RBAC = droit de créer une analyse (comme le formulaire) ──
  if (proposal.type === 'projet360') {
    if (proposal.targetType !== 'ORGANISATION' || !(await anchorExistsInOrg('ORGANISATION', proposal.targetId, proposal.organizationId))) {
      return { ok: false, status: 400, error: 'Type d\'ancre non supporté' }
    }
    const role = await getEffectiveRoleForOrg(userId, instanceRole, proposal.organizationId)
    if (!role) return { ok: false, status: 403, error: 'Organisation hors périmètre' }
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
    if (!role) return { ok: false, status: 403, error: 'Organisation hors périmètre' }
    if (!peutValiderPropositionOrg(proposal.type, role, userId, await optionsStructure(proposal.organizationId))) return { ok: false, status: 403, error: 'Validation non autorisée' }
    if (await plafondDemoAtteint(proposal.organizationId)) return { ok: true, validatorRole: role, apply: async () => ({ ok: false, status: 403, error: 'DEMO_CAP' }) }
    return { ok: true, validatorRole: role, apply: (uid, note) => applyNouvelleAnalyse(proposal, uid, note) }
  }

  // ── PSSI : ancre = l'organisation ; RBAC = création d'un référentiel (administrateur), module conformité actif ──
  if (proposal.type === 'pssi') {
    if (proposal.targetType !== 'ORGANISATION' || !(await anchorExistsInOrg('ORGANISATION', proposal.targetId, proposal.organizationId))) {
      return { ok: false, status: 400, error: 'Type d\'ancre non supporté' }
    }
    const role = await getEffectiveRoleForOrg(userId, instanceRole, proposal.organizationId)
    if (!role) return { ok: false, status: 403, error: 'Organisation hors périmètre' }
    if (!peutValiderPropositionOrg(proposal.type, role, userId, {})) return { ok: false, status: 403, error: 'Validation non autorisée' }
    const cfg = await getOrgConfig(proposal.organizationId)
    if (!cfg.conformiteActive) return { ok: false, status: 403, error: 'Module conformité désactivé' }
    return { ok: true, validatorRole: role, apply: (uid, note) => applyPssi(proposal, usesConformiteEntity(cfg.conformiteNiveau), uid, note) }
  }

  // ── Plan d'action : ancre org-scopée, RBAC = gouvernance de l'organisation ──
  if (proposal.type === 'plan_action') {
    if (!(await anchorExistsInOrg(proposal.targetType, proposal.targetId, proposal.organizationId))) {
      return { ok: false, status: 404, error: 'Origine introuvable' }
    }
    const role = await getEffectiveRoleForOrg(userId, instanceRole, proposal.organizationId)
    if (!role) return { ok: false, status: 403, error: 'Organisation hors périmètre' }
    if (!peutValiderPropositionOrg(proposal.type, role, userId, {})) return { ok: false, status: 403, error: 'Validation non autorisée' }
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
  const appliedId = await appliquerEnTransaction(proposal, userId, note, async tx =>
    (await creerProjet360(payload, { userId, organizationId: proposal.organizationId }, tx)).id, PROJET360_TX_OPTIONS)
  return { ok: true, appliedId }
}

/** Crée la nouvelle analyse par l'import historique (transaction et reçu d'idempotence), le relecteur en est le créateur. */
async function applyNouvelleAnalyse(proposal: ProposalRow, userId: string, note?: string): Promise<ApplyResult> {
  let payload
  try { payload = parseAnalysisImportRequest(proposal.payload) } catch { return { ok: false, error: 'Proposition d’analyse invalide' } }
  const importPayload = payload
  return avecReservation(prisma, proposal.id, userId, note, async () => {
    const res = await executeAnalysisImport(importPayload, { organizationId: proposal.organizationId, userId, source: 'MCP' })
    return { ok: true, appliedId: (res as { analyseId: string }).analyseId }
  })
}

/** Importe la PSSI : référentiel PSSI, document de la bibliothèque et suivi de conformité (cf. pssi-import.server). */
async function applyPssi(proposal: ProposalRow, suiviPossible: boolean, userId: string, note?: string): Promise<ApplyResult> {
  const payload = sanitizePssiProposal(proposal.payload)
  if (!isPssiProposalValid(payload)) return { ok: false, error: 'Proposition invalide' }
  // importerPssi marque lui-même la proposition ACCEPTEE dans sa transaction (finaliser: false).
  return avecReservation(prisma, proposal.id, userId, note, async () => {
    const res = await importerPssi(payload, { organizationId: proposal.organizationId, userId, proposalId: proposal.id, note, suiviConformite: payload.suivreConformite && suiviPossible })
    return res.ok ? { ok: true, appliedId: res.referentielId } : { ok: false, error: res.error, status: res.status }
  }, { finaliser: false })
}

/**
 * Applique atomiquement le paquet MCP après l'accord explicite du relecteur : la décision et le
 * gel relu sous verrou (révision de l'atelier 5) sont pris EN TÊTE de la transaction d'import.
 */
async function applyAnalysisImportProposal(proposal: ProposalRow, analyseId: string, gelActive: boolean, userId: string, note?: string): Promise<ApplyResult> {
  let payload
  try { payload = parseAnalysisImportRequest(proposal.payload) } catch { return { ok: false, error: 'Proposition d’import invalide' } }
  try {
    await applyAnalysisImportContent(payload, { organizationId: proposal.organizationId, userId, analyseId }, {
      avantEcriture: async tx => {
        await marquerAccepteeDansTx(tx, proposal.id, analyseId, userId, note)
        await avancerRevisionHorsGel(tx, analyseId, gelActive)
      },
    })
    return { ok: true, appliedId: analyseId }
  } catch (e) {
    if (e instanceof PropositionDejaTraitee || e instanceof AnalyseGeleeEnCours) throw e
    return { ok: false, error: 'Proposition d’import invalide' }
  }
}

type Tx = Parameters<Parameters<typeof prisma.$transaction>[0]>[0]

/**
 * Applique une proposition dans une transaction : la décision est prise EN TÊTE (mise à jour
 * conditionnelle EN_ATTENTE → ACCEPTEE, ligne verrouillée jusqu'au commit) ; une décision
 * concurrente lève PropositionDejaTraitee et annule tout (409). L'objet créé est ensuite tracé.
 */
async function appliquerEnTransaction(
  proposal: ProposalRow, userId: string, note: string | undefined, creer: (tx: Tx) => Promise<string>,
  txOptions?: { timeout: number; maxWait: number },
): Promise<string> {
  return prisma.$transaction(async tx => {
    await marquerAccepteeDansTx(tx, proposal.id, null, userId, note)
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
    const appliedId = await appliquerEnTransaction(proposal, userId, note, async tx => {
      await avancerRevisionHorsGel(tx, analyseId, gelActive)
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
async function applyPlanAction(proposal: ProposalRow, userId: string, note?: string): Promise<ApplyResult> {
  const payload = sanitizePlanActionProposal(proposal.payload)
  if (!isPlanActionProposalValid(payload)) return { ok: false, error: 'Proposition invalide' }
  const appliedId = await appliquerEnTransaction(proposal, userId, note, async tx => {
    const p = await tx.planAction.create({
      data: planActionProposalToCreate(payload, proposal.organizationId, proposal.targetType, proposal.targetId, userId),
      select: { id: true },
    })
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
