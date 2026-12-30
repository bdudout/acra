// ─── Plans d'action unifiés ──────────────────────────────────────────────────
// Les « actions » de l'organisation vivent aujourd'hui dans quatre modules :
//   • mesures de traitement d'une analyse EBIOS (Mesure)
//   • actions de traitement du registre GRC (RiskAction)
//   • recommandations d'audit (AuditConstat)
//   • anomalies de contrôle permanent (ControleExecution résultat=ANOMALIE)
//   • remédiation d'incidents ouverts (Incident)
// Par nature c'est le même objet : une chose à faire, portée par quelqu'un, avec
// une échéance et une priorité. Cette lib PURE normalise chaque source vers un
// `ActionItem` canonique et fournit filtre/tri/synthèse. Aucune dépendance DB :
// la couche serveur charge les lignes + construit les liens, puis appelle ces
// normaliseurs. Le retard n'est jamais stocké — il se dérive de l'échéance
// (cf. effectiveStatut / summarizeActions de risk-action.ts, réutilisés ici).

import {
  type ActionPriorite,
  type RiskActionStatut,
  type ActionsSummary,
  summarizeActions,
} from './risk-action'
import { peutGererConformite, peutLireConformite, type UserRole } from './permissions'
import { sansRubriquesVides } from './incident-gabarit'
import { FAMILLES_RISQUE_TIC, cleanFamilleRisqueTic, type FamilleRisqueTic } from './famille-risque-tic'
import { compterAjustements, lienEnAttente, type CompteAjustements } from './plan-action-ajustement'

export const ACTION_SOURCES = ['MESURE', 'RISK_ACTION', 'CONFORMITE', 'AUDIT', 'CONTROLE', 'INCIDENT', 'PLAN_ACTION'] as const
/** Source technique d'un plan d'action (modèle Prisma d'origine). */
export type ActionSource = (typeof ACTION_SOURCES)[number]

// Typologie MÉTIER d'origine du plan d'action, exposée comme facette de filtre.
// Les mesures d'analyse EBIOS et les actions du registre partagent l'origine
// « risque » ; un constat d'audit venu d'une autorité de contrôle bascule en
// « regulateur » (même objet, source différente — cf. lib/audit.ts).
export const ACTION_ORIGINES = ['risque', 'conformite', 'controle', 'audit', 'regulateur', 'incident', 'resilience', 'preconisation', 'strategie', 'orpheline'] as const
/** Typologie métier d'origine d'un plan d'action, exposée comme facette de filtre (vue /actions). */
export type ActionOrigine = (typeof ACTION_ORIGINES)[number]

/** Origine d'une action, lisible par l'utilisateur (`libelle` vide et `lien` null : objet non nommé). */
export interface OrigineAction { origine: ActionOrigine; libelle: string; lien: string | null }

/** Objet canonique d'un plan d'action, quelle que soit sa source d'origine. */
export interface ActionItem {
  id: string // `${source}:${sourceId}` — stable et unique dans la vue agrégée
  source: ActionSource
  origine: ActionOrigine // typologie métier (facette de filtre)
  sourceId: string
  titre: string
  description: string | null
  porteur: string | null // personne/équipe responsable
  entite: string | null // direction/entité de rattachement
  entiteId: string | null // lien au référentiel des entités (lot E5), si l'objet source en a un
  echeance: Date | null
  statut: RiskActionStatut // canonique A_FAIRE | EN_COURS | FAIT (retard dérivé)
  priorite: ActionPriorite // CRITIQUE | MAJEUR | MODERE
  lien: string | null // lien profond vers la fiche source
  riskItemId: string | null // rattachement éventuel au registre canonique
  lecture?: boolean // le rôle ne peut que consulter la source (« Voir » au lieu de « Modifier »)
  // Lot S2 (facultatifs, posés par gatherActionItems) : famille TIC du risque du registre lié, catégorie dérivée, axes.
  familleRisqueTic?: FamilleRisqueTic | null
  categorie?: ActionCategorie
  axes?: AxeRattache[]
  // Un seul plan d'action (facultatifs, posés par fusionnerPlans) : toutes les origines lisibles (principale en tête),
  // plan d'action porteur de la ligne (null : mesure, constat, anomalie, incident ou traitement sans plan), ajustements,
  // et autres clés `${source}:${sourceId}` désignant la même action (autres origines du plan, objets couverts).
  origines?: OrigineAction[]
  planActionId?: string | null
  ajustements?: CompteAjustements
  cles?: string[]
  /** « Mes actions » : objet dont je suis responsable, déjà traité par l'action d'une autre personne. */
  /** L'utilisateur est le compte désigné comme responsable de l'action. */
  estPorteur?: boolean
  couvertePar?: { planActionId: string; titre: string }
  /** Ligne sans plan (constat, incident, anomalie, mesure) : lien exact à poser pour la rattacher à une action ; null sinon. */
  lienObjet?: { type: 'AUDIT' | 'INCIDENT' | 'CONTROLE' | 'ANALYSE'; targetId: string; ref?: string } | null
}

/** Origines métier d'une action, sans doublon, principale en tête. */
export function originesDe(it: Pick<ActionItem, 'origine' | 'origines'>): ActionOrigine[] {
  return [...new Set([it.origine, ...(it.origines ?? []).map(o => o.origine)])]
}

/** Aucune fiche source où l'ouvrir : l'action se modifie en place dans la liste. */
export const sansFiche = (it: Pick<ActionItem, 'origine'>): boolean => it.origine === 'orpheline' || it.origine === 'strategie'

/** La clé (`source`, `sourceId`) désigne-t-elle cette action, directement ou par une autre de ses origines ? */
export function porteCle(it: { source: string; sourceId: string; cles?: string[] }, source: string, sourceId: string): boolean {
  return (it.source === source && it.sourceId === sourceId) || (it.cles ?? []).includes(`${source}:${sourceId}`)
}

// ─── Catégorie automatique (lot S2) ──────────────────────────────────────────
// Catégorie d'un plan d'action, jamais saisie : la famille de risque TIC du risque du registre lié prime (IT, CYBER,
// CONTINUITE_METIER_TIC, CONTINUITE_IT, TIERS_TIC) ; à défaut, elle se déduit de l'origine métier :
//   risque (non qualifié TIC) → RISQUE ; conformité → CONFORMITE ; audit et régulateur → AUDIT ;
//   contrôle et préconisation (2e ligne, même dispositif que les contrôles) → CONTROLE ; incident → INCIDENT ;
//   test de résilience (DORA, art. 24 à 26 : tests des outils et systèmes de TIC) → CONTINUITE_IT ;
//   stratégie (axe rattaché, sans autre source) et orpheline → NON_CATEGORISEE.
export const ACTION_CATEGORIES = [...FAMILLES_RISQUE_TIC, 'RISQUE', 'CONFORMITE', 'AUDIT', 'CONTROLE', 'INCIDENT', 'NON_CATEGORISEE'] as const
/** Catégorie d'un plan d'action (famille de risque TIC, sinon catégorie d'origine). */
export type ActionCategorie = (typeof ACTION_CATEGORIES)[number]

const CATEGORIE_PAR_ORIGINE: Record<ActionOrigine, ActionCategorie> = {
  risque: 'RISQUE', conformite: 'CONFORMITE', audit: 'AUDIT', regulateur: 'AUDIT', controle: 'CONTROLE',
  preconisation: 'CONTROLE', incident: 'INCIDENT', resilience: 'CONTINUITE_IT', strategie: 'NON_CATEGORISEE', orpheline: 'NON_CATEGORISEE',
}

/** Catégorie automatique : famille TIC du risque lié si connue, sinon catégorie déduite de l'origine. */
export function categorieAction(item: { origine: ActionOrigine; familleRisqueTic?: string | null }): ActionCategorie {
  return cleanFamilleRisqueTic(item.familleRisqueTic) ?? CATEGORIE_PAR_ORIGINE[item.origine] ?? 'NON_CATEGORISEE'
}

/** Axe stratégique auquel un plan d'action est rattaché (stratégie non archivée). */
export interface AxeRattache { strategieId: string; strategieTitre: string; axeId: string; axeTitre: string }
/** Valeur de la facette « Axe stratégique » pour les actions sans rattachement. */
export const AXE_NON_RATTACHE = 'aucun'

/** Rattachement tel que chargé (RattachementStrategique + axe + stratégie). */
export interface RattachementRow {
  sourceType: string; sourceId: string
  axe: { id: string; titre: string; strategie: { id: string; titre: string } }
}
/** Index des axes par clé d'item (`${sourceType}:${sourceId}`, identique à ActionItem.id). */
export function indexerAxes(rows: RattachementRow[]): Map<string, AxeRattache[]> {
  const idx = new Map<string, AxeRattache[]>()
  for (const r of rows) {
    const cle = `${r.sourceType}:${r.sourceId}`
    const liste = idx.get(cle) ?? []
    if (!liste.some(a => a.axeId === r.axe.id)) {
      liste.push({ strategieId: r.axe.strategie.id, strategieTitre: r.axe.strategie.titre, axeId: r.axe.id, axeTitre: r.axe.titre })
    }
    idx.set(cle, liste)
  }
  return idx
}

/** Sources dont `riskItemId` désigne un risque du REGISTRE (RiskItem) ; PLAN_ACTION y porte un risque d'analyse. */
export const SOURCES_RISQUE_REGISTRE: readonly ActionSource[] = ['RISK_ACTION', 'AUDIT', 'INCIDENT']

/** Pose famille TIC (via le risque du registre lié), catégorie et axes sur chaque item. */
export function enrichirActions(items: ActionItem[], familles: Map<string, string | null>, axes: Map<string, AxeRattache[]>): ActionItem[] {
  return items.map(it => {
    const famille = it.riskItemId && SOURCES_RISQUE_REGISTRE.includes(it.source) ? cleanFamilleRisqueTic(familles.get(it.riskItemId)) : null
    // Axes rattachés sous n'importe laquelle des clés de l'action (rattachement antérieur à la fusion compris).
    const parAxe = new Map([it.id, ...(it.cles ?? [])].flatMap(c => axes.get(c) ?? []).map(a => [a.axeId, a]))
    // Sans autre source mais rattachée à un axe : son origine est la stratégie, elle n'est pas orpheline.
    const s = it.origine === 'orpheline' ? [...parAxe.values()][0] : undefined
    const depuis = s && { origine: 'strategie' as const, origines: [{ origine: 'strategie' as const, libelle: s.strategieTitre, lien: `/strategie/${s.strategieId}` }] }
    return { ...it, ...depuis, familleRisqueTic: famille, categorie: categorieAction({ origine: it.origine, familleRisqueTic: famille }), axes: [...parAxe.values()] }
  })
}

// ─── Une action, une ligne (docs/specs/plan-action-unique.md, R3) ───
/** `titre` et la suite : champs du PlanAction, qui font foi sur ceux de la ligne (lue par une de ses origines). */
export interface DetailPlan extends Partial<OrphanPlanActionRow> {
  id: string
  liens: { type: string; targetId: string; ref?: string | null; createdAt?: Date }[]
  /** La personne est le compte désigné comme responsable. */
  estPorteur?: boolean
  ajustements: { statut: string; vuLe?: Date | null; createdAt?: Date; lienType?: string | null; lienTargetId?: string | null; lienRef?: string | null }[]
}
/** Champs repris de l'action elle-même : une ligne lue par la conformité ou le registre n'en connaît qu'une partie. */
function champsDuPlan(d: DetailPlan | undefined): Partial<ActionItem> {
  if (!d?.titre) return {}
  const { titre, description, porteur, entite, entiteId, echeance, statut, priorite } = normalizeOrphanPlanAction({ ...d, titre: d.titre })
  return { titre, description, porteur, entite, entiteId, echeance, statut, priorite }
}
/** Sources sous lesquelles un même PlanAction peut apparaître (l'ordre des lignes désigne l'origine principale). */
const SOURCES_PLAN: readonly ActionSource[] = ['RISK_ACTION', 'PLAN_ACTION', 'CONFORMITE']
/** Plan d'action porteur de la ligne ; null : mesure, constat, incident, anomalie ou traitement sans plan. */
export const planDe = (it: ActionItem): string | null => it.planActionId ?? (it.source === 'RISK_ACTION' || it.source === 'PLAN_ACTION' ? it.sourceId : null)

/** Lien exact qui couvrirait cette ligne ; null si l'objet n'est pas ouvert à l'utilisateur (ligne sans lien profond). */
function lienObjetDe(it: ActionItem, parent: string | undefined): ActionItem['lienObjet'] {
  if (!it.lien) return null
  if (it.source === 'AUDIT' || it.source === 'INCIDENT') return { type: it.source, targetId: it.sourceId }
  if (it.source === 'CONTROLE' && parent) return { type: 'CONTROLE', targetId: parent, ref: it.sourceId }
  return it.source === 'MESURE' && parent ? { type: 'ANALYSE', targetId: parent, ref: it.sourceId } : null
}

/**
 * Fusionne les lignes d'un même plan (la première garde son `id` : les rattachements stratégiques en dépendent) et retire
 * les constats, incidents, anomalies et mesures qu'un plan DE LA LISTE couvre exactement (AUDIT / INCIDENT : `targetId` ;
 * CONTROLE / ANALYSE : `ref`, vérifiée avec le parent `parents` = contrôle de l'exécution, analyse de la mesure). Un lien
 * sans `ref`, ou apporté par un ajustement encore proposé, ne couvre rien. `origines` : origines LISIBLES, par clé
 * `type|targetId|ref` ; une origine absente n'est pas nommée. `porteurSeul` : actions réduites, sans aucune origine nommée.
 * `mien` (« Mes actions ») : un objet qui m'est confié, couvert par l'action d'une autre personne, garde sa ligne.
 */
export function fusionnerPlans(
  items: ActionItem[], details: ReadonlyMap<string, DetailPlan>, origines: ReadonlyMap<string, OrigineAction>,
  o: { porteurSeul: ReadonlySet<string>; parents: ReadonlyMap<string, string>; mien?: (o: { porteur: string | null; estPorteur?: boolean }) => boolean },
): ActionItem[] {
  // Objets couverts par les plans présents dans la liste → plan qui les couvre.
  const couverts = new Map<string, string>()
  for (const id of new Set(items.map(planDe))) {
    const d = id ? details.get(id) : undefined
    for (const l of d?.liens ?? []) {
      const cle = l.type === 'AUDIT' || l.type === 'INCIDENT' ? `${l.type}:${l.targetId}`
        : l.type === 'CONTROLE' && l.ref ? `CONTROLE:${l.ref}` : l.type === 'ANALYSE' && l.ref ? `MESURE:${l.ref}` : null
      if (!cle || couverts.has(cle) || lienEnAttente(l, d!.ajustements)) continue
      if (l.ref && l.type !== 'AUDIT' && l.type !== 'INCIDENT' && o.parents.get(cle) !== l.targetId) continue
      couverts.set(cle, d!.id)
    }
  }
  const absorbes = new Map<string, string[]>()
  for (const it of items) {
    const p = planDe(it) ? undefined : couverts.get(it.id)
    if (p) absorbes.set(p, [...(absorbes.get(p) ?? []), it.id])
  }

  const vus = new Set<string>()
  const out: ActionItem[] = []
  for (const it of items) {
    const planId = planDe(it)
    if (!planId) {
      const par = details.get(couverts.get(it.id) ?? '')
      if (par && !(o.mien?.({ porteur: it.porteur }) && !o.mien({ porteur: str(par.porteur), estPorteur: par.estPorteur }))) continue
      out.push({
        ...it, planActionId: null, origines: [{ origine: it.origine, libelle: it.titre, lien: it.lien }], ajustements: compterAjustements([]),
        lienObjet: par ? null : lienObjetDe(it, o.parents.get(it.id)), ...(par ? { couvertePar: { planActionId: par.id, titre: par.titre ?? '' } } : {}),
      })
      continue
    }
    if (vus.has(planId)) continue
    vus.add(planId)
    const d = details.get(planId)
    const lues: OrigineAction[] = []
    if (!o.porteurSeul.has(it.id)) {
      for (const l of d?.liens ?? []) {
        const lue = origines.get(`${l.type}|${l.targetId}|${l.ref ?? ''}`)
        if (lue && !lues.some(x => x.origine === lue.origine && x.libelle === lue.libelle && x.lien === lue.lien)) lues.push({ origine: lue.origine, libelle: lue.libelle, lien: lue.lien })
      }
    }
    // Principale en tête : celle de la ligne (même lien profond), à défaut la première de même origine.
    let i = it.lien ? lues.findIndex(x => x.lien === it.lien) : -1
    if (i < 0) i = lues.findIndex(x => x.origine === it.origine)
    const principale = i >= 0 ? lues.splice(i, 1)[0] : { origine: it.origine, libelle: '', lien: it.lien }
    out.push({
      ...it, ...champsDuPlan(d), origine: principale.origine, planActionId: planId, origines: [principale, ...lues], ajustements: compterAjustements(d?.ajustements, d?.estPorteur), ...(d?.estPorteur ? { estPorteur: true } : {}),
      cles: [...SOURCES_PLAN.map(s => `${s}:${planId}`).filter(c => c !== it.id), ...(absorbes.get(planId) ?? [])],
    })
  }
  return out
}

// ─── Lien selon le rôle (recette n° 22) ───
/**
 * Pas de lien vers une page que le rôle ne peut pas ouvrir (elle redirigerait sans message) : la conformité s'édite sur
 * /conformite/socle (gestionnaires), se consulte sur /conformite (lecteurs de la conformité), sinon aucun lien.
 * `lecture` : le rôle ne fait que consulter (« Voir »).
 */
export function lienSelonRole(lien: string | null, role: UserRole): { lien: string | null; lecture: boolean } {
  const lecteur = role === 'LECTEUR' || role === 'METIER'
  if (lien?.startsWith('/conformite')) {
    if (peutGererConformite(role)) return { lien, lecture: false }
    return peutLireConformite(role) ? { lien: '/conformite', lecture: true } : { lien: null, lecture: true }
  }
  return { lien, lecture: lien !== null && lecteur }
}

// ─── Action vue par son seul porteur (recette 2026-12-16) ───
/**
 * Action dont la personne est porteuse mais dont la source ne lui est pas lisible (analyse non partagée, conformité
 * fermée au rôle) : on ne livre que l'action elle-même (intitulé, porteur, échéance, statut, priorité), sans
 * description, sans lien profond ni rattachement au risque, en consultation seule.
 */
export function actionPorteurSeul(it: ActionItem): ActionItem {
  return {
    ...it, description: null, lien: null, riskItemId: null, lecture: true,
    ...(it.origines ? { origines: [{ origine: it.origine, libelle: '', lien: null }] } : {}),
  }
}

interface LienOpt { lien?: string | null }

function str(v: unknown): string | null {
  return typeof v === 'string' && v.trim() ? v.trim() : null
}
function toDate(v: unknown): Date | null {
  if (v == null || v === '') return null
  const d = v instanceof Date ? v : new Date(v as string)
  return Number.isNaN(d.getTime()) ? null : d
}

// ─── Mapping des priorités ───────────────────────────────────────────────────
// Mesure : Int 1-4 où 1 = plus prioritaire, défaut 2 (= MAJEUR, cohérent avec le
// registre). Audit/Incident : Int 1-4 où 4 = plus critique (CRITICITE_MAX).

/** Mesure (Int 1-4, 1 = plus prioritaire) → priorité unifiée CRITIQUE/MAJEUR/MODERE. */
export function mapMesurePriorite(n: unknown): ActionPriorite {
  const v = Number(n)
  if (!Number.isFinite(v) || v < 1) return 'MAJEUR'
  if (v <= 1) return 'CRITIQUE'
  if (v <= 2) return 'MAJEUR'
  return 'MODERE'
}

/** Criticité audit/incident (Int 1-4, 4 = plus critique) → priorité unifiée. */
export function mapCriticitePriorite(n: unknown): ActionPriorite {
  const v = Number(n)
  if (!Number.isFinite(v) || v < 1) return 'MAJEUR'
  if (v >= 4) return 'CRITIQUE'
  if (v >= 3) return 'MAJEUR'
  return 'MODERE'
}

// ─── Normaliseurs par source ─────────────────────────────────────────────────

export interface MesureRow {
  id: string; nom: string; statut?: unknown; priorite?: unknown
  responsable?: unknown; entite?: unknown; entiteId?: unknown; echeance?: unknown; risqueId?: unknown
  description?: unknown
}
/** Mesure de traitement (atelier 5) → ActionItem unifié (origine « risque »). */
export function normalizeMesure(row: MesureRow, opt: LienOpt = {}): ActionItem {
  const statut: RiskActionStatut =
    row.statut === 'REALISE' ? 'FAIT' : row.statut === 'EN_COURS' ? 'EN_COURS' : 'A_FAIRE'
  return {
    id: `MESURE:${row.id}`, source: 'MESURE', origine: 'risque', sourceId: row.id,
    titre: row.nom, description: str(row.description),
    porteur: str(row.responsable) ?? str(row.entite), entite: str(row.entite), entiteId: str(row.entiteId),
    echeance: toDate(row.echeance), statut, priorite: mapMesurePriorite(row.priorite),
    lien: opt.lien ?? null, riskItemId: null,
  }
}

/** Forme brute d'une action de traitement d'un RiskItem, en entrée de normalizeRiskAction. */
export interface RiskActionRow {
  id: string; intitule: string; description?: unknown; responsable?: unknown
  echeance?: unknown; statut?: unknown; priorite?: unknown; riskItemId?: unknown
  entite?: unknown; entiteId?: unknown
}
/** Action de traitement d'un RiskItem (GRC M2) → ActionItem unifié (origine « risque »). */
export function normalizeRiskAction(row: RiskActionRow, opt: LienOpt = {}): ActionItem {
  const statut: RiskActionStatut =
    row.statut === 'FAIT' ? 'FAIT' : row.statut === 'EN_COURS' ? 'EN_COURS' : 'A_FAIRE'
  const priorite: ActionPriorite =
    row.priorite === 'CRITIQUE' ? 'CRITIQUE' : row.priorite === 'MODERE' ? 'MODERE' : 'MAJEUR'
  return {
    id: `RISK_ACTION:${row.id}`, source: 'RISK_ACTION', origine: 'risque', sourceId: row.id,
    titre: row.intitule, description: str(row.description),
    porteur: str(row.responsable), entite: str(row.entite), entiteId: str(row.entiteId),
    echeance: toDate(row.echeance), statut, priorite,
    lien: opt.lien ?? null, riskItemId: str(row.riskItemId),
  }
}

/** PlanAction unifié rattaché à un risque d'analyse directe (ISO/NIST) → facette « risque ». */
export interface AnalyseRiskPlanActionRow {
  id: string; titre: string; description?: unknown; porteur?: unknown; entite?: unknown; entiteId?: unknown
  echeance?: unknown; statut?: unknown; priorite?: unknown; risqueId: string
}
export function normalizeAnalyseRiskPlanAction(row: AnalyseRiskPlanActionRow, opt: LienOpt = {}): ActionItem {
  const statut: RiskActionStatut =
    row.statut === 'FAIT' ? 'FAIT' : row.statut === 'EN_COURS' ? 'EN_COURS' : 'A_FAIRE'
  const priorite: ActionPriorite =
    row.priorite === 'CRITIQUE' ? 'CRITIQUE' : row.priorite === 'MODERE' ? 'MODERE' : 'MAJEUR'
  return {
    id: `PLAN_ACTION:${row.id}`, source: 'PLAN_ACTION', origine: 'risque', sourceId: row.id,
    titre: row.titre, description: str(row.description),
    porteur: str(row.porteur), entite: str(row.entite), entiteId: str(row.entiteId),
    echeance: toDate(row.echeance), statut, priorite,
    lien: opt.lien ?? null, riskItemId: row.risqueId,
  }
}

/** Forme brute d'un constat d'audit/régulateur, en entrée de normalizeAuditConstat. */
export interface AuditConstatRow {
  id: string; intitule: string; recommandation?: unknown; criticite?: unknown
  statut?: unknown; responsableAction?: unknown; echeance?: unknown; riskItemId?: unknown
  source?: unknown // AUDIT_INTERNE | REGULATEUR | AUDITEUR_EXTERNE (cf. lib/audit.ts)
}
/** Constat d'audit/régulateur → ActionItem unifié (origine « audit » ou « regulateur »). */
export function normalizeAuditConstat(row: AuditConstatRow, opt: LienOpt = {}): ActionItem {
  const statut: RiskActionStatut =
    row.statut === 'RESOLU' || row.statut === 'VERIFIE' || row.statut === 'ACCEPTE' ? 'FAIT'
      : row.statut === 'EN_COURS' ? 'EN_COURS' : 'A_FAIRE'
  return {
    id: `AUDIT:${row.id}`, source: 'AUDIT', origine: row.source === 'REGULATEUR' ? 'regulateur' : 'audit', sourceId: row.id,
    titre: row.intitule, description: str(row.recommandation),
    porteur: str(row.responsableAction), entite: null, entiteId: null,
    echeance: toDate(row.echeance), statut, priorite: mapCriticitePriorite(row.criticite),
    lien: opt.lien ?? null, riskItemId: str(row.riskItemId),
  }
}

/** Forme brute d'une anomalie de contrôle permanent, en entrée de normalizeControleAnomalie. */
export interface ControleAnomalieRow {
  id: string; controleNom: string; constat?: unknown; dateRealisation?: unknown
  responsable?: unknown; entite?: unknown; entiteId?: unknown
}
/** Anomalie de contrôle permanent (M3) → ActionItem unifié (origine « controle », à faire). */
export function normalizeControleAnomalie(row: ControleAnomalieRow, opt: LienOpt = {}): ActionItem {
  return {
    id: `CONTROLE:${row.id}`, source: 'CONTROLE', origine: 'controle', sourceId: row.id,
    titre: `${row.controleNom} — anomalie`, description: str(row.constat),
    porteur: str(row.responsable), entite: str(row.entite), entiteId: str(row.entiteId),
    // Recette n° 31 : la date d'exécution n'est pas une échéance — l'action naîtrait « En retard ». Sans échéance.
    echeance: null, statut: 'A_FAIRE', priorite: 'MAJEUR',
    lien: opt.lien ?? null, riskItemId: null,
  }
}

/** Forme brute d'un incident, en entrée de normalizeIncident (un incident REJETE est écarté). */
export interface IncidentRow {
  id: string; intitule: string; statut?: unknown; impactEstime?: unknown
  entite?: unknown; entiteId?: unknown; echeance?: unknown; riskItemId?: unknown; description?: unknown
}
/** Renvoie null pour un incident REJETE (hors plans d'action). */
export function normalizeIncident(row: IncidentRow, opt: LienOpt = {}): ActionItem | null {
  if (row.statut === 'REJETE') return null
  const statut: RiskActionStatut =
    row.statut === 'CLOTURE' ? 'FAIT' : row.statut === 'QUALIFIE' ? 'EN_COURS' : 'A_FAIRE'
  return {
    id: `INCIDENT:${row.id}`, source: 'INCIDENT', origine: 'incident', sourceId: row.id,
    // Recette n° 34 : sans les rubriques vides du gabarit de déclaration (« À compléter : - … : »).
    titre: row.intitule, description: sansRubriquesVides(str(row.description)),
    porteur: str(row.entite), entite: str(row.entite), entiteId: str(row.entiteId),
    echeance: toDate(row.echeance), statut, priorite: mapCriticitePriorite(row.impactEstime),
    lien: opt.lien ?? null, riskItemId: str(row.riskItemId),
  }
}

/** Forme brute d'une mesure d'écosystème (partie prenante), en entrée de normalisation. */
export interface EcosystemeMesureRow {
  id: string; nom: string; description?: unknown; type?: unknown
  priorite?: unknown; statut?: unknown; partiePrenante?: unknown
}
/**
 * Mesure d'écosystème (Atelier 3, stockée en JSON sur les scénarios). Priorité
 * 'P1'..'P4' → canonique ; rattachée à un prestataire (porté dans `entite`). Même
 * origine « risque » qu'une mesure d'analyse — le lien profond mène à l'atelier 3.
 */
export function normalizeEcosystemeMesure(row: EcosystemeMesureRow, opt: LienOpt = {}): ActionItem {
  const statut: RiskActionStatut =
    row.statut === 'REALISE' || row.statut === 'FAIT' ? 'FAIT' : row.statut === 'EN_COURS' ? 'EN_COURS' : 'A_FAIRE'
  const p = String(row.priorite ?? '')
  const priorite: ActionPriorite = p === 'P1' || p === '1' ? 'CRITIQUE' : p === 'P2' || p === '2' ? 'MAJEUR' : 'MODERE'
  return {
    id: `MESURE:eco-${row.id}`, source: 'MESURE', origine: 'risque', sourceId: `eco-${row.id}`,
    titre: String(row.nom ?? ''), description: str(row.description),
    porteur: null, entite: str(row.partiePrenante), entiteId: null,
    echeance: null, statut, priorite,
    lien: opt.lien ?? null, riskItemId: null,
  }
}

/** Forme brute d'un PlanAction ORPHELIN (créé sans lien d'origine), en entrée de normalisation. */
export interface OrphanPlanActionRow {
  id: string; titre: string; description?: unknown; porteur?: unknown; entite?: unknown; entiteId?: unknown
  echeance?: unknown; statut?: unknown; priorite?: unknown
}
/**
 * Action ORPHELINE : un PlanAction sans aucun lien (ni risque, ni conformité, ni
 * contrôle…). À signaler et à éditer directement — elle ne se rattache à aucune
 * source. Statut/priorité canoniques.
 */
export function normalizeOrphanPlanAction(row: OrphanPlanActionRow, opt: LienOpt = {}): ActionItem {
  const statut: RiskActionStatut =
    row.statut === 'FAIT' ? 'FAIT' : row.statut === 'EN_COURS' ? 'EN_COURS' : 'A_FAIRE'
  const priorite: ActionPriorite =
    row.priorite === 'CRITIQUE' ? 'CRITIQUE' : row.priorite === 'MODERE' ? 'MODERE' : 'MAJEUR'
  return {
    id: `PLAN_ACTION:${row.id}`, source: 'PLAN_ACTION', origine: 'orpheline', sourceId: row.id,
    titre: row.titre, description: str(row.description),
    porteur: str(row.porteur), entite: str(row.entite), entiteId: str(row.entiteId),
    echeance: toDate(row.echeance), statut, priorite,
    lien: opt.lien ?? null, riskItemId: null,
  }
}

/**
 * Plan d'action rattaché à une origine par un lien polymorphe sans liste propre (test de résilience, préconisation,
 * incident, audit, contrôle, analyse) : même forme que l'orpheline mais avec son origine métier et son lien profond,
 * pour qu'il apparaisse dans la vue unifiée.
 */
export function normalizeLinkedPlanAction(row: OrphanPlanActionRow, origine: Exclude<ActionOrigine, 'orpheline'>, opt: LienOpt = {}): ActionItem {
  return { ...normalizeOrphanPlanAction(row, opt), origine }
}

/** Forme brute d'un traitement de conformité (plan d'action), en entrée de normalisation. */
export interface ConformiteTraitementRow {
  id: string; intitule: string; description?: unknown; responsable?: unknown
  echeance?: unknown; statut?: unknown; referentiel?: unknown; refs?: unknown
}
/**
 * Traitement « plan d'action » d'un écart de conformité. Statut socle
 * EN_COURS | FAIT | CLOTURE → canonique (CLOTURE compte comme FAIT). Pas de
 * priorité au niveau conformité → MAJEUR par défaut.
 */
export function normalizeConformiteTraitement(row: ConformiteTraitementRow, opt: LienOpt = {}): ActionItem {
  const statut: RiskActionStatut =
    row.statut === 'FAIT' || row.statut === 'CLOTURE' ? 'FAIT' : row.statut === 'EN_COURS' ? 'EN_COURS' : 'A_FAIRE'
  return {
    id: `CONFORMITE:${row.id}`, source: 'CONFORMITE', origine: 'conformite', sourceId: row.id,
    titre: row.intitule, description: str(row.description),
    porteur: str(row.responsable), entite: null, entiteId: null,
    echeance: toDate(row.echeance), statut, priorite: 'MAJEUR',
    lien: opt.lien ?? null, riskItemId: null,
  }
}

// ─── Filtre / tri / synthèse ─────────────────────────────────────────────────

// Fenêtre d'échéance (reprise de l'ancienne page /actions) : en retard, sous 7j,
// sous 30j (hors retard), ou sans échéance.
export type EcheanceBucket = 'retard' | 'semaine' | 'mois' | 'sans'

/** Critères de filtre à facettes de la vue unifiée des plans d'action (source/origine/priorité/statut/échéance/porteur/q). */
export interface ActionItemFiltre {
  source?: ActionSource
  origine?: ActionOrigine // facette métier (risque / conformité / contrôle / audit / régulateur / incident)
  priorite?: ActionPriorite
  statut?: RiskActionStatut | 'EN_RETARD'
  porteur?: string
  echeanceBucket?: EcheanceBucket
  q?: string
  categorie?: ActionCategorie // lot S2
  axe?: string // identifiant d'axe, ou AXE_NON_RATTACHE
}

/** Fenêtre d'échéance d'un item (retard dérivé de l'échéance vs statut effectif). */
export function matchEcheanceBucket(it: ActionItem, bucket: EcheanceBucket, now: Date): boolean {
  const enRetard = effectiveStatut(it, now) === 'EN_RETARD'
  if (bucket === 'retard') return enRetard
  if (bucket === 'sans') return it.echeance == null
  if (it.echeance == null || enRetard) return false
  const days = (it.echeance.getTime() - now.getTime()) / 86_400_000
  if (bucket === 'semaine') return days <= 7
  if (bucket === 'mois') return days <= 30
  return true
}

import { effectiveStatut } from './risk-action'

/** Applique les filtres à facettes (source/origine/priorité/statut/échéance/porteur/q) de la vue /actions. */
export function filterActionItems(items: ActionItem[], f: ActionItemFiltre, now: Date): ActionItem[] {
  const porteur = f.porteur?.trim().toLowerCase()
  const q = f.q?.trim().toLowerCase()
  return items.filter((it) => {
    if (f.source && it.source !== f.source) return false
    if (f.origine && !originesDe(it).includes(f.origine)) return false
    if (f.priorite && it.priorite !== f.priorite) return false
    if (f.statut && effectiveStatut(it, now) !== f.statut) return false
    if (f.echeanceBucket && !matchEcheanceBucket(it, f.echeanceBucket, now)) return false
    // Catégorie de l'action, ou celle d'une de ses autres origines.
    if (f.categorie && (it.categorie ?? categorieAction(it)) !== f.categorie
      && !originesDe(it).slice(1).some(origine => categorieAction({ origine }) === f.categorie)) return false
    if (f.axe) {
      const axes = it.axes ?? []
      if (f.axe === AXE_NON_RATTACHE ? axes.length > 0 : !axes.some(a => a.axeId === f.axe)) return false
    }
    if (porteur && !((it.porteur ?? '').toLowerCase().includes(porteur) || (it.entite ?? '').toLowerCase().includes(porteur))) return false
    if (q && !(it.titre.toLowerCase().includes(q) || (it.description ?? '').toLowerCase().includes(q))) return false
    return true
  })
}

const PRIORITE_ORDRE: Record<ActionPriorite, number> = { CRITIQUE: 0, MAJEUR: 1, MODERE: 2 }

/** Tri : retards d'abord, puis priorité décroissante, puis échéance croissante (nulls en fin). */
export function sortActionItems(items: ActionItem[], now: Date): ActionItem[] {
  return [...items].sort((a, b) => {
    const ra = effectiveStatut(a, now) === 'EN_RETARD' ? 0 : 1
    const rb = effectiveStatut(b, now) === 'EN_RETARD' ? 0 : 1
    if (ra !== rb) return ra - rb
    if (PRIORITE_ORDRE[a.priorite] !== PRIORITE_ORDRE[b.priorite]) return PRIORITE_ORDRE[a.priorite] - PRIORITE_ORDRE[b.priorite]
    const ea = a.echeance ? a.echeance.getTime() : Infinity
    const eb = b.echeance ? b.echeance.getTime() : Infinity
    return ea - eb
  })
}

/** Synthèse (total / faits / en cours / à faire / en retard / taux) d'une liste d'ActionItem. */
export function summarizeActionItems(items: ActionItem[], now: Date): ActionsSummary {
  return summarizeActions(items, now)
}
