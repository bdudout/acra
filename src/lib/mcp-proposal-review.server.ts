// ─── Validation d'une proposition MCP : décision exclusive et droits du relecteur ───
// MCP-3 : deux acceptations concurrentes ne doivent appliquer la proposition qu'une
// fois. La route de décision (api/mcp-proposals/[id]) passe la proposition par une mise à jour
// CONDITIONNELLE (`statut: EN_ATTENTE`, dans la transaction d'application pour l'acceptation) et
// renvoie 409 si une autre décision l'a précédée ; `enregistrerObjetApplique` renseigne l'objet créé. Une réservation
// laissée par un processus interrompu (crash, OOM) est ÉCHUE au-delà de DELAI_RESERVATION_MS
// (horodatage : `updatedAt`, posé par la réservation) : la file et le PATCH la repassent
// EN_ATTENTE (`libererReservationsEchues`, `reservationEchue`), sans tâche planifiée.
// MCP-4 : `peutValiderPropositionOrg` est la règle RBAC des propositions ancrées à
// l'organisation, partagée par la file (lecture) et l'acceptation.

import type { Prisma } from '@prisma/client'
import { canCreateAnalyse, isAdminRole, peutGererConformite, peutGererPlansAction, peutGererReferentiels, type OptionsStructure, type UserRole } from '@/lib/permissions'

export const STATUT_EN_ATTENTE = 'EN_ATTENTE'
/** Réservée par une acceptation en cours (brique à transaction propre) : hors de la file. */
export const STATUT_EN_COURS = 'EN_COURS'
/** Au-delà, une réservation EN_COURS est réputée abandonnée (transaction d'import : 60 s au plus). */
export const DELAI_RESERVATION_MS = 15 * 60_000
/** Message renvoyé (409) quand une autre décision a déjà été prise. */
export const ERREUR_DEJA_TRAITEE = 'Proposition déjà traitée'
/** Propositions dont l'ancre est une ANALYSE (RBAC : édition de l'analyse, gel). */
export const TYPES_ENFANT_ANALYSE: readonly string[] = ['risk', 'measure', 'analysis_import']

type ProposalDb = { mcpProposal: Pick<Prisma.TransactionClient['mcpProposal'], 'updateMany'> }

const limiteReservation = (maintenant: Date) => new Date(maintenant.getTime() - DELAI_RESERVATION_MS)

/** Réservation EN_COURS plus vieille que le délai (processus d'acceptation interrompu) ? */
export function reservationEchue(p: { statut: string; updatedAt: Date }, maintenant = new Date()): boolean {
  return p.statut === STATUT_EN_COURS && p.updatedAt < limiteReservation(maintenant)
}

/** Repasse EN_ATTENTE les réservations échues du périmètre (une proposition ou une organisation) ; renvoie le nombre libéré. */
export async function libererReservationsEchues(db: ProposalDb, perimetre: { id: string } | { organizationId: string }, maintenant = new Date()): Promise<number> {
  const { count } = await db.mcpProposal.updateMany({
    where: { ...perimetre, statut: STATUT_EN_COURS, updatedAt: { lt: limiteReservation(maintenant) } },
    data: { statut: STATUT_EN_ATTENTE },
  })
  return count
}

/** Renseigne l'objet créé sur une proposition déjà marquée ACCEPTEE dans la même transaction. */
export async function enregistrerObjetApplique(tx: ProposalDb, id: string, appliedId: string): Promise<void> {
  await tx.mcpProposal.updateMany({ where: { id }, data: { appliedId } })
}

/** Le rôle effectif peut-il valider une proposition ancrée à l'organisation (hors enfants d'analyse) ? */
export function peutValiderPropositionOrg(type: string, role: UserRole, userId: string, opts: OptionsStructure): boolean {
  switch (type) {
    case 'projet360':
    case 'analysis_create': return canCreateAnalyse({ id: userId, role }, opts)
    case 'pssi': return peutGererReferentiels(role)
    case 'plan_action': return peutGererPlansAction(role)
    case 'conformite': return peutGererConformite(role)
    default: return false
  }
}

/**
 * Décision sur une proposition ancrée à une ANALYSE (risque, mesure, paquet d'import) — O6, rejeu v2-2 2026-12-16.
 *  • accept : écrit dans l'analyse → droit d'édition de l'ancre (`canEditAnalyse`, rôle effectif) ; le gel et le
 *    statut figé restent contrôlés à l'application ;
 *  • reject : n'écrit rien dans l'analyse → aussi permis à un rôle valideur (RISK_MANAGER, RSSI, ADMIN, SUPER_ADMIN)
 *    qui peut LIRE l'ancre (`canViewAnalyse`, statut compris). Aucun droit d'écriture n'est élargi.
 */
export function decisionPropositionAnalysePermise(action: 'accept' | 'reject', role: UserRole, ctx: { editable: boolean; lisible: boolean }): boolean {
  if (ctx.editable) return true
  if (action === 'accept' || !ctx.lisible) return false
  return isAdminRole(role) || role === 'RISK_MANAGER' || role === 'RSSI'
}
