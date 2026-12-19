// ─── Grammaire MCP unique (lot G5, PUR) ──────────────────────────────────────
// Spec docs/specs/puits-donnees-golden-reporting.md §7.1 : sept verbes — list_<domaine>, get_<objet>, import_preview,
// import_submit (→ tampon), propose_<objet> (→ tampon), export_report, recommend_<sujet>. Les anciens noms restent
// appelables pendant une version comme ALIAS dépréciés (même handler, même réponse qu'avant), puis seront retirés.
// Un nom ne change que s'il ne respecte pas la grammaire.
import type { McpTool } from './protocol'

const GRAMMAIRE = /^(?:(?:list|get|propose|recommend)_[a-z0-9]+(?:_[a-z0-9]+)*|import_preview|import_submit|export_report)$/

/** Vrai si `nom` suit l'un des sept verbes de la grammaire. */
export function respecteGrammaire(nom: string): boolean {
  return GRAMMAIRE.test(nom)
}

/** Ancien nom → nom canonique, pour TOUS les outils exposés (les noms déjà conformes sont identiques). */
export const CORRESPONDANCE: Readonly<Record<string, string>> = {
  // Lectures d'une liste (domaines, référentiels, connaissance)
  read_referentiels: 'list_referentiels',
  read_sector_examples: 'list_exemples_secteur',
  read_analyses: 'list_analyses',
  read_plans_actions: 'list_plans_actions',
  read_risk_register: 'list_risques',
  read_conformite: 'list_conformite',
  read_controles: 'list_controles',
  read_audits: 'list_audits',
  read_incidents: 'list_incidents',
  read_tic_register: 'list_registre_tic',
  read_resilience: 'list_resilience',
  read_strategies: 'list_strategies',
  read_notification_regimes: 'list_regimes_notification',
  read_incident_types: 'list_incidents_types',
  read_dora_fields: 'list_champs_dora',
  read_catalogue: 'list_catalogue',
  read_resilience_tests: 'list_tests_resilience',
  // Lectures d'un objet complet
  read_taxonomie: 'get_taxonomie',
  read_risk_posture: 'get_posture_risque',
  read_projet: 'get_projet',
  read_strategie: 'get_strategie',
  // Recommandations (inchangées)
  recommend_risks_scenarios: 'recommend_risks_scenarios',
  recommend_control_plan: 'recommend_control_plan',
  // Import en lot (tampon)
  analyse_import_preview: 'import_preview',
  propose_analysis_import: 'import_submit',
  // Propositions unitaires (tampon)
  propose_risk: 'propose_risque',
  propose_measure: 'propose_mesure',
  propose_plan_action: 'propose_plan_action',
  propose_conformite: 'propose_conformite',
  propose_projet360: 'propose_projet360',
  propose_nouvelle_analyse: 'propose_nouvelle_analyse',
  propose_pssi: 'propose_pssi',
}

const INVERSE: Readonly<Record<string, string>> = Object.fromEntries(
  Object.entries(CORRESPONDANCE).filter(([a, n]) => a !== n).map(([a, n]) => [n, a]),
)

/** Nom canonique d'un outil (inchangé s'il est inconnu de la table). */
export function nomCanonique(nom: string): string {
  return CORRESPONDANCE[nom] ?? nom
}

/** Ancien nom déprécié d'un nom canonique, ou null s'il n'a pas changé. */
export function ancienNom(canonique: string): string | null {
  return INVERSE[canonique] ?? null
}

/** Préfixe de description d'un alias déprécié. */
export function prefixeDeprecie(canonique: string): string {
  return `[Déprécié — utiliser ${canonique}, retiré à la prochaine version] `
}

const ANCIENS = Object.keys(INVERSE).map(n => INVERSE[n]).sort((a, b) => b.length - a.length)
const MOTIF_ANCIENS = new RegExp(`\\b(${ANCIENS.join('|')})\\b`, 'g')

/** Remplace, dans un texte (description, consignes), chaque ancien nom d'outil par son nom canonique. */
export function remplacerAnciensNoms(texte: string): string {
  return texte.replace(MOTIF_ANCIENS, m => nomCanonique(m))
}

/**
 * Un outil ALIAS par ancien nom : même handler (donc même réponse qu'avant la grammaire), description préfixée par
 * l'avis de dépréciation. `tools` = outils sous leur nom d'origine ; les noms déjà conformes ne produisent pas d'alias.
 */
export function aliasDeprecies<Ctx>(tools: readonly McpTool<Ctx>[]): McpTool<Ctx>[] {
  return tools.filter(t => nomCanonique(t.name) !== t.name).map(t => ({
    ...t,
    description: prefixeDeprecie(nomCanonique(t.name)) + t.description,
  }))
}
