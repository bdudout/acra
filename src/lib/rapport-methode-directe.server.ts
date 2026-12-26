// ─── Rapport des méthodes à saisie directe — chargement serveur (P4) ────────
// Réunit les critères de l'organisation (échelle + appétit, comme l'écran) et les
// plans d'action liés aux risques de l'analyse (liens RISQUE_ANALYSE, ref = analyse),
// puis délègue la construction au module pur `rapport-methode-directe`.

import { SELECT_LIENS_PLAN } from '@/lib/plan-action-ajustement'
import { plansDeLAnalyse } from '@/lib/plan-action-fiche.server'
import type { UserRole } from '@/lib/permissions'
import { prisma } from '@/lib/prisma'
import { getEffectiveScaleConfig } from '@/lib/configuration-server'
import { getOrgConfig } from '@/lib/org-config.server'
import { buildDirectReport, type DirectReport, type DirectReportInput } from '@/lib/rapport-methode-directe'

/** Construit le rapport d'une analyse déjà chargée (accès vérifié par l'appelant) ; `acteur` : rôle effectif dans son organisation. */
export async function loadDirectReport(analyse: {
  id: string; nom: string; methode: string; organizationId: string | null
  cadrage: DirectReportInput['analyse']['cadrage']
  risques: DirectReportInput['risques']
  mesures: DirectReportInput['mesures']
}, acteur: { id: string; role: UserRole }): Promise<DirectReport> {
  const [scale, orgConfig, plans] = await Promise.all([
    getEffectiveScaleConfig(analyse.organizationId),
    getOrgConfig(analyse.organizationId),
    // Plans d'action : org-scopés ; une analyse sans organisation n'en a pas.
    analyse.organizationId
      ? prisma.planAction.findMany({
          where: { organizationId: analyse.organizationId, liens: { some: { type: 'RISQUE_ANALYSE', ref: analyse.id } } },
          orderBy: [{ echeance: 'asc' }, { createdAt: 'asc' }],
          select: {
            id: true, titre: true, statut: true, priorite: true, echeance: true, porteur: true,
            ...SELECT_LIENS_PLAN,
          },
        })
      : Promise.resolve([]),
  ])
  return buildDirectReport({
    analyse: { nom: analyse.nom, methode: analyse.methode, cadrage: analyse.cadrage },
    risques: analyse.risques,
    mesures: analyse.mesures,
    plans: (analyse.organizationId ? await plansDeLAnalyse(analyse.organizationId, plans, analyse.id, acteur) : []).map(p => ({ titre: p.titre, statut: p.statut, priorite: p.priorite, echeance: p.echeance, porteur: p.porteur, risqueIds: p.liens.map(l => l.targetId) })),
  }, { scale, appetit: orgConfig.appetitRisque })
}
