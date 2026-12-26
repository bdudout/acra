// ─── Socle GRC — M2 : consolidation (roll-up) de la posture risque + action ──
// Agrège le registre et les plans d'action d'un SOUS-ARBRE d'organisations pour
// une vue « direction / groupe » : total consolidé + ventilation par entité.
// Logique PURE : chaque risque est classé avec l'échelle de SA propre organisation.

import { classeurParOrganisation, compterNiveaux, cotationRetenue, estNiveauHaut, type Classeur, type CompteNiveau, type NiveauDeRisque, type RisqueDeuxCotations, type ScaleConfig } from './risk-scale'
import { summarizeActions, type ActionLike, type ActionsSummary } from './risk-action'

/** Vue minimale d'un risque pour le roll-up (org + cotation), sans les détails. */
export interface RiskLite extends RisqueDeuxCotations {
  organizationId: string
}

/** Échelles de la consolidation : classeur par organisation, et échelle d'affichage des compteurs (organisation active). */
export interface EchellesPosture { classeurDe: (orgId?: string | null) => Classeur; affichage?: Partial<ScaleConfig> | null }
const ECHELLES_DEFAUT: EchellesPosture = { classeurDe: classeurParOrganisation(() => null) }

// Palier de posture d'un risque : basé sur le RÉSIDUEL s'il est coté, sinon
// l'inhérent, sinon null (non coté). (Le résiduel reflète l'exposition réelle.)
export function posture(r: RiskLite, e: EchellesPosture = ECHELLES_DEFAUT): NiveauDeRisque | null {
  return e.classeurDe(r.organizationId)(cotationRetenue(r))
}

/**
 * Totaux de posture : total, un compteur par palier (`niveaux`, échelle d'affichage) et trois regroupements conservés
 * pour les contrats existants : `eleve` = paliers hauts (Majeur et Critique), `moyen` = intermédiaires, `faible` = le plus bas.
 */
export interface RiskTotals {
  total: number
  niveaux: CompteNiveau[]
  eleve: number
  moyen: number
  faible: number
  nonCote: number
}

/** Consolide la posture risque : total et répartition par palier. */
export function rollupRisks(risks: RiskLite[], e: EchellesPosture = ECHELLES_DEFAUT): RiskTotals {
  const classes = risks.map(r => posture(r, e))
  const cotes = classes.filter(n => n !== null)
  const eleve = cotes.filter(estNiveauHaut).length
  const faible = cotes.filter(n => n.tier === 'faible').length
  return { total: risks.length, niveaux: compterNiveaux(classes, e.affichage), eleve, moyen: cotes.length - eleve - faible, faible, nonCote: risks.length - cotes.length }
}

/** Vue minimale d'une organisation (id + nom) pour la consolidation. */
export interface OrgLite { id: string; nom: string }
/** Action de traitement rattachée à une organisation (pour ventiler par org). */
export interface ScopedAction extends ActionLike { organizationId: string }

/** Posture consolidée d'une organisation : totaux risques + avancement des actions. */
export interface OrgPosture {
  orgId: string
  orgNom: string
  risques: RiskTotals
  actions: ActionsSummary
}

// Ventile la posture PAR organisation (chaque entité avec ses propres risques et
// actions), triée du plus exposé au moins exposé : risques des paliers hauts, puis actions
// en retard, puis volume. Une organisation sans risque n'apparaît pas.
export function rollupByOrg(orgs: OrgLite[], risks: RiskLite[], actions: ScopedAction[], now: Date, e: EchellesPosture = ECHELLES_DEFAUT): OrgPosture[] {
  const nom = new Map(orgs.map(o => [o.id, o.nom]))
  const risksByOrg = new Map<string, RiskLite[]>()
  for (const r of risks) {
    const arr = risksByOrg.get(r.organizationId) ?? []
    arr.push(r); risksByOrg.set(r.organizationId, arr)
  }
  const actionsByOrg = new Map<string, ScopedAction[]>()
  for (const a of actions) {
    const arr = actionsByOrg.get(a.organizationId) ?? []
    arr.push(a); actionsByOrg.set(a.organizationId, arr)
  }

  const rows: OrgPosture[] = []
  for (const [orgId, orgRisks] of risksByOrg) {
    rows.push({
      orgId,
      orgNom: nom.get(orgId) ?? orgId,
      risques: rollupRisks(orgRisks, e),
      actions: summarizeActions(actionsByOrg.get(orgId) ?? [], now),
    })
  }
  return rows.sort((a, b) =>
    b.risques.eleve - a.risques.eleve ||
    b.actions.enRetard - a.actions.enRetard ||
    b.risques.total - a.risques.total ||
    a.orgNom.localeCompare(b.orgNom),
  )
}
