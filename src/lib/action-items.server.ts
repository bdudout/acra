// ─── Plans d'action unifiés — accès serveur ──────────────────────────────────
// Charge, pour l'organisation active et ses modules ACTIFS, les actions des
// quatre/cinq sources (mesures d'analyse, actions du registre, recommandations
// d'audit, anomalies de contrôle, incidents ouverts) et les plans d'action unifiés
// de TOUS les types de lien (registre, risque d'analyse, conformité, résilience,
// préconisation, incident, audit, contrôle, analyse, sans lien), construit le lien
// profond vers chaque fiche, puis normalise vers `ActionItem` (lib pure). Point
// unique consommé par /actions (plan unifié, « Mes actions ») et le récapitulatif.

import { prisma } from './prisma'
import {
  normalizeMesure,
  normalizeRiskAction,
  normalizeAnalyseRiskPlanAction,
  normalizeAuditConstat,
  normalizeControleAnomalie,
  lienSelonRole,
  normalizeIncident,
  normalizeConformiteTraitement,
  normalizeEcosystemeMesure,
  normalizeOrphanPlanAction,
  normalizeLinkedPlanAction,
  enrichirActions,
  fusionnerPlans,
  planDe,
  indexerAxes,
  SOURCES_RISQUE_REGISTRE,
  actionPorteurSeul,
  type ActionItem,
} from './action-items'
import { estMonAction } from './mes-actions'
import { liensNatifs, SELECT_AJUSTEMENT_LIEN } from './plan-action-ajustement'
import { lirePorteur } from './porteur'
import { uid } from './uid'
import { chargerLecturePlans, cleLien, idsPlansLisibles, lireOrigines, type AccesPlans, type LecturePlans, type ModulesPlans } from './plan-action-origines.server'
import { isAdminRole, peutLireConformite, peutVoirStrategie, type UserRole } from './permissions'

/**
 * Agrège les actions de l'organisation active. Les analyses EBIOS (mesures) sont
 * toujours incluses ; les autres sources sont conditionnées à l'activation de
 * leur module. Retourne les ActionItem non triés (le tri/filtre est appliqué
 * côté vue selon les préférences utilisateur). Une action = une ligne, quel que
 * soit le nombre de ses origines (fusionnerPlans, plan-action-unique.md R3).
 */
export async function gatherActionItems(
  orgId: string,
  mod: ModulesPlans,
  access: AccesPlans,
): Promise<ActionItem[]> {
  const orgFilter = { organizationId: orgId }
  // Périmètre de lecture (analyses, audit, contrôle) : règle commune à la liste, à la fiche et aux suggestions.
  const lecture = await chargerLecturePlans(orgId, mod, access)
  const { analyseIds, acces } = lecture
  const lisibles = new Set(lecture.analyseIdsLisibles)
  const lienAnalyse = (analyseId: string | null | undefined, lien: string) => (analyseId && lisibles.has(analyseId) ? lien : null)

  const [mesureRows, ecoAnalyses, riskActionRows, analyseRiskPlanRows, conformiteData, constatRows, execRows, incidentRows, orphanRows, linkedRows] = await Promise.all([
    // Mesures rattachées aux analyses de l'organisation active.
    prisma.mesure.findMany({
      where: { analyseId: { in: analyseIds } },
      select: {
        id: true, nom: true, description: true, statut: true, priorite: true,
        responsable: true, entite: true, entiteId: true, echeance: true, analyseId: true,
      },
    }),
    // Mesures d'écosystème (Atelier 3) — stockées en JSON sur les scénarios stratégiques.
    prisma.analyse.findMany({
      where: { ...orgFilter, id: { in: analyseIds } },
      select: { id: true, scenariosStrategiques: { select: { mesuresEcosysteme: true } } },
    }),
    mod.registreRisquesActive
      ? prisma.planAction.findMany({
          where: { ...orgFilter, liens: { some: { type: 'RISQUE' } } },
          select: {
            id: true, titre: true, description: true, porteur: true,
            echeance: true, statut: true, priorite: true,
            liens: { where: { type: 'RISQUE' }, select: { targetId: true }, orderBy: { createdAt: 'asc' }, take: 1 },
          },
        })
      : Promise.resolve([]),
    // Plans d'action des risques saisis directement (ISO/IEC 27005, ISO 31000,
    // NIST SP 800-30). Ce sont les mêmes objets PlanAction unifiés ; ils restent
    // visibles même si le module de registre M1 est désactivé.
    prisma.planAction.findMany({
      where: { ...orgFilter, liens: { some: { type: 'RISQUE_ANALYSE', ref: { in: analyseIds } } } },
      select: {
        id: true, titre: true, description: true, porteur: true, entite: true, entiteId: true,
        echeance: true, statut: true, priorite: true,
        liens: { where: { type: 'RISQUE_ANALYSE', ref: { in: analyseIds } }, select: { targetId: true, ref: true }, orderBy: { createdAt: 'asc' }, take: 1 },
      },
    }),
    // Facette « conformité » = traitements « plan d'action » (ConformiteTraitement)
    // + actions réelles rattachées à un contrôle (PlanAction porteur d'un lien
    // CONFORMITE). Dérogations/acceptations exclues : ce ne sont pas des actions. Même droit de lecture que /conformite.
    mod.conformiteActive && peutLireConformite(access.role)
      ? Promise.all([
          prisma.conformiteTraitement.findMany({
            where: { ...orgFilter, type: 'PLAN_ACTION' },
            select: {
              id: true, intitule: true, description: true, responsable: true,
              echeance: true, statut: true, referentiel: true, refs: true,
            },
          }),
          prisma.planAction.findMany({
            where: { ...orgFilter, liens: { some: { type: 'CONFORMITE' } } },
            select: {
              id: true, titre: true, description: true, porteur: true, echeance: true, statut: true,
              liens: { where: { type: 'CONFORMITE' }, select: { targetId: true, ref: true }, orderBy: { createdAt: 'asc' }, take: 1 },
            },
          }),
        ])
      : Promise.resolve([[], []] as const),
    mod.auditInterneActive
      ? prisma.auditConstat.findMany({
          where: orgFilter,
          select: {
            id: true, intitule: true, recommandation: true, criticite: true,
            statut: true, responsableAction: true, echeance: true, riskItemId: true, missionId: true, source: true,
            mission: { select: { responsable: true } },
          },
        })
      : Promise.resolve([]),
    mod.controlePermanentActive
      ? prisma.controleExecution.findMany({
          where: { ...orgFilter, resultat: 'ANOMALIE' },
          select: {
            id: true, constat: true, dateRealisation: true, controleId: true,
            controle: { select: { intitule: true, responsable: true } },
          },
        })
      : Promise.resolve([]),
    mod.incidentsActive
      ? prisma.incident.findMany({
          where: { ...orgFilter, statut: { not: 'REJETE' } },
          select: {
            id: true, intitule: true, description: true, statut: true,
            impactEstime: true, entite: true, entiteId: true, riskItemId: true,
          },
        })
      : Promise.resolve([]),
    // Actions ORPHELINES : PlanAction sans aucun lien source (à signaler/éditer), et celles qu'un ajustement a pu rattacher
    // depuis (nées sans origine : elles restent visibles même si cet objet ne l'est pas).
    prisma.planAction.findMany({
      where: { ...orgFilter, OR: [{ liens: { none: {} } }, { ajustements: { some: { lienType: { not: null } } } }] },
      select: {
        id: true, titre: true, description: true, porteur: true, entite: true, entiteId: true, echeance: true, statut: true, priorite: true,
        liens: { select: { type: true, targetId: true, ref: true, createdAt: true } }, ajustements: { select: SELECT_AJUSTEMENT_LIEN },
      },
    }),
    // Actions issues d'un test de résilience ou d'une préconisation (pas de liste propre).
    prisma.planAction.findMany({
      where: { ...orgFilter, liens: { some: { type: { in: ['TEST_RESILIENCE', 'PRECONISATION'] } } } },
      select: {
        id: true, titre: true, description: true, porteur: true, entite: true, entiteId: true, echeance: true, statut: true, priorite: true,
        liens: { where: { type: { in: ['TEST_RESILIENCE', 'PRECONISATION'] } }, select: { type: true, targetId: true }, orderBy: { createdAt: 'asc' }, take: 1 },
      },
    }),
  ])

  const items: ActionItem[] = []
  // Parent des lignes couvrables par `ref` (contrôle d'une exécution, analyse d'une mesure) : vérifié avant de les fusionner.
  const parents = new Map<string, string>([
    ...mesureRows.map(m => [`MESURE:${m.id}`, m.analyseId] as const),
    ...execRows.map(x => [`CONTROLE:${x.id}`, x.controleId] as const),
  ])

  for (const m of mesureRows) {
    // Lien ancré : ouvre l'atelier 5 et défile jusqu'à la mesure concernée.
    items.push(normalizeMesure(m, { lien: lienAnalyse(m.analyseId, `/analyses/${m.analyseId}/atelier/5?tab=mesures#mesure-${m.id}`) }))
  }
  // Mesures d'écosystème (A3) : rattachées à un prestataire, lien vers l'atelier 3.
  for (const a of ecoAnalyses) {
    for (const sc of a.scenariosStrategiques) {
      const list = Array.isArray(sc.mesuresEcosysteme) ? (sc.mesuresEcosysteme as Array<Record<string, unknown>>) : []
      for (const m of list) {
        const nom = String(m?.mesure ?? '')
        if (!nom.trim()) continue
        const id = String(m?.id ?? uid())
        items.push(normalizeEcosystemeMesure(
          { id, nom, description: m?.description, type: m?.type, priorite: m?.priorite, statut: m?.statut, partiePrenante: m?.partiePrenante },
          { lien: lienAnalyse(a.id, `/analyses/${a.id}/atelier/3?tab=mesures#mesure-${id}`) },
        ))
      }
    }
  }
  for (const p of riskActionRows) {
    const riskItemId = p.liens[0]?.targetId ?? null
    items.push(normalizeRiskAction(
      { id: p.id, intitule: p.titre, description: p.description, responsable: p.porteur, echeance: p.echeance, statut: p.statut, priorite: p.priorite, riskItemId },
      { lien: riskItemId ? `/registre?item=${riskItemId}` : '/registre' },
    ))
  }
  for (const p of analyseRiskPlanRows) {
    const lien = p.liens[0]
    if (!lien) continue
    items.push(normalizeAnalyseRiskPlanAction(
      {
        id: p.id, titre: p.titre, description: p.description, porteur: p.porteur,
        entite: p.entite, entiteId: p.entiteId, echeance: p.echeance, statut: p.statut, priorite: p.priorite,
        risqueId: lien.targetId,
      },
      { lien: lien.ref ? lienAnalyse(lien.ref, `/analyses/${encodeURIComponent(lien.ref)}/atelier/1`) : null },
    ))
  }
  const [conformiteTraitements, conformitePlanActions] = conformiteData
  for (const ct of conformiteTraitements) {
    const ref = Array.isArray(ct.refs) && ct.refs.length ? `&ctrl=${encodeURIComponent(String(ct.refs[0]))}` : ''
    items.push(normalizeConformiteTraitement(ct, { lien: `/conformite/socle?ref=${encodeURIComponent(ct.referentiel)}${ref}` }))
  }
  // Actions réelles rattachées à un contrôle : projetées dans la facette conformité (fusionnées plus bas avec la ligne
  // du même plan sous une autre origine : `planActionId`).
  for (const pa of conformitePlanActions) {
    const referentiel = pa.liens[0]?.targetId ?? ''
    const ctrl = pa.liens[0]?.ref
    const lien = `/conformite/socle?ref=${encodeURIComponent(referentiel)}${ctrl ? `&ctrl=${encodeURIComponent(ctrl)}` : ''}`
    items.push({ ...normalizeConformiteTraitement(
      { id: pa.id, intitule: pa.titre, description: pa.description, responsable: pa.porteur, echeance: pa.echeance, statut: pa.statut, referentiel, refs: ctrl ? [ctrl] : [] },
      { lien },
    ), planActionId: pa.id })
  }
  for (const { mission, ...c } of constatRows) {
    // Règle de visibiliteMission (mission dont on est responsable, sinon ses seuls constats), appliquée constat par constat.
    if (!acces.tout && !acces.concerne(mission?.responsable) && !acces.concerne(c.responsableAction)) continue
    items.push(normalizeAuditConstat(c, { lien: `/audit?mission=${c.missionId}` }))
  }
  for (const e of execRows) {
    if (!acces.tout && !acces.concerne(e.controle?.responsable)) continue
    items.push(
      normalizeControleAnomalie(
        { id: e.id, controleNom: e.controle?.intitule ?? '', constat: e.constat, dateRealisation: e.dateRealisation, responsable: e.controle?.responsable },
        { lien: `/controles?controle=${e.controleId}` },
      ),
    )
  }
  for (const i of incidentRows) {
    const it = normalizeIncident(i, { lien: `/incidents?incident=${i.id}` })
    if (it) items.push(it)
  }

  for (const l of linkedRows) {
    const lien = l.liens[0]
    if (!lien) continue
    const isTest = lien.type === 'TEST_RESILIENCE'
    items.push(normalizeLinkedPlanAction(l, isTest ? 'resilience' : 'preconisation', {
      lien: isTest ? `/reglementaire/tests-resilience?test=${lien.targetId}` : `/controles/questionnaires?preconisation=${lien.targetId}`,
    }))
  }

  // Plans d'action déjà projetés via une source (registre, risque d'analyse, conformité, résilience, préconisation) :
  // un plan porteur de plusieurs liens n'est compté qu'une fois.
  const plansVus = new Set<string>([
    ...riskActionRows.map(p => p.id), ...analyseRiskPlanRows.map(p => p.id), ...conformitePlanActions.map(p => p.id),
    ...linkedRows.map(p => p.id),
  ])
  const porteurSeul = new Set<string>()

  // Recette 2026-12-16 (balayage actions, KO-1) : plans liés à un incident, un audit, un contrôle ou une analyse.
  const sansOrigine = orphanRows.filter(p => liensNatifs(p.liens, p.ajustements).length === 0)
  // Origines toutes supprimées ou en corbeille : l'administrateur garde l'action (idsPlansLisibles).
  for (const p of await plansSansObjet(lecture, plansVus)) { plansVus.add(p.id); items.push(normalizeOrphanPlanAction(p)) }
  const lies = await plansLiesAuxObjets(lecture, plansVus, new Set(sansOrigine.map(p => p.id)))
  items.push(...lies.complets)
  for (const it of lies.porteurSeul) { items.push(it); porteurSeul.add(it.id) }
  // Nées sans origine : livrées entières, sous l'origine lisible qu'un ajustement leur a donnée ci-dessus, sinon telles quelles.
  for (const p of sansOrigine) if (!plansVus.has(p.id)) { plansVus.add(p.id); items.push(normalizeOrphanPlanAction(p)) }

  // Recette 2026-12-16 : actions dont l'utilisateur est PORTEUR mais dont la source ne lui est pas lisible (mesures et
  // plans des risques d'une analyse qu'il ne voit pas, conformité fermée à son rôle). Seule l'action est livrée
  // (actionPorteurSeul : ni description, ni lien, ni risque lié) — rien d'autre de l'analyse ou du module n'est ouvert.
  for (const it of await actionsDuPorteur(orgId, mod, access, analyseIds, parents)) {
    if (plansVus.has(it.sourceId)) continue
    items.push(it); porteurSeul.add(it.id)
  }

  // Une action, une ligne : fusion des lignes d'un même plan et retrait des objets qu'un plan de la liste couvre.
  const clesAvantFusion = items.map(i => i.sourceId)
  const uniques = await unifier(lecture, items, porteurSeul, parents)

  // Lot S2 : famille TIC des risques du registre liés et axes des stratégies non archivées — une requête chacune
  // (aucun N+1), seulement si nécessaire. Les rattachements sont filtrés par clé d'item : seuls ceux des actions
  // déjà visibles ci-dessus sont projetés (aucun affaiblissement de la visibilité). Les titres de stratégie et d'axe
  // ne sont livrés qu'aux rôles qui lisent les stratégies (peutVoirStrategie, même garde que GET /api/strategies).
  const chargerAxes = !!mod.strategieActive && peutVoirStrategie(access.role) && uniques.length > 0
  const riskItemIds = [...new Set(uniques.filter(i => i.riskItemId && SOURCES_RISQUE_REGISTRE.includes(i.source)).map(i => i.riskItemId as string))]
  const [familleRows, rattachementRows] = await Promise.all([
    riskItemIds.length
      ? prisma.riskItem.findMany({ where: { organizationId: orgId, id: { in: riskItemIds } }, select: { id: true, familleRisqueTic: true } })
      : Promise.resolve([]),
    chargerAxes
      ? prisma.rattachementStrategique.findMany({
          where: { organizationId: orgId, sourceId: { in: [...new Set(clesAvantFusion)] }, axe: { strategie: { organizationId: orgId, statut: { not: 'ARCHIVEE' } } } },
          select: { sourceType: true, sourceId: true, axe: { select: { id: true, titre: true, strategie: { select: { id: true, titre: true } } } } },
          orderBy: { createdAt: 'asc' },
        })
      : Promise.resolve([]),
  ])
  const familles = new Map(familleRows.map(r => [r.id, r.familleRisqueTic]))
  const enrichis = enrichirActions(uniques, familles, indexerAxes(rattachementRows))

  // Recette n° 22 : pas de lien vers une source que le rôle ne peut pas ouvrir ; « Voir » pour la consultation.
  return enrichis.map(it => porteurSeul.has(it.id) ? actionPorteurSeul(it) : {
    ...it, ...lienSelonRole(it.lien, access.role),
    origines: (it.origines ?? []).map(o => ({ ...o, lien: lienSelonRole(o.lien, access.role).lien })),
  })
}

/** Types de lien d'un PlanAction vers un objet sans liste d'actions propre, et l'origine métier qu'ils donnent. */
const ORIGINE_PAR_LIEN = { INCIDENT: 'incident', AUDIT: 'audit', CONTROLE: 'controle', ANALYSE: 'risque' } as const
type LienObjet = keyof typeof ORIGINE_PAR_LIEN
const LIENS_OBJET = Object.keys(ORIGINE_PAR_LIEN) as LienObjet[]

/**
 * Plans d'action liés (liens polymorphes INCIDENT, AUDIT, CONTROLE, ANALYSE — créés par l'API ou par l'acceptation
 * d'une proposition MCP). Un plan est livré COMPLET si l'un de ses objets liés est lisible par l'utilisateur, avec la
 * même règle que la liste de cet objet : incident (module actif), audit (mission ou constat : lecture globale,
 * responsable de la mission ou du constat), contrôle (lecture globale ou responsable), analyse (périmètre
 * analyseWhereClause). Sinon, il n'est livré qu'à son PORTEUR, réduit à l'action (actionPorteurSeul par l'appelant).
 * Les objets liés sont lus par identifiant ET organisation (aucune fuite inter-organisations), sans N+1.
 */
async function plansLiesAuxObjets(lecture: LecturePlans, plansVus: Set<string>, sansOrigine: ReadonlySet<string>): Promise<{ complets: ActionItem[]; porteurSeul: ActionItem[] }> {
  const { orgId, access } = lecture
  const rows = (await prisma.planAction.findMany({
    where: { organizationId: orgId, liens: { some: { type: { in: LIENS_OBJET } } } },
    select: {
      id: true, titre: true, description: true, porteur: true, porteurId: true, entite: true, entiteId: true, echeance: true, statut: true, priorite: true,
      liens: { where: { type: { in: LIENS_OBJET } }, select: { type: true, targetId: true, ref: true }, orderBy: { createdAt: 'asc' } },
    },
  })).filter(p => !plansVus.has(p.id) && p.liens.length > 0)
  if (!rows.length) return { complets: [], porteurSeul: [] }
  const origines = await lireOrigines(lecture, rows.flatMap(p => p.liens))

  const complets: ActionItem[] = []
  const restants: typeof rows = []
  for (const p of rows) {
    const lues = p.liens.map(l => origines.get(cleLien(l))).filter(o => !!o)
    const o = lues.find(x => x.lien) ?? lues[0]
    if (!o) { if (!sansOrigine.has(p.id)) restants.push(p); continue }
    plansVus.add(p.id)
    complets.push(normalizeLinkedPlanAction(p, o.origine, { lien: o.lien }))
  }
  if (!restants.length) return { complets, porteurSeul: [] }

  // Objet lié non lisible : l'action n'est livrée qu'au compte désigné comme responsable, jamais à un homonyme.
  const porteurSeul: ActionItem[] = []
  for (const { porteurId, ...p } of restants) {
    if (porteurId !== access.userId) continue
    plansVus.add(p.id)
    porteurSeul.push(actionPorteurSeul(normalizeLinkedPlanAction(p, ORIGINE_PAR_LIEN[p.liens[0].type as LienObjet])))
  }
  return { complets, porteurSeul }
}

/** Actions pas encore listées dont toutes les origines natives ont disparu : administrateur seulement. */
async function plansSansObjet(lecture: LecturePlans, plansVus: ReadonlySet<string>) {
  if (!isAdminRole(lecture.access.role)) return []
  const rows = (await prisma.planAction.findMany({
    where: { organizationId: lecture.orgId, liens: { some: {} } },
    select: { id: true, liens: { select: { type: true, targetId: true, ref: true, createdAt: true } }, ajustements: { select: SELECT_AJUSTEMENT_LIEN } },
  })).filter(p => !plansVus.has(p.id) && liensNatifs(p.liens, p.ajustements).length > 0)
  // Aucune origine lisible ici, sinon l'action serait déjà listée ; un module éteint ne vaut pas disparition.
  const ids = rows.length ? await idsPlansLisibles(lecture, rows, new Map()) : new Set<string>()
  return ids.size ? prisma.planAction.findMany({
    where: { organizationId: lecture.orgId, id: { in: [...ids] } },
    select: { id: true, titre: true, description: true, porteur: true, entite: true, entiteId: true, echeance: true, statut: true, priorite: true },
  }) : []
}

/**
 * Charge les champs, liens et ajustements des plans listés, lit leurs origines et fusionne (une requête par modèle, aucun
 * N+1). Un plan dont aucune origine NATIVE n'est lisible (il n'est listé que par un ajustement) n'est livré qu'à son
 * responsable, réduit : ses lignes rejoignent alors `porteurSeul`.
 */
async function unifier(lecture: LecturePlans, items: ActionItem[], porteurSeul: Set<string>, parents: ReadonlyMap<string, string>): Promise<ActionItem[]> {
  const ids = [...new Set(items.map(planDe).filter(id => !!id))] as string[]
  const rows = ids.length
    ? await prisma.planAction.findMany({
        where: { organizationId: lecture.orgId, id: { in: ids } },
        select: {
          id: true, titre: true, description: true, porteur: true, porteurId: true, entite: true, entiteId: true, echeance: true, statut: true, priorite: true,
          liens: { select: { type: true, targetId: true, ref: true, label: true, createdAt: true }, orderBy: { createdAt: 'asc' } },
          ajustements: { select: { statut: true, vuLe: true, createdAt: true, lienType: true, lienTargetId: true, lienRef: true } },
        },
      })
    : []
  const origines = await lireOrigines(lecture, rows.flatMap(p => p.liens))
  const { access } = lecture
  // `porteurId` n'est jamais livré : seul « c'est moi » en est retenu.
  const details = new Map(rows.map(({ porteurId, ...p }) => [p.id, { ...p, estPorteur: porteurId === access.userId }]))
  const ouverts = await idsPlansLisibles(lecture, rows, origines)
  const visibles = items.filter(i => {
    const d = details.get(planDe(i) ?? '')
    if (!d || ouverts.has(d.id) || porteurSeul.has(i.id)) return true
    if (d.estPorteur) porteurSeul.add(i.id)
    return d.estPorteur
  })
  const moi = access.mien
  const mien = moi && ((o: { porteur: string | null; estPorteur?: boolean }) => !!o.estPorteur || estMonAction(o.porteur, moi, access.correspondance))
  return fusionnerPlans(visibles, details, origines, { porteurSeul, parents, ...(mien ? { mien } : {}) })
}

/**
 * Actions désignant l'utilisateur comme porteur dans les sources qu'il ne lit pas : analyses non supprimées de
 * l'organisation hors de son périmètre (`analyseIdsLisibles`) et, si son rôle ne lit pas la conformité, actions de
 * conformité. Plans d'action : compte désigné (`porteurId`) seulement. Mesures et traitements, sans compte enregistré :
 * requêtes préfiltrées sur l'adresse (contient, casse ignorée), puis rapprochement exact (lirePorteur).
 */
async function actionsDuPorteur(
  orgId: string, mod: ModulesPlans, access: AccesPlans, analyseIdsLisibles: string[],
  /** Complété avec l'analyse des mesures livrées (couverture par un plan, cf. fusionnerPlans). */
  parents: Map<string, string>,
): Promise<ActionItem[]> {
  const conformiteFermee = mod.conformiteActive && !peutLireConformite(access.role)
  const orgFilter = { organizationId: orgId }
  // Un administrateur lit déjà toutes les analyses de l'organisation : rien à chercher hors de son périmètre.
  const etrangeres = isAdminRole(access.role) ? [] : (await prisma.analyse.findMany({
    where: { ...orgFilter, deletedAt: null, id: { notIn: analyseIdsLisibles } },
    select: { id: true },
  })).map(a => a.id)
  if (!etrangeres.length && !conformiteFermee) return []

  const moi = await prisma.user.findUnique({ where: { id: access.userId }, select: { name: true, email: true } })
  // Mesure d'une analyse fermée, traitement de conformité fermé au rôle : adresse exacte seulement (chacun modifie son nom dans son profil).
  const email = moi?.email?.trim().toLowerCase()
  const monAdresse = (responsable: string | null) => !!email && (responsable ?? '').split(/[,;|\n]/).some(r => lirePorteur(r).email === email)

  const [mesures, plansRisque, traitements, plansConformite] = await Promise.all([
    etrangeres.length && email
      ? prisma.mesure.findMany({
          where: { analyseId: { in: etrangeres }, responsable: { contains: email, mode: 'insensitive' } },
          select: { id: true, nom: true, statut: true, priorite: true, responsable: true, entite: true, entiteId: true, echeance: true, analyseId: true },
        })
      : Promise.resolve([]),
    etrangeres.length
      ? prisma.planAction.findMany({
          where: { ...orgFilter, porteurId: access.userId, liens: { some: { type: 'RISQUE_ANALYSE', ref: { in: etrangeres } } } },
          select: {
            id: true, titre: true, porteur: true, entite: true, entiteId: true, echeance: true, statut: true, priorite: true,
            liens: { where: { type: 'RISQUE_ANALYSE', ref: { in: etrangeres } }, select: { targetId: true, ref: true }, take: 1 },
          },
        })
      : Promise.resolve([]),
    conformiteFermee && email
      ? prisma.conformiteTraitement.findMany({
          where: { ...orgFilter, type: 'PLAN_ACTION', responsable: { contains: email, mode: 'insensitive' } },
          select: { id: true, intitule: true, responsable: true, echeance: true, statut: true, referentiel: true, refs: true },
        })
      : Promise.resolve([]),
    conformiteFermee
      ? prisma.planAction.findMany({
          where: { ...orgFilter, porteurId: access.userId, liens: { some: { type: 'CONFORMITE' } } },
          select: { id: true, titre: true, porteur: true, echeance: true, statut: true },
        })
      : Promise.resolve([]),
  ])

  const out: ActionItem[] = []
  for (const m of mesures) {
    if (!monAdresse(m.responsable)) continue
    parents.set(`MESURE:${m.id}`, m.analyseId)
    out.push(normalizeMesure(m))
  }
  for (const p of plansRisque) {
    const lien = p.liens[0]
    if (!lien) continue
    out.push(normalizeAnalyseRiskPlanAction({ ...p, risqueId: lien.targetId }))
  }
  for (const t of traitements) if (monAdresse(t.responsable)) out.push(normalizeConformiteTraitement(t))
  for (const p of plansConformite) {
    out.push({ ...normalizeConformiteTraitement({ id: p.id, intitule: p.titre, responsable: p.porteur, echeance: p.echeance, statut: p.statut }), planActionId: p.id })
  }
  return out.map(actionPorteurSeul)
}

/** Axe proposé au rattachement depuis /actions (stratégie non archivée de l'organisation). */
export interface AxeDisponible { strategieId: string; strategieTitre: string; strategieStatut: string; axeId: string; axeTitre: string }

/** Plafond du menu « Rattacher à un axe ». */
export const AXES_DISPONIBLES_MAX = 200

/**
 * Axes des stratégies NON archivées de l'organisation (menu « Rattacher à un axe »), en une requête bornée ;
 * vide pour un rôle qui ne lit pas les stratégies (peutVoirStrategie).
 */
export async function axesStrategiquesActifs(orgId: string, role: UserRole): Promise<AxeDisponible[]> {
  if (!peutVoirStrategie(role)) return []
  const axes = await prisma.axeStrategique.findMany({
    take: AXES_DISPONIBLES_MAX,
    where: { strategie: { organizationId: orgId, statut: { not: 'ARCHIVEE' } } },
    select: { id: true, titre: true, strategie: { select: { id: true, titre: true, statut: true } } },
    orderBy: [{ strategie: { createdAt: 'desc' } }, { ordre: 'asc' }, { createdAt: 'asc' }],
  })
  return axes.map(a => ({ strategieId: a.strategie.id, strategieTitre: a.strategie.titre, strategieStatut: a.strategie.statut, axeId: a.id, axeTitre: a.titre }))
}
