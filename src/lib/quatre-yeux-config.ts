// ─── Configuration du contrôle quatre yeux (D10/D11, lot G2c-1) ─────────────────────────────────────────────────────
// Réglage à 3 niveaux par organisation, surplombé par la politique d'instance (module `quatreYeux`) :
//  • ACTIF     : tout le périmètre du quatre yeux (D1) ;
//  • LIMITE    : seulement les actions cochées par l'ADMIN (ACTIONS_QUATRE_YEUX) ;
//  • DESACTIVE : aucune (défaut).
// La valeur effective se résout en un seul point (getOrgConfig → applyInstancePolicy) ; le code métier interroge
// `quatreYeuxCouvre(cfg, action)`. Module PUR (testé : quatre-yeux-config.test.ts).
import type { ModulePolicy } from './module-policy'

export const NIVEAUX_QUATRE_YEUX = ['ACTIF', 'LIMITE', 'DESACTIVE'] as const
export type NiveauQuatreYeux = typeof NIVEAUX_QUATRE_YEUX[number]

/**
 * Actions couvrables en mode LIMITE. INCIDENT, CONTRAT_TIC, PROCESSUS, RISK_ITEM : validation qualité de la donnée ;
 * ANALYSE : risques d'analyse, validés au global (D11) ; les suivantes : demandes de double validation
 * (ACCEPTATION_ECART_CONFORMITE : acceptation du risque d'un écart de conformité, recette 2026-12-16 C-5).
 */
export const ACTIONS_QUATRE_YEUX = ['INCIDENT', 'CONTRAT_TIC', 'PROCESSUS', 'ANALYSE', 'RISK_ITEM', 'ACCEPTATION_RISQUES_ANALYSE', 'ACCEPTATION_RISQUE_REGISTRE', 'SUPPRESSION_CONTRAT_TIC', 'ACCEPTATION_ECART_CONFORMITE'] as const
export type ActionQuatreYeux = typeof ACTIONS_QUATRE_YEUX[number]

export function estNiveauQuatreYeux(x: unknown): x is NiveauQuatreYeux {
  return typeof x === 'string' && (NIVEAUX_QUATRE_YEUX as readonly string[]).includes(x)
}

/** Ne garde que les actions connues, sans doublon (ordre de saisie conservé). */
export function nettoyerActionsQuatreYeux(actions: unknown): ActionQuatreYeux[] {
  if (!Array.isArray(actions)) return []
  const out: ActionQuatreYeux[] = []
  for (const a of actions) {
    if (typeof a === 'string' && (ACTIONS_QUATRE_YEUX as readonly string[]).includes(a) && !out.includes(a as ActionQuatreYeux)) out.push(a as ActionQuatreYeux)
  }
  return out
}

/** Niveau et actions nettoyés ; la politique d'instance prime (FORCE_ON → ACTIF, FORCE_OFF → DESACTIVE). */
export function resoudreQuatreYeux(niveauBrut: unknown, actionsBrutes: unknown, policy?: ModulePolicy | null): { niveau: NiveauQuatreYeux; actions: ActionQuatreYeux[] } {
  const actions = nettoyerActionsQuatreYeux(actionsBrutes)
  if (policy === 'FORCE_ON') return { niveau: 'ACTIF', actions }
  if (policy === 'FORCE_OFF') return { niveau: 'DESACTIVE', actions }
  return { niveau: estNiveauQuatreYeux(niveauBrut) ? niveauBrut : 'DESACTIVE', actions }
}

/** L'action est-elle soumise au quatre yeux ? ACTIF : oui ; LIMITE : si cochée ; DESACTIVE : non. */
export function quatreYeuxCouvre(cfg: { quatreYeuxNiveau: string; quatreYeuxActions: readonly string[] }, action: ActionQuatreYeux): boolean {
  if (cfg.quatreYeuxNiveau === 'ACTIF') return true
  if (cfg.quatreYeuxNiveau === 'LIMITE') return cfg.quatreYeuxActions.includes(action)
  return false
}

/** Action correspondant à une cible de validation qualité : un risque d'analyse relève de ANALYSE (validé au global). */
export function actionQuatreYeuxDeCible(cibleType: 'INCIDENT' | 'CONTRAT_TIC' | 'PROCESSUS' | 'RISQUE' | 'RISK_ITEM' | 'ANALYSE'): ActionQuatreYeux {
  return cibleType === 'RISQUE' ? 'ANALYSE' : cibleType
}

/**
 * Champs du quatre yeux acceptés par le PUT de la configuration d'organisation : niveau dans l'énumération, actions
 * nettoyées, validation systématique booléenne. Compat : un `doubleValidationActive` booléen devient ACTIF / DESACTIVE
 * (un `quatreYeuxNiveau` explicite prime).
 */
export function champsQuatreYeuxDepuisCorps(body: unknown): { quatreYeuxNiveau?: NiveauQuatreYeux; quatreYeuxActions?: ActionQuatreYeux[]; validationAnalyseSystematique?: boolean } {
  const out: { quatreYeuxNiveau?: NiveauQuatreYeux; quatreYeuxActions?: ActionQuatreYeux[]; validationAnalyseSystematique?: boolean } = {}
  if (!body || typeof body !== 'object') return out
  const b = body as Record<string, unknown>
  if (typeof b.doubleValidationActive === 'boolean') out.quatreYeuxNiveau = b.doubleValidationActive ? 'ACTIF' : 'DESACTIVE'
  if (estNiveauQuatreYeux(b.quatreYeuxNiveau)) out.quatreYeuxNiveau = b.quatreYeuxNiveau
  if (Array.isArray(b.quatreYeuxActions)) out.quatreYeuxActions = nettoyerActionsQuatreYeux(b.quatreYeuxActions)
  if (typeof b.validationAnalyseSystematique === 'boolean') out.validationAnalyseSystematique = b.validationAnalyseSystematique
  return out
}

/** Champs du quatre yeux tracés au journal d'audit avec leur valeur avant / après. */
export const CHAMPS_QUATRE_YEUX = ['quatreYeuxNiveau', 'quatreYeuxActions', 'validationAnalyseSystematique'] as const

/**
 * Avant / après des champs du quatre yeux réellement écrits (`data`), à partir de la ligne lue AVANT l'écriture
 * (`avant` null = l'organisation n'avait pas de ligne). null si aucun de ces champs n'est écrit.
 */
export function avantApresQuatreYeux(avant: Record<string, unknown> | null, data: Record<string, unknown>): Record<string, { avant: unknown; apres: unknown }> | null {
  const out: Record<string, { avant: unknown; apres: unknown }> = {}
  for (const k of CHAMPS_QUATRE_YEUX) {
    if (k in data) out[k] = { avant: avant?.[k] ?? null, apres: data[k] }
  }
  return Object.keys(out).length ? out : null
}
