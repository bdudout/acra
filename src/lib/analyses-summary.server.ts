// ─── Indicateurs de risque de la liste des analyses (agrégats SQL) ──────────
// Audit 2026-09-30 (T13) : la liste des analyses chargeait TOUS les risques et
// TOUTES les mesures de chaque analyse visible pour calculer 4 indicateurs dans le
// navigateur (coût et charge utile proportionnels au volume total). Les mêmes
// indicateurs sont calculés en base par agrégats, quel que soit le volume.

import { prisma } from '@/lib/prisma'
import { getClasseurs } from '@/lib/configuration-server'
import { type NiveauDeRisque } from '@/lib/risk-scale'

/** Indicateurs affichés sur une carte d'analyse. */
export interface AnalyseRiskSummary {
  /** Niveau de risque maximal (0 si aucun risque). */
  maxRisk: number
  /** Palier le plus élevé des risques de l'analyse, sur l'échelle de son organisation ; null si aucun risque. */
  pire: NiveauDeRisque | null
  /** Risques au palier le plus haut (« Critique » par défaut). */
  critiques: number
  /** Risques dont la stratégie est « réduire ». */
  reduire: number
  /** Mesures de priorité 1 encore « à faire ». */
  p1AFaire: number
}

export const EMPTY_RISK_SUMMARY: AnalyseRiskSummary = { maxRisk: 0, pire: null, critiques: 0, reduire: 0, p1AFaire: 0 }

/** Ajoute `riskSummary` à chaque analyse (requêtes groupées, indépendamment du nombre de risques). */
export async function withRiskSummary<T extends { id: string; organizationId?: string | null }>(analyses: T[]): Promise<(T & { riskSummary: AnalyseRiskSummary })[]> {
  const ids = analyses.map(a => a.id)
  if (ids.length === 0) return []
  const [cotes, classeurDe, reduire, p1] = await Promise.all([
    // Un groupe par cotation distincte (gravité × vraisemblance), pas une ligne par risque.
    prisma.risque.groupBy({ by: ['analyseId', 'niveauRisque', 'gravite', 'vraisemblance'], where: { analyseId: { in: ids } }, _count: { _all: true } }),
    getClasseurs(analyses.map(a => a.organizationId)),
    prisma.risque.groupBy({ by: ['analyseId'], where: { analyseId: { in: ids }, strategie: 'REDUIRE' }, _count: { _all: true } }),
    prisma.mesure.groupBy({ by: ['analyseId'], where: { analyseId: { in: ids }, priorite: 1, statut: 'A_FAIRE' }, _count: { _all: true } }),
  ])
  const byId = new Map<string, AnalyseRiskSummary>(ids.map(id => [id, { ...EMPTY_RISK_SUMMARY }]))
  const orgDe = new Map(analyses.map(a => [a.id, a.organizationId]))
  for (const c of cotes) {
    const s = byId.get(c.analyseId)!
    const niveau = classeurDe(orgDe.get(c.analyseId))({ score: c.niveauRisque, gravite: c.gravite, vraisemblance: c.vraisemblance })
    s.maxRisk = Math.max(s.maxRisk, c.niveauRisque)
    if (niveau && niveau.rang > (s.pire?.rang ?? 0)) s.pire = niveau
    if (niveau?.tier === 'critique') s.critiques += c._count._all
  }
  for (const r of reduire) byId.get(r.analyseId)!.reduire = r._count._all
  for (const r of p1) byId.get(r.analyseId)!.p1AFaire = r._count._all
  return analyses.map(a => ({ ...a, riskSummary: byId.get(a.id)! }))
}
