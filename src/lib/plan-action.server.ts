// ─── Plan d'action unifié — accès serveur pour le rattachement RISQUE ─────────
// Le registre de risques (M2) ne stocke plus ses actions dans une table dédiée :
// une action de traitement d'un risque EST un PlanAction porteur d'un lien
// RISQUE (targetId = riskItemId). Ces helpers concentrent le join de lien pour
// tous les consommateurs (API risk-items, exécutions de contrôle, roll-ups GRC)
// afin de ne pas disperser la logique polymorphe.

import type { PrismaClient, Prisma } from '@prisma/client'
import { prisma } from './prisma'
import { type RiskActionStatut, type ActionPriorite } from './risk-action'

// Accepte le client Prisma global OU un client transactionnel ($transaction).
type Db = PrismaClient | Prisma.TransactionClient

const RISQUE = 'RISQUE'
// Risque d'ANALYSE (méthodes à saisie directe ISO 27005 / 31000) : targetId =
// Risque.id, ref = analyseId (lien profond vers l'atelier). Distinct de RISQUE
// (registre d'organisation) pour ne pas mélanger les deux origines.
const RISQUE_ANALYSE = 'RISQUE_ANALYSE'

/** Arguments de création d'un plan d'action rattaché à un risque (org + risque + champs de l'action). */
export interface CreateRiskActionArgs {
  organizationId: string
  riskItemId: string
  titre: string
  description?: string | null
  porteur?: string | null
  echeance?: Date | null
  statut?: RiskActionStatut
  priorite?: ActionPriorite
  createdById?: string | null
  riskLabel?: string | null
}

/** Crée un PlanAction rattaché à un risque (lien RISQUE). Utilisable en transaction. */
export function createRiskLinkedPlanAction(db: Db, a: CreateRiskActionArgs) {
  return db.planAction.create({
    data: {
      organizationId: a.organizationId,
      titre: a.titre,
      description: a.description ?? null,
      porteur: a.porteur ?? null,
      echeance: a.echeance ?? null,
      statut: a.statut ?? 'A_FAIRE',
      priorite: a.priorite ?? 'MAJEUR',
      createdById: a.createdById ?? null,
      liens: { create: [{ type: RISQUE, targetId: a.riskItemId, label: a.riskLabel ?? null }] },
    },
    include: { liens: true },
  })
}

/** Where Prisma ciblant les PlanAction rattachés à un risque donné d'une org. */
export function riskActionWhere(organizationId: string, riskItemId: string): Prisma.PlanActionWhereInput {
  return { organizationId, liens: { some: { type: RISQUE, targetId: riskItemId } } }
}

/** Charge les PlanAction rattachés à un risque, triés (échéance puis création). */
export function findRiskLinkedPlanActions(db: Db, organizationId: string, riskItemId: string) {
  return db.planAction.findMany({
    where: riskActionWhere(organizationId, riskItemId),
    orderBy: [{ echeance: 'asc' }, { createdAt: 'asc' }],
  })
}

// ─── Plans d'action rattachés à un risque d'ANALYSE (RISQUE_ANALYSE) ──────────

/** Arguments de création d'un plan d'action rattaché à un risque d'analyse. */
export interface CreateAnalyseRiskActionArgs {
  organizationId: string
  /** Risque d'analyse ciblé (Risque.id) — porté par targetId du lien. */
  risqueId: string
  /** Analyse parente — portée par `ref` du lien (pour le lien profond vers l'atelier). */
  analyseId: string
  titre: string
  description?: string | null
  porteur?: string | null
  entite?: string | null
  echeance?: Date | null
  statut?: RiskActionStatut
  priorite?: ActionPriorite
  createdById?: string | null
  riskLabel?: string | null
}

/** Crée un PlanAction rattaché à un risque d'analyse (lien RISQUE_ANALYSE). */
export function createAnalyseRiskPlanAction(db: Db, a: CreateAnalyseRiskActionArgs) {
  return db.planAction.create({
    data: {
      organizationId: a.organizationId,
      titre: a.titre,
      description: a.description ?? null,
      porteur: a.porteur ?? null,
      entite: a.entite ?? null,
      echeance: a.echeance ?? null,
      statut: a.statut ?? 'A_FAIRE',
      priorite: a.priorite ?? 'MAJEUR',
      createdById: a.createdById ?? null,
      liens: { create: [{ type: RISQUE_ANALYSE, targetId: a.risqueId, ref: a.analyseId, label: a.riskLabel ?? null }] },
    },
    include: { liens: true },
  })
}

/** Where Prisma ciblant les PlanAction rattachés à un risque d'analyse donné. */
export function analyseRiskActionWhere(organizationId: string, risqueId: string): Prisma.PlanActionWhereInput {
  return { organizationId, liens: { some: { type: RISQUE_ANALYSE, targetId: risqueId } } }
}

/** Charge les PlanAction rattachés à un risque d'analyse, triés (échéance puis création). */
export function findAnalyseRiskPlanActions(db: Db, organizationId: string, risqueId: string) {
  return db.planAction.findMany({
    where: analyseRiskActionWhere(organizationId, risqueId),
    orderBy: [{ echeance: 'asc' }, { createdAt: 'asc' }],
  })
}

/**
 * Regroupe, pour une org, les actions (statut/échéance) par riskItemId (lien
 * RISQUE). Sert à calculer la synthèse d'avancement par risque du registre en
 * une seule requête, sans relation directe RiskItem → action.
 */
export async function riskActionsByRiskItem(
  db: Db,
  organizationId: string,
): Promise<Map<string, { statut: string; echeance: Date | null }[]>> {
  const rows = await db.planAction.findMany({
    where: { organizationId, liens: { some: { type: RISQUE } } },
    select: { statut: true, echeance: true, liens: { where: { type: RISQUE }, select: { targetId: true } } },
  })
  const map = new Map<string, { statut: string; echeance: Date | null }[]>()
  for (const r of rows) {
    // Une action complétée peut traiter plusieurs risques : elle compte dans l'avancement de chacun.
    for (const riskItemId of new Set(r.liens.map(l => l.targetId))) {
      const arr = map.get(riskItemId) ?? []
      arr.push({ statut: r.statut, echeance: r.echeance })
      map.set(riskItemId, arr)
    }
  }
  return map
}

// ─── Plans d'action rattachés à un point de référentiel (lien CONFORMITE) ─────
// targetId = code du référentiel, ref = référence du point. Même objet que les
// actions créées depuis la conformité : un écart de maturité et un écart de
// conformité sur le même point partagent donc leurs actions (anti-doublon commun).
const CONFORMITE = 'CONFORMITE'

/** Action OUVERTE (statut ≠ FAIT) déjà rattachée à ce point de référentiel, ou null. */
export function findOpenConformiteAction(db: Db, organizationId: string, referentiel: string, ref: string) {
  return db.planAction.findFirst({
    where: { organizationId, statut: { not: 'FAIT' }, liens: { some: { type: CONFORMITE, targetId: referentiel, ref } } },
    select: { id: true, titre: true, statut: true },
  })
}

/** Crée un PlanAction rattaché à un point de référentiel (lien CONFORMITE). Utilisable en transaction. */
export function createConformitePlanAction(db: Db, a: {
  organizationId: string; referentiel: string; ref: string; label: string
  titre: string; description?: string | null; porteur?: string | null; createdById?: string | null
}) {
  return db.planAction.create({
    data: {
      organizationId: a.organizationId,
      titre: a.titre,
      description: a.description ?? null,
      porteur: a.porteur ?? null,
      statut: 'A_FAIRE',
      priorite: 'MAJEUR',
      createdById: a.createdById ?? null,
      liens: { create: [{ type: CONFORMITE, targetId: a.referentiel, ref: a.ref, label: a.label }] },
    },
    select: { id: true, titre: true, statut: true },
  })
}
