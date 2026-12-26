// ─── Origines d'un plan d'action : règle UNIQUE de lecture ───────────────────
// Un plan peut répondre à plusieurs objets (liens polymorphes). Ce module dit, pour un utilisateur, quels objets liés il
// peut lire, et les nomme (libellé, lien profond, origine métier). Consommé par la liste (action-items.server), la fiche,
// les suggestions et les ajustements : une origine illisible n'est jamais nommée (docs/specs/plan-action-unique.md, R7).
// Mêmes règles que les écrans des objets : analyses (analyseWhereClause), conformité (peutLireConformite), audit et
// contrôle (acces-resultats), registre et incidents (module actif). Objets lus par identifiant ET organisation, sans N+1.
import { prisma } from './prisma'
import { liensNatifs, planLisible } from './plan-action-ajustement'
import type { ActionOrigine } from './action-items'
import type { CorrespondanceMesActions, IdentiteUtilisateur } from './mes-actions'
import { analysePlansWhereClause, voitPlansAnalysesPrivees } from './plans-visibilite'
import { analyseWhereClause, hasGlobalReadDispositif, isAdminRole, peutLireConformite, type OrgScopeContext, type UserRole } from './permissions'
import { accesResultats } from './acces-resultats.server'
import type { AccesResultats } from './acces-resultats'

export interface ModulesPlans {
  incidentsActive: boolean
  controlePermanentActive: boolean
  auditInterneActive: boolean
  registreRisquesActive: boolean
  conformiteActive: boolean
  /** Module Stratégie (lot S2) : charge les axes rattachés ; absent = non chargé (ex. contrôle d'existence d'une source). */
  strategieActive?: boolean
  /**
   * Arbitrage 1.0.6 : plans des analyses privées visibles en lecture seule par la 2ᵉ ligne (orgConfig
   * `plansPrivesSecondeLigneActive`, lib/plans-visibilite) ; absent = privés (défaut).
   */
  plansPrivesSecondeLigneActive?: boolean
}

export interface AccesPlans {
  userId: string; role: UserRole; scope: OrgScopeContext
  /** Rapprochement du porteur (option golden `mesActions.correspondance` de l'organisation) ; défaut NOM_OU_EMAIL. */
  correspondance?: CorrespondanceMesActions
  /**
   * « Mes actions » : un constat (incident, anomalie, mesure) couvert par l'action d'une AUTRE personne garde sa ligne
   * pour cette identité, avec un renvoi vers l'action (`couvertePar`). Absent : une action, une ligne.
   */
  mien?: IdentiteUtilisateur
}

/** Ce que l'utilisateur lit dans l'organisation, chargé une fois. */
export interface LecturePlans {
  orgId: string; mod: ModulesPlans; access: AccesPlans
  /** Analyses lisibles. */
  analyseIdsLisibles: string[]
  /** Analyses dont les plans sont listés : lisibles + privées ouvertes à la 2ᵉ ligne par l'option. */
  analyseIds: string[]
  acces: AccesResultats
}

export async function chargerLecturePlans(orgId: string, mod: ModulesPlans, access: AccesPlans): Promise<LecturePlans> {
  // Les analyses ont un contrôle d'accès plus fin que l'organisation : un
  // analyste ne doit pas découvrir les mesures d'une analyse privée via /actions.
  const accessibles = await prisma.analyse.findMany({
    where: { ...analyseWhereClause(access.userId, access.role, access.scope), organizationId: orgId },
    select: { id: true },
  })
  const analyseIdsLisibles = accessibles.map(a => a.id)
  // Arbitrage 1.0.6 : avec l'option de l'organisation, la 2ᵉ ligne liste aussi les plans des analyses privées de
  // l'organisation (lib/plans-visibilite), sans lien vers ces analyses : lecture seule, aucune écriture ouverte.
  const analyseIds = voitPlansAnalysesPrivees(access.role, mod)
    ? (await prisma.analyse.findMany({
        where: { ...analysePlansWhereClause(access.userId, access.role, access.scope, mod), organizationId: orgId },
        select: { id: true },
      })).map(a => a.id)
    : analyseIdsLisibles
  // Résultats d'audit et de contrôle : même visibilité que les écrans /audit et /controles (lib/acces-resultats) — la
  // 1re ligne et la lecture seule ne voient que les constats de leurs missions ou dont l'action leur revient, et les
  // anomalies des contrôles dont elles sont responsables. Les rôles à lecture globale du dispositif voient tout.
  const acces = mod.auditInterneActive || mod.controlePermanentActive
    ? await accesResultats(access.userId, access.role)
    : { tout: true, concerne: () => true }
  return { orgId, mod, access, analyseIdsLisibles, analyseIds, acces }
}

export interface LienPlan { type: string; targetId: string; ref?: string | null; label?: string | null }
export const cleLien = (l: LienPlan) => `${l.type}|${l.targetId}|${l.ref ?? ''}`

/** Origine lisible. `nommee: false` : le plan est visible, mais l'objet ne l'est pas (option 2ᵉ ligne) — ni nom, ni lien. */
export interface OrigineLue { origine: Exclude<ActionOrigine, 'orpheline'>; libelle: string; lien: string | null; nommee: boolean; existe: boolean }

const e = encodeURIComponent

/** Origines LISIBLES parmi ces liens, par clé (`cleLien`) ; un lien absent du résultat ne doit être ni nommé ni compté. */
export async function lireOrigines(ctx: LecturePlans, liens: readonly LienPlan[]): Promise<Map<string, OrigineLue>> {
  const { orgId, mod, access, acces } = ctx
  const de = (type: string) => liens.filter(l => l.type === type)
  const ids = (type: string) => [...new Set(de(type).map(l => l.targetId))]
  const refs = (type: string) => [...new Set(de(type).map(l => l.ref).filter((r): r is string => !!r))]
  const enOrg = (l: string[]) => ({ organizationId: orgId, id: { in: l } })
  const lisibles = new Set(ctx.analyseIdsLisibles)
  const listees = new Set(ctx.analyseIds)
  const si = <T,>(condition: unknown, requete: () => Promise<T[]>): Promise<T[]> => (condition ? requete() : Promise.resolve([]))
  const [risqueIds, risqueAnalyseIds, incidentIds, auditIds, controleIds, analyseIds] =
    [ids('RISQUE'), ids('RISQUE_ANALYSE'), ids('INCIDENT'), ids('AUDIT'), ids('CONTROLE'), ids('ANALYSE').filter(id => lisibles.has(id))]
  const [execIds, mesureIds] = [refs('CONTROLE'), analyseIds.length ? refs('ANALYSE') : []]

  const [risques, risquesAnalyse, incidents, missions, constats, controles, executions, analyses, mesures] = await Promise.all([
    si(mod.registreRisquesActive && risqueIds.length, () => prisma.riskItem.findMany({ where: enOrg(risqueIds), select: { id: true, intitule: true } })),
    si(risqueAnalyseIds.length && lisibles.size, () => prisma.risque.findMany({ where: { id: { in: risqueAnalyseIds }, analyseId: { in: ctx.analyseIdsLisibles } }, select: { id: true, nom: true, analyseId: true } })),
    si(mod.incidentsActive && incidentIds.length, () => prisma.incident.findMany({ where: enOrg(incidentIds), select: { id: true, intitule: true } })),
    si(mod.auditInterneActive && auditIds.length, () => prisma.auditMission.findMany({ where: enOrg(auditIds), select: { id: true, intitule: true, responsable: true } })),
    si(mod.auditInterneActive && auditIds.length, () => prisma.auditConstat.findMany({ where: enOrg(auditIds), select: { id: true, intitule: true, source: true, missionId: true, responsableAction: true, mission: { select: { responsable: true } } } })),
    si(mod.controlePermanentActive && controleIds.length, () => prisma.controle.findMany({ where: enOrg(controleIds), select: { id: true, intitule: true, responsable: true } })),
    si(mod.controlePermanentActive && execIds.length, () => prisma.controleExecution.findMany({ where: enOrg(execIds), select: { id: true, controleId: true } })),
    si(analyseIds.length, () => prisma.analyse.findMany({ where: enOrg(analyseIds), select: { id: true, nom: true } })),
    si(mesureIds.length, () => prisma.mesure.findMany({ where: { id: { in: mesureIds }, analyseId: { in: analyseIds } }, select: { id: true, nom: true, analyseId: true } })),
  ])
  const index = <T extends { id: string }>(l: T[] | undefined) => new Map((l ?? []).map(x => [x.id, x]))
  const iRisque = index(risques), iRisqueA = index(risquesAnalyse), iIncident = index(incidents), iMission = index(missions)
  const iConstat = index(constats), iControle = index(controles), iExec = index(executions), iAnalyse = index(analyses), iMesure = index(mesures)

  const out = new Map<string, OrigineLue>()
  for (const l of liens) {
    const cle = cleLien(l)
    if (out.has(cle)) continue
    const stocke = l.label?.trim() ?? ''
    const poser = (origine: OrigineLue['origine'], libelle: string | null | undefined, lien: string | null, o: { nommee?: boolean; existe?: boolean } = {}) =>
      out.set(cle, { origine, libelle: libelle?.trim() ?? '', lien, nommee: o.nommee ?? true, existe: o.existe ?? true })
    switch (l.type) {
      case 'RISQUE': {
        if (!mod.registreRisquesActive) break
        const r = iRisque.get(l.targetId)
        poser('risque', r?.intitule ?? stocke, `/registre?item=${e(l.targetId)}`, { existe: !!r })
        break
      }
      case 'RISQUE_ANALYSE': {
        if (!l.ref || !listees.has(l.ref)) break
        if (!lisibles.has(l.ref)) { poser('risque', '', null, { nommee: false }); break }
        const r = iRisqueA.get(l.targetId)
        const bon = r?.analyseId === l.ref
        poser('risque', bon ? r?.nom : stocke, `/analyses/${e(l.ref)}/atelier/1`, { existe: bon })
        break
      }
      case 'ANALYSE': {
        if (!listees.has(l.targetId)) break
        if (!lisibles.has(l.targetId)) { poser('risque', '', null, { nommee: false }); break }
        const m = l.ref ? iMesure.get(l.ref) : undefined
        const mesure = m?.analyseId === l.targetId ? m : undefined
        poser('risque', mesure?.nom ?? iAnalyse.get(l.targetId)?.nom ?? stocke,
          mesure ? `/analyses/${e(l.targetId)}/atelier/5?tab=mesures#mesure-${e(mesure.id)}` : `/analyses/${e(l.targetId)}`, { existe: !l.ref || !!mesure })
        break
      }
      case 'CONFORMITE':
        if (!mod.conformiteActive || !peutLireConformite(access.role)) break
        poser('conformite', stocke || [l.targetId, l.ref].filter(Boolean).join(' '), `/conformite/socle?ref=${e(l.targetId)}${l.ref ? `&ctrl=${e(l.ref)}` : ''}`)
        break
      case 'INCIDENT': {
        const i = iIncident.get(l.targetId)
        if (i) poser('incident', i.intitule, `/incidents?incident=${e(i.id)}`)
        break
      }
      case 'AUDIT': {
        const mi = iMission.get(l.targetId), c = iConstat.get(l.targetId)
        if (mi && (acces.tout || acces.concerne(mi.responsable))) poser('audit', mi.intitule, `/audit?mission=${e(mi.id)}`)
        else if (c && (acces.tout || acces.concerne(c.mission?.responsable) || acces.concerne(c.responsableAction))) {
          poser(c.source === 'REGULATEUR' ? 'regulateur' : 'audit', c.intitule, `/audit?mission=${e(c.missionId)}`)
        }
        break
      }
      case 'CONTROLE': {
        const c = iControle.get(l.targetId)
        if (c && (acces.tout || acces.concerne(c.responsable))) {
          poser('controle', c.intitule, `/controles?controle=${e(c.id)}`, { existe: !l.ref || iExec.get(l.ref)?.controleId === c.id })
        }
        break
      }
      // Tests de résilience et préconisations : le plan est listé pour tous, l'objet n'est nommé qu'aux rôles qui l'ouvrent.
      case 'TEST_RESILIENCE':
      case 'PRECONISATION': {
        const nommee = hasGlobalReadDispositif(access.role)
        const lien = l.type === 'TEST_RESILIENCE' ? `/reglementaire/tests-resilience?test=${e(l.targetId)}` : `/controles/questionnaires?preconisation=${e(l.targetId)}`
        poser(l.type === 'TEST_RESILIENCE' ? 'resilience' : 'preconisation', nommee ? stocke : '', nommee ? lien : null, { nommee })
        break
      }
    }
  }
  return out
}

/**
 * Parmi ces liens, ceux dont l'objet EXISTE mais n'est pas ouvert à cette personne (un lien vers un objet supprimé, ou
 * dont le module est éteint pour tous, n'est réservé à personne). Bloque le retrait du lien et la suppression de l'action.
 */
export async function liensReserves<L extends LienPlan>(ctx: LecturePlans, liens: readonly L[], origines: ReadonlyMap<string, OrigineLue>): Promise<L[]> {
  const fermes = liens.filter(l => !origines.get(cleLien(l))?.nommee)
  if (!fermes.length) return []
  const analyseDe = (l: L) => (l.type === 'RISQUE_ANALYSE' ? l.ref : l.type === 'ANALYSE' ? l.targetId : null)
  const analyses = new Set((await prisma.analyse.findMany({
    where: { organizationId: ctx.orgId, deletedAt: null, id: { in: fermes.map(analyseDe).filter((x): x is string => !!x) } }, select: { id: true },
  })).map(a => a.id))
  const enOrg = (l: L) => ({ where: { organizationId: ctx.orgId, id: l.targetId } })
  const reserves: L[] = []
  for (const l of fermes) {
    const a = analyseDe(l)
    if (a ? analyses.has(a)
      : l.type === 'CONFORMITE' ? ctx.mod.conformiteActive
      : l.type === 'AUDIT' ? ctx.mod.auditInterneActive && ((await prisma.auditConstat.count(enOrg(l))) > 0 || (await prisma.auditMission.count(enOrg(l))) > 0)
      : l.type === 'CONTROLE' ? ctx.mod.controlePermanentActive && (await prisma.controle.count(enOrg(l))) > 0
      : l.type === 'TEST_RESILIENCE' ? (await prisma.testResilience.count(enOrg(l))) > 0
      : l.type === 'PRECONISATION' && (await prisma.preconisation.count(enOrg(l))) > 0) reserves.push(l)
  }
  return reserves
}

type PlanLu = { id: string; liens?: readonly (LienPlan & { createdAt?: Date })[] | null; ajustements?: Parameters<typeof planLisible>[0]['ajustements'] }

/**
 * Règle UNIQUE : parmi ces actions, celles que la personne lit EN ENTIER (née sans origine, ou dont une origine native est
 * lisible). S'y ajoutent, pour l'ADMINISTRATEUR seulement, celles dont toutes les origines natives ont disparu (objet
 * supprimé, analyse en corbeille) : sans lui, plus personne ne pourrait les reprendre. `aussi` : liens ouverts par ailleurs.
 */
export async function idsPlansLisibles(ctx: LecturePlans, plans: readonly PlanLu[], origines: ReadonlyMap<string, OrigineLue>, aussi: (l: LienPlan) => boolean = () => false): Promise<Set<string>> {
  const out = new Set(plans.filter(p => planLisible(p, l => aussi(l) || origines.has(cleLien(l)))).map(p => p.id))
  if (!isAdminRole(ctx.access.role)) return out
  const fermes = plans.filter(p => !out.has(p.id)).map(p => ({ id: p.id, natifs: liensNatifs(p.liens, p.ajustements) }))
  if (!fermes.length) return out
  const presents = await liensPresents(ctx.orgId, fermes.flatMap(p => p.natifs))
  for (const p of fermes) if (!p.natifs.some(l => presents.has(cleLien(l)))) out.add(p.id)
  return out
}

/** Liens dont l'objet existe encore dans l'organisation (analyse hors corbeille), module actif ou non. */
async function liensPresents(orgId: string, liens: readonly LienPlan[]): Promise<Set<string>> {
  const analyseDe = (l: LienPlan) => (l.type === 'RISQUE_ANALYSE' ? l.ref ?? '' : l.targetId)
  const de = (...types: string[]) => [...new Set(liens.filter(l => types.includes(l.type)).map(analyseDe))]
  const lire = async (types: string[], requete: (where: { organizationId: string; id: { in: string[] } }) => Promise<{ id: string }[]>) => {
    const ids = de(...types)
    return ids.length ? (await requete({ organizationId: orgId, id: { in: ids } })).map(x => types.map(t => `${t}|${x.id}`)).flat() : []
  }
  const select = { id: true } as const
  const cles = new Set((await Promise.all([
    lire(['ANALYSE', 'RISQUE_ANALYSE'], where => prisma.analyse.findMany({ where: { ...where, deletedAt: null }, select })),
    lire(['RISQUE'], where => prisma.riskItem.findMany({ where, select })),
    lire(['INCIDENT'], where => prisma.incident.findMany({ where, select })),
    lire(['AUDIT'], where => prisma.auditMission.findMany({ where, select })),
    lire(['AUDIT'], where => prisma.auditConstat.findMany({ where, select })),
    lire(['CONTROLE'], where => prisma.controle.findMany({ where, select })),
    lire(['TEST_RESILIENCE'], where => prisma.testResilience.findMany({ where, select })),
    lire(['PRECONISATION'], where => prisma.preconisation.findMany({ where, select })),
  ])).flat())
  // Un référentiel de conformité est un code, pas un objet : il ne disparaît pas.
  return new Set(liens.filter(l => l.type === 'CONFORMITE' || cles.has(`${l.type}|${analyseDe(l)}`)).map(cleLien))
}
