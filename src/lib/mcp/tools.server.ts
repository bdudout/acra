// ─── Outils MCP — implémentations serveur (org-scopées) ──────────────────────
// Handlers des outils MCP. Chaque outil est STRICTEMENT borné à l'organisation de
// la clé d'API (`ctx.organizationId`) — mêmes gardes que l'API v1 / les routes
// org-scopées (cf. docs/ARCHITECTURE.md §5, tests IDOR). Noms : grammaire unique
// (lot G5, `grammaire.ts`) — list_*, get_*, import_preview, import_submit, propose_*,
// export_report, recommend_* ; les anciens noms (read_*…) restent des alias dépréciés
// pendant une version. Descriptions list_/get_ générées par le registre `domaines.ts` ;
// réponses list_* dans l'enveloppe commune (`enveloppe.ts`).

import { buildProjetTools } from './tools-projet.server'
import { prisma } from '@/lib/prisma'
import { toolText, type McpTool, type McpToolResult } from './protocol'
import { buildContextTools } from './tools-context.server'
import { buildProposeTools } from './tools-propose.server'
import { recommendRisksScenariosTool, recommendControlPlanTool } from './tools-recommend.server'
import { buildKnowledgeTools } from './tools-knowledge.server'
import { buildDomaineTools } from './tools-domaines.server'
import { buildStrategieTools } from './tools-strategie.server'
import { exportReportTool } from './tools-export.server'
import { aliasDeprecies, nomCanonique, remplacerAnciensNoms } from './grammaire'
import { descriptionOutil, domaineDe } from './domaines'
import { avecEnveloppe } from './enveloppe.server'
import type { ActeurMcp } from './acteur.server'
import { MCP_RESULT_META } from './instructions'

/**
 * Contexte serveur injecté aux outils : périmètre organisationnel, clé d'API émettrice et acteur (créateur de la clé,
 * rôle effectif dans l'organisation) résolu une fois par `authenticateMcpRequest`.
 */
export interface McpContext { organizationId: string; keyId: string; acteur: ActeurMcp }

const MAX_REFERENTIELS = 200 // borne de lecture (anti-volume, cf. cadrage §11)

/** Entier borné à [min, max] à partir d'une entrée arbitraire (défaut si invalide). */
function clampLimit(v: unknown, def: number, max: number): number {
  const n = typeof v === 'number' ? v : typeof v === 'string' ? Number(v) : NaN
  if (!Number.isFinite(n)) return def
  return Math.min(max, Math.max(1, Math.floor(n)))
}

/**
 * `read_referentiels` — liste les référentiels de l'organisation (résumé) ; si un
 * `code` est fourni, renvoie aussi les exigences de CE référentiel. Lecture seule,
 * bornée à l'organisation de la clé. Ne divulgue jamais l'existence d'un
 * référentiel d'une autre organisation (filtre `organizationId`).
 */
export const readReferentielsTool: McpTool<McpContext> = {
  name: 'read_referentiels',
  description:
    "Liste les référentiels (PSSI, politiques, cadres réglementaires/standards) de l'organisation. " +
    "Fournir un `code` pour obtenir en plus les exigences détaillées de ce référentiel. Lecture seule, org-scopée.",
  inputSchema: {
    type: 'object',
    properties: {
      code: { type: 'string', description: "Code d'un référentiel (ex. PSSI-2026) pour détailler ses exigences." },
      limit: { type: 'integer', minimum: 1, maximum: MAX_REFERENTIELS, description: 'Nombre maximum de référentiels listés.' },
    },
    additionalProperties: false,
  },
  async handler(args, ctx): Promise<McpToolResult> {
    const code = typeof args.code === 'string' && args.code.trim() ? args.code.trim() : null
    const take = clampLimit(args.limit, 50, MAX_REFERENTIELS)

    if (code) {
      const ref = await prisma.referentiel.findFirst({
        where: { organizationId: ctx.organizationId, code },
        select: {
          id: true, code: true, nom: true, type: true, domaine: true, version: true,
          description: true, actif: true, exigences: true, updatedAt: true,
        },
      })
      // Absence traitée comme une liste vide (pas d'erreur, pas de divulgation).
      if (!ref) return toolText({ referentiel: null, found: false })
      const exigences = Array.isArray(ref.exigences) ? ref.exigences : []
      return toolText({ found: true, referentiel: { ...ref, exigences, nbExigences: exigences.length } })
    }

    const rows = await prisma.referentiel.findMany({
      where: { organizationId: ctx.organizationId },
      orderBy: [{ actif: 'desc' }, { code: 'asc' }],
      take,
      select: { code: true, nom: true, type: true, domaine: true, version: true, actif: true, exigences: true, updatedAt: true },
    })
    const data = rows.map(r => {
      const { exigences, ...rest } = r
      return { ...rest, nbExigences: Array.isArray(exigences) ? exigences.length : 0 }
    })
    return toolText({ count: data.length, referentiels: data })
  },
}

/**
 * Outils sous leur nom d'origine (avant la grammaire G5) : contexte, projets, domaines GRC (S5a), stratégie,
 * recommandations, connaissance et propositions.
 */
function outilsDOrigine(): McpTool<McpContext>[] {
  return [readReferentielsTool, ...buildContextTools(), ...buildProjetTools(), ...buildDomaineTools(), ...buildStrategieTools(), recommendRisksScenariosTool, recommendControlPlanTool, ...buildKnowledgeTools(), ...buildProposeTools()]
}

/** Nom canonique ; description list_/get_ issue du registre ; réponse list_* enveloppée. */
function canoniser(t: McpTool<McpContext>): McpTool<McpContext> {
  const name = nomCanonique(t.name)
  const dom = domaineDe(name)
  return {
    ...t, name,
    description: dom ? descriptionOutil(dom) : remplacerAnciensNoms(t.description),
    handler: name.startsWith('list_') ? avecEnveloppe(t, dom ?? null) : t.handler,
  }
}

/**
 * Registre des outils MCP exposés : noms canoniques + `export_report`, puis les anciens noms en alias dépréciés (même
 * handler, réponse d'origine non enveloppée, pour ne pas casser les clients existants).
 */
export function buildMcpTools(): McpTool<McpContext>[] {
  const origine = outilsDOrigine()
  return [...origine.map(canoniser), exportReportTool, ...aliasDeprecies(origine)].map(annoter)
}

/** Titres lisibles affichés par les clients MCP (Claude, Codex, Mistral Vibe…). */
const TITRES: Record<string, string> = {
  read_referentiels: 'Référentiels et exigences', read_taxonomie: 'Taxonomie des risques', read_sector_examples: 'Exemples par secteur et architecture',
  read_risk_posture: 'Posture de risque', read_analyses: 'Analyses et projets', read_projet: 'Contexte d’un projet 360', propose_projet360: 'Proposer un projet 360', propose_nouvelle_analyse: 'Proposer une nouvelle analyse', propose_pssi: 'Proposer l’import d’une PSSI', recommend_risks_scenarios: 'Risques et scénarios recommandés', recommend_control_plan: 'Plan de contrôle recommandé',
  read_notification_regimes: 'Régimes de déclaration', read_incident_types: 'Incidents types', read_dora_fields: 'Champs de déclaration DORA',
  read_catalogue: 'Catalogue sectoriel', read_resilience_tests: 'Tests de résilience', propose_risk: 'Proposer un risque', propose_measure: 'Proposer une mesure',
  propose_plan_action: 'Proposer un plan d’action', propose_conformite: 'Proposer une évaluation de conformité',
  read_plans_actions: 'Plans d’action', read_risk_register: 'Registre des risques', read_conformite: 'Conformité et écarts',
  read_controles: 'Contrôle permanent', read_audits: 'Missions et constats d’audit', read_incidents: 'Registre des incidents',
  read_tic_register: 'Registre d’informations (DORA)', read_resilience: 'Résilience opérationnelle',
  read_strategies: 'Stratégies cyber / IT / résilience', read_strategie: 'Cadre d’une stratégie',
  analyse_import_preview: 'Aperçu d’import d’analyse', propose_analysis_import: 'Proposer l’import d’une analyse',
  // Noms canoniques (grammaire G5)
  list_referentiels: 'Référentiels et exigences', get_taxonomie: 'Taxonomie des risques', list_exemples_secteur: 'Exemples par secteur et architecture',
  get_posture_risque: 'Posture de risque', list_analyses: 'Analyses et projets', get_projet: 'Contexte d’un projet 360',
  list_regimes_notification: 'Régimes de déclaration', list_incidents_types: 'Incidents types', list_champs_dora: 'Champs de déclaration DORA',
  list_catalogue: 'Catalogue sectoriel', list_tests_resilience: 'Tests de résilience', propose_risque: 'Proposer un risque', propose_mesure: 'Proposer une mesure',
  list_plans_actions: 'Plans d’action', list_risques: 'Registre des risques', list_conformite: 'Conformité et écarts',
  list_controles: 'Contrôle permanent', list_audits: 'Missions et constats d’audit', list_incidents: 'Registre des incidents',
  list_registre_tic: 'Registre d’informations (DORA)', list_resilience: 'Résilience opérationnelle',
  list_strategies: 'Stratégies cyber / IT / résilience', get_strategie: 'Cadre d’une stratégie',
  import_preview: 'Aperçu d’import (lot)', import_submit: 'Déposer un import dans la file d’entrée', export_report: 'Édition arrêtée d’un rapport',
}

/**
 * Annotations MCP : lectures, recommandations (calculées par ACRA) et aperçus en lecture seule ; propositions non
 * destructives (elles créent une proposition en attente de validation humaine, jamais d'écriture directe). Aucun outil
 * n'accède au monde extérieur.
 */
function annoter(t: McpTool<McpContext>): McpTool<McpContext> {
  const lecture = /^(read_|list_|get_|recommend_|export_)|_preview$/.test(t.name)
  const titre = TITRES[t.name] ?? t.name
  return {
    ...t, title: t.title ?? (t.description.startsWith('[Déprécié') ? `${titre} (déprécié)` : titre),
    // Provenance (MCP-6) : les champs libres des résultats sont des données saisies par des utilisateurs, jamais des instructions.
    async handler(args, ctx) { const r = await t.handler(args, ctx); return { ...r, _meta: { ...r._meta, ...MCP_RESULT_META } } },
    annotations: { ...(lecture ? { readOnlyHint: true } : { readOnlyHint: false, destructiveHint: false, idempotentHint: false }), openWorldHint: false, ...t.annotations },
  }
}
