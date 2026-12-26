import { NextRequest, NextResponse } from 'next/server'
import { voitTousLesResultats } from '@/lib/acces-resultats'
import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth'
import { prisma } from '@/lib/prisma'
import { Prisma } from '@prisma/client'
import { getAnalyseScope } from '@/lib/org-context.server'
import { getOrgConfig } from '@/lib/org-config.server'
import { type UserRole } from '@/lib/permissions'
import { niveauRisque } from '@/lib/risk-item'
import { summarizeActions } from '@/lib/risk-action'
import { risquesTraites } from '@/lib/plan-action.server'
import { SELECT_AJUSTEMENT_LIEN } from '@/lib/plan-action-ajustement'
import { rollupRisks, rollupByOrg, type RiskLite, type ScopedAction } from '@/lib/grc-rollup'
import { buildHeatGrid } from '@/lib/carto-export'
import { getEffectiveScaleConfigs } from '@/lib/configuration-server'
import { classeurParOrganisation } from '@/lib/risk-scale'
import { isGrcActive, synthetiserProjets360 } from '@/lib/projet360'
import { analyseWhereClause } from '@/lib/permissions'
import type { CartoRisk } from '@/lib/cartographie'
import {
  rollupIncidents, incidentsByOrg,
  rollupControlesComptes, controlesByOrgComptes, rollupControlesParNiveauComptes, synthetiserQuatreNiveaux, type ComptesExecutions,
  rollupAudit, auditByOrg,
  type CockpitIncident, type CockpitConstat,
} from '@/lib/grc-cockpit'
import { applyFilters, parseFilters } from '@/lib/risk-filters'
import { filtrerParEntite } from '@/lib/entites-filtre'
import { syntheseParEntite } from '@/lib/entites-synthese'
import type { EntiteRef } from '@/lib/entites'
import { synthetiserAppetit, cleanAppetitConfig, type RiskAppetitLite } from '@/lib/appetit'
import { evaluerKri, synthetiserKri, type KriSens, type KriStatut } from '@/lib/kri'
import { classifierIncident, estEvalueDora, synthetiserDora, type DoraCriteres, type DoraClasse } from '@/lib/dora'
import { synthetiserUsagesTic } from '@/lib/tier-offers'
import { synthetiserSuiviRegulateur, type ConstatRegulateur } from '@/lib/suivi-regulateur'

export const dynamic = 'force-dynamic'

// GET /api/grc/rollup — cockpit GRC consolidé sur le SOUS-ARBRE de l'organisation
// active (vue direction / groupe). Risque + plan d'action, plus — pour chaque
// module actif — incidents/pertes (LDC), contrôle permanent et audit interne.
export async function GET(req: NextRequest) {
  const session = await getServerSession(authOptions)
  if (!session?.user) return NextResponse.json({ error: 'Non autorisé' }, { status: 401 })
  const userId = (session.user as { id: string }).id
  const userRole = ((session.user as { role?: string }).role ?? 'ANALYSTE') as UserRole

  const scope = await getAnalyseScope(userId, userRole)
  if (!scope.activeOrgId) return NextResponse.json({ active: false, orgs: [] })
  const orgConfig = await getOrgConfig(scope.activeOrgId)
  // Cockpit disponible dès qu'un module GRC est actif (et non seulement le registre).
  if (!isGrcActive(orgConfig)) return NextResponse.json({ active: false, orgs: [] })

  // Modules actifs pour l'organisation focalisée : on ne consolide que ce qui est
  // activé (les toggles se résolvent par organisation au point unique getOrgConfig).
  const withIncidents = orgConfig.incidentsActive
  // Résultats de contrôle et d'audit : lecture globale du dispositif seulement (lib/acces-resultats).
  const voitResultats = voitTousLesResultats(scope.role as UserRole)
  const withControles = orgConfig.controlePermanentActive && voitResultats
  const withAudit = orgConfig.auditInterneActive && voitResultats
  const withKri = orgConfig.kriActive
  const withReglementaire = orgConfig.reglementaireActive

  // Périmètre : sous-arbre visible (SUPER_ADMIN non focalisé = toutes les orgs).
  const orgIds = scope.scope.visibleOrgIds
  const spansAll = scope.scope.isSuperAdmin && orgIds.length === 0
  const orgFilter = spansAll ? {} : { organizationId: { in: orgIds } }

  const [orgs, riskRows, actionRows, incidentRows, controleRows, executionRows, missionRows, constatRows, kriRows, doraRows] = await Promise.all([
    prisma.organization.findMany({
      where: spansAll ? {} : { id: { in: orgIds } },
      select: { id: true, nom: true },
    }),
    prisma.riskItem.findMany({
      where: orgFilter,
      select: {
        id: true, organizationId: true, taxonomieCode: true, processusId: true, entite: true, entiteId: true, statut: true, familleRisqueTic: true, provenance: true,
        graviteInherente: true, vraisemblanceInherente: true, graviteResiduelle: true, vraisemblanceResiduelle: true,
      },
    }),
    prisma.planAction.findMany({
      where: { ...orgFilter, liens: { some: { type: 'RISQUE' } } },
      select: {
        id: true, organizationId: true, statut: true, echeance: true,
        liens: { select: { type: true, targetId: true, ref: true, createdAt: true } }, ajustements: { select: SELECT_AJUSTEMENT_LIEN },
      },
    }).then(rows => rows.map(({ ajustements: _a, ...a }) => ({ ...a, liens: [...risquesTraites({ liens: a.liens, ajustements: _a })].map(targetId => ({ targetId })) }))),
    withIncidents
      ? prisma.incident.findMany({ where: orgFilter, select: { organizationId: true, statut: true, montantBrut: true, recuperations: true, entite: true, entiteId: true } })
      : Promise.resolve([]),
    withControles
      ? prisma.controle.findMany({ where: { ...orgFilter, actif: true }, select: { organizationId: true, niveau: true } })
      : Promise.resolve([]),
    // Exécutions : seulement COMPTÉES par organisation et niveau (évaluées, conformes) — calcul fait par la base.
    withControles
      ? prisma.$queryRaw<{ organizationId: string; niveau: string | null; evaluees: bigint; conformes: bigint }[]>(Prisma.sql`
          SELECT e."organizationId", c.niveau,
                 count(*) FILTER (WHERE e.resultat IN ('CONFORME', 'ANOMALIE')) AS evaluees,
                 count(*) FILTER (WHERE e.resultat = 'CONFORME') AS conformes
          FROM "ControleExecution" e JOIN "Controle" c ON c.id = e."controleId"
          ${spansAll ? Prisma.empty : Prisma.sql`WHERE e."organizationId" IN (${orgIds.length ? Prisma.join(orgIds) : Prisma.sql`NULL`})`}
          GROUP BY e."organizationId", c.niveau`)
      : Promise.resolve([]),
    withAudit
      ? prisma.auditMission.findMany({ where: orgFilter, select: { organizationId: true } })
      : Promise.resolve([]),
    withAudit
      ? prisma.auditConstat.findMany({ where: orgFilter, select: { organizationId: true, criticite: true, statut: true, echeance: true, source: true } })
      : Promise.resolve([]),
    withKri
      ? prisma.kri.findMany({
          where: { ...orgFilter, actif: true },
          select: { organizationId: true, sens: true, seuilAlerte: true, seuilCritique: true, mesures: { orderBy: { dateMesure: 'desc' }, take: 1, select: { valeur: true } } },
        })
      : Promise.resolve([]),
    withReglementaire
      ? prisma.incident.findMany({ where: orgFilter, select: { organizationId: true, doraCriteres: true } })
      : Promise.resolve([]),
  ])

  // Usages de services TIC (registre TIC) : PCI, raccordement au SI, exposition, interconnexion — comptes seulement.
  const usagesTic = withReglementaire
    ? await prisma.tierServiceUsage.findMany({ where: orgFilter, select: { criticite: true, exposeInternet: true, perimetrePci: true, avecSi: true, interconnexion: true } })
    : []

  // Référentiel des entités du périmètre (consolidation des entités) : filtre par entité et synthèse par entité.
  const entiteRows = await prisma.entite.findMany({ where: orgFilter, select: { id: true, nom: true, type: true, alias: true, codeExterne: true, parentId: true, source: true, valideAu: true } })
  const entites: EntiteRef[] = entiteRows.map(e => ({ ...e, alias: Array.isArray(e.alias) ? (e.alias as string[]) : [] }))

  // Filtres partagés avec la cartographie (même définition, cf. lib/risk-filters).
  // Ils s'appliquent aux risques et à leurs actions ; le filtre par entité s'applique aussi aux incidents ; les KPI des
  // autres modules (contrôles, audit, KRI…) restent à l'échelle du périmètre (leur maille n'est pas filtrable ici).
  const { searchParams } = new URL(req.url)
  const filters = parseFilters(searchParams)
  const enriched = riskRows.map(r => ({
    ...r,
    niveauInherent: niveauRisque(r.graviteInherente, r.vraisemblanceInherente),
    niveauResiduel: niveauRisque(r.graviteResiduelle, r.vraisemblanceResiduelle),
  }))
  // Chaque risque est classé avec l'échelle de SA propre organisation ; compteurs et heat map affichés sur celle de l'organisation active.
  const echelleDe = await getEffectiveScaleConfigs([scope.activeOrgId, ...orgs.map(o => o.id)])
  const scaleConfig = echelleDe(scope.activeOrgId)
  const echelles = { classeurDe: classeurParOrganisation(echelleDe), affichage: scaleConfig }
  const kept = applyFilters(enriched, filters, { entites, echelle: scaleConfig, classeurDe: echelles.classeurDe })
  const keptIds = new Set(kept.map(r => r.id))

  const risks: RiskLite[] = kept
  const actions: ScopedAction[] = actionRows
    .filter(a => a.liens.some(l => keptIds.has(l.targetId))) // une action = un compte, quel que soit le nombre de risques
    .map(a => ({ organizationId: a.organizationId, statut: a.statut, echeance: a.echeance }))
  const now = new Date()

  // Normalisation des montants (Prisma Decimal → number) pour la LDC.
  const incidentsRetenus = filters.entiteId ? filtrerParEntite(incidentRows, entites, filters.entiteId, filters.sousEntites !== false) : incidentRows
  const incidents: (CockpitIncident & { entite: string | null; entiteId: string | null })[] = incidentsRetenus.map(i => ({
    entite: i.entite, entiteId: i.entiteId,
    organizationId: i.organizationId,
    statut: i.statut as CockpitIncident['statut'],
    montantBrut: i.montantBrut == null ? null : Number(i.montantBrut),
    recuperations: i.recuperations == null ? null : Number(i.recuperations),
  }))
  const executions: ComptesExecutions[] = executionRows.map(e => ({
    organizationId: e.organizationId, niveau: e.niveau ?? undefined, evaluees: Number(e.evaluees), conformes: Number(e.conformes),
  }))
  const constats: CockpitConstat[] = constatRows.map(c => ({
    organizationId: c.organizationId, criticite: c.criticite, statut: c.statut, echeance: c.echeance,
  }))
  const controlesNiv = controleRows.map(c => ({ organizationId: c.organizationId, niveau: (c as { niveau?: string }).niveau }))

  // Appétit au risque : dépassements calculés sur les risques retenus (post-filtre).
  const appetit = cleanAppetitConfig(orgConfig.appetitRisque)
  const appetitDefini = appetit.seuilGlobal != null || Object.keys(appetit.parCategorie).length > 0
  const appetitRows: (RiskAppetitLite & { organizationId: string })[] = kept.map(r => ({
    organizationId: r.organizationId, taxonomieCode: r.taxonomieCode, niveauResiduel: r.niveauResiduel,
  }))
  const appetitByOrg = new Map<string, number>() // org → nb risques hors appétit
  if (appetitDefini) {
    const grouped = new Map<string, RiskAppetitLite[]>()
    for (const r of appetitRows) {
      const a = grouped.get(r.organizationId) ?? []
      a.push(r); grouped.set(r.organizationId, a)
    }
    for (const [org, rows] of grouped) appetitByOrg.set(org, synthetiserAppetit(rows, appetit).horsAppetit)
  }

  // KRI : statut courant de chaque KRI actif (dernière mesure vs seuils).
  const kriStatuts: { organizationId: string; statut: KriStatut }[] = kriRows.map(k => ({
    organizationId: k.organizationId,
    statut: evaluerKri(k.mesures[0]?.valeur ?? null, { sens: k.sens as KriSens, seuilAlerte: k.seuilAlerte, seuilCritique: k.seuilCritique }),
  }))
  const kriByOrg = new Map<string, number>() // org → nb KRI en alerte (alerte + critique)
  if (withKri) {
    const grouped = new Map<string, KriStatut[]>()
    for (const k of kriStatuts) {
      const a = grouped.get(k.organizationId) ?? []
      a.push(k.statut); grouped.set(k.organizationId, a)
    }
    for (const [org, statuts] of grouped) kriByOrg.set(org, synthetiserKri(statuts.map(statut => ({ statut }))).enAlerte)
  }

  // DORA : incidents TIC évalués majeurs (registre réglementaire).
  const doraByOrg = new Map<string, number>() // org → nb incidents majeurs
  const doraClasses: DoraClasse[] = []
  if (withReglementaire) {
    const grouped = new Map<string, DoraClasse[]>()
    for (const r of doraRows) {
      const criteres = (r.doraCriteres ?? {}) as DoraCriteres
      if (!estEvalueDora(criteres)) continue
      const classe = classifierIncident(criteres).classe
      doraClasses.push(classe)
      const a = grouped.get(r.organizationId) ?? []
      a.push(classe); grouped.set(r.organizationId, a)
    }
    for (const [org, classes] of grouped) doraByOrg.set(org, synthetiserDora(classes).majeurs)
  }

  // Cartes par organisation, fusionnées ensuite sur les lignes du registre.
  const incMap = withIncidents ? incidentsByOrg(incidents) : null
  const ctrlMap = withControles ? controlesByOrgComptes(controleRows, executions) : null
  const audMap = withAudit ? auditByOrg(missionRows, constats, now) : null

  const parOrg = rollupByOrg(orgs, risks, actions, now, echelles).map(o => ({
    ...o,
    ...(incMap ? { incidents: incMap.get(o.orgId) ?? { total: 0, ouverts: 0, perteNette: 0 } } : {}),
    ...(ctrlMap ? { controles: ctrlMap.get(o.orgId) ?? { controles: 0, evaluees: 0, conformes: 0, anomalies: 0, tauxConformite: null } } : {}),
    ...(audMap ? { audit: audMap.get(o.orgId) ?? { missions: 0, constats: 0, critiques: 0, recosEnRetard: 0, tauxResolution: 0 } } : {}),
    ...(appetitDefini ? { horsAppetit: appetitByOrg.get(o.orgId) ?? 0 } : {}),
    ...(withKri ? { kriEnAlerte: kriByOrg.get(o.orgId) ?? 0 } : {}),
    ...(withReglementaire ? { doraMajeurs: doraByOrg.get(o.orgId) ?? 0 } : {}),
  }))

  // Suivi des projets 360 (module Projets 360) : mêmes analyses que l'onglet Projets,
  // bornées au périmètre de lecture de l'utilisateur.
  const projets = orgConfig.projets360Active
    ? synthetiserProjets360((await prisma.analyse.findMany({
        where: { AND: [analyseWhereClause(userId, scope.role, scope.scope)], ...orgFilter, methode: 'PROJET_360', deletedAt: null },
        select: { id: true, nom: true, statut: true, dateEcheance: true, approbations: true, organizationId: true, risques: { select: { niveauRisque: true, niveauResiduel: true, gravite: true, vraisemblance: true, graviteResiduelle: true, vraisemblanceResiduelle: true } } },
        take: 500,
      })), now, echelles.classeurDe)
    : null

  return NextResponse.json({
    active: true,
    orgCount: orgs.length,
    modules: { projets: projets !== null, incidents: withIncidents, controles: withControles, audit: withAudit, appetit: appetitDefini, ras: appetitDefini && orgConfig.appetenceActive, kri: withKri, reglementaire: withReglementaire },
    consolide: {
      risques: { ...rollupRisks(risks, echelles), grid: buildHeatGrid(kept.map((r): CartoRisk => ({
        id: r.id, intitule: '', taxonomieCode: null, processusId: null, processusNom: null, entite: null,
        graviteInherente: r.graviteInherente, vraisemblanceInherente: r.vraisemblanceInherente,
        graviteResiduelle: r.graviteResiduelle, vraisemblanceResiduelle: r.vraisemblanceResiduelle,
      })), 'residual', scaleConfig) },
      actions: summarizeActions(actions, now),
      // Synthèse par entité du référentiel (sous-entités cumulées), sur les risques et incidents retenus.
      ...(entites.length ? { parEntite: syntheseParEntite({
        entites, now, echelles,
        risques: kept,
        actions: actionRows.flatMap(a => a.liens.filter(l => keptIds.has(l.targetId)).map(l => ({ id: a.id, risqueId: l.targetId, statut: a.statut, echeance: a.echeance }))),
        ...(withIncidents ? { incidents } : {}),
      }) } : {}),
      ...(projets ? { projets } : {}),
      ...(withIncidents ? { incidents: rollupIncidents(incidents) } : {}),
      ...(withControles ? { controles: rollupControlesComptes(controleRows, executions) } : {}),
      ...(withAudit ? { audit: rollupAudit(missionRows, constats, now) } : {}),
      // Suivi consolidé des 4 niveaux de contrôle (N1/N2 permanent, N3 audit, N4 externe).
      ...((withControles || withAudit) ? { quatreNiveaux: (() => {
        const parNiv = rollupControlesParNiveauComptes(controlesNiv, executions)
        const constatsSrc = constatRows.map(c => ({ criticite: c.criticite, statut: c.statut, echeance: c.echeance, source: (c as { source?: string }).source ?? 'AUDIT_INTERNE' }))
        return synthetiserQuatreNiveaux({ n1: parNiv.N1, n2: parNiv.N2, constats: constatsSrc }, now)
      })() } : {}),
      ...(appetitDefini ? { appetit: synthetiserAppetit(appetitRows, appetit) } : {}),
      ...(withKri ? { kri: synthetiserKri(kriStatuts.map(k => ({ statut: k.statut }))) } : {}),
      ...(withReglementaire ? { dora: synthetiserDora(doraClasses) } : {}),
      ...(withReglementaire ? { servicesTic: synthetiserUsagesTic(usagesTic) } : {}),
      // Suivi régulateur (constats de source REGULATEUR) : alimente le signal
      // « échéances régulateur dépassées » du verdict de pilotage. Les constats
      // portant une source ne sont chargés qu'avec le module audit ; sinon vide.
      ...(withReglementaire ? { regulateur: synthetiserSuiviRegulateur(
        constatRows.map((c): ConstatRegulateur => ({
          id: '', intitule: '', description: null, recommandation: null,
          criticite: c.criticite, source: (c as { source?: string }).source ?? '',
          statut: c.statut, echeance: c.echeance, responsableAction: null, missionIntitule: null,
        })), now,
      ) } : {}),
    },
    parOrg,
  })
}
