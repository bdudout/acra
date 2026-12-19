// Matrice d'isolation MCP (cliquet) : tout outil exposé doit être déclaré ici avec sa nature et le test qui prouve son
// isolation par organisation. Un nouvel outil sans entrée fait échouer ce test : on ne livre pas d'outil sans preuve.
import { describe, expect, it, vi } from 'vitest'
import { existsSync } from 'node:fs'
import { join } from 'node:path'

// Base simulée : chaque requête est enregistrée (modèle, méthode, arguments) et renvoie un résultat vide.
const appels = vi.hoisted(() => [] as { model: string; method: string; args: unknown }[])
vi.mock('@/lib/prisma', () => ({
  prisma: new Proxy({}, { get: (_t, model: string) => new Proxy({}, { get: (_u, method: string) => async (args: unknown) => {
    appels.push({ model, method, args })
    return method === 'findMany' || method === 'groupBy' ? [] : method === 'count' ? 0 : null
  } }) }),
}))
vi.mock('@/lib/configuration-server', () => ({ getEffectiveScaleConfig: async () => ({ nbNiveaux: 4 }) }))
vi.mock('@/lib/org-config.server', () => ({ getOrgConfig: async () => ({}) }))
vi.mock('@/lib/sector-context.server', () => ({ orgSectors: async () => ({ own: [], effective: [], inherited: false }) }))

import { buildMcpTools } from '@/lib/mcp/tools.server'
import { ancienNom, nomCanonique } from '@/lib/mcp/grammaire'

type Kind = 'LECTURE_ORG' | 'LECTURE_METHODE' | 'PROPOSITION_ANCREE' | 'PROPOSITION_ORGANISATION'
// `analyses: true` : l'outil lit (ou vise) des analyses ; il doit appliquer la visibilité des écrans pour le créateur de
// la clé (analysesVisibles / analyseWhereClause) — vérifié ci-dessous avec un acteur ANALYSTE.
const MATRICE: Record<string, { kind: Kind; preuve: string; analyses?: true }> = {
  read_referentiels: { kind: 'LECTURE_ORG', preuve: 'mcp-tools.test.ts' },
  read_taxonomie: { kind: 'LECTURE_METHODE', preuve: 'mcp-tools-context.test.ts' },
  read_sector_examples: { kind: 'LECTURE_METHODE', preuve: 'mcp-tools-context.test.ts' },
  read_risk_posture: { kind: 'LECTURE_ORG', preuve: 'mcp-tools-context.test.ts', analyses: true },
  recommend_risks_scenarios: { kind: 'LECTURE_ORG', preuve: 'mcp-tools-recommend.test.ts', analyses: true },
  recommend_control_plan: { kind: 'LECTURE_METHODE', preuve: 'mcp-tools-recommend.test.ts' },
  read_notification_regimes: { kind: 'LECTURE_METHODE', preuve: 'mcp-tools-knowledge.test.ts' },
  read_incident_types: { kind: 'LECTURE_METHODE', preuve: 'mcp-tools-knowledge.test.ts' },
  read_dora_fields: { kind: 'LECTURE_METHODE', preuve: 'mcp-tools-knowledge.test.ts' },
  read_resilience_tests: { kind: 'LECTURE_METHODE', preuve: 'mcp-tools-knowledge.test.ts' },
  read_catalogue: { kind: 'LECTURE_METHODE', preuve: 'mcp-tools-knowledge.test.ts' },
  read_analyses: { kind: 'LECTURE_ORG', preuve: 'mcp-tools-projet.test.ts', analyses: true },
  read_projet: { kind: 'LECTURE_ORG', preuve: 'mcp-tools-projet.test.ts', analyses: true },
  read_plans_actions: { kind: 'LECTURE_ORG', preuve: 'mcp-tools-domaines.test.ts' },
  read_risk_register: { kind: 'LECTURE_ORG', preuve: 'mcp-tools-domaines.test.ts' },
  read_conformite: { kind: 'LECTURE_ORG', preuve: 'mcp-tools-domaines.test.ts' },
  read_controles: { kind: 'LECTURE_ORG', preuve: 'mcp-tools-domaines.test.ts' },
  read_audits: { kind: 'LECTURE_ORG', preuve: 'mcp-tools-domaines.test.ts' },
  read_incidents: { kind: 'LECTURE_ORG', preuve: 'mcp-tools-domaines.test.ts' },
  read_tic_register: { kind: 'LECTURE_ORG', preuve: 'mcp-tools-domaines.test.ts' },
  read_resilience: { kind: 'LECTURE_ORG', preuve: 'mcp-tools-domaines.test.ts' },
  read_strategies: { kind: 'LECTURE_ORG', preuve: 'mcp-tools-strategie.test.ts' },
  read_strategie: { kind: 'LECTURE_ORG', preuve: 'mcp-tools-strategie.test.ts' },
  propose_projet360: { kind: 'PROPOSITION_ORGANISATION', preuve: 'mcp-tools-propose.test.ts' },
  propose_nouvelle_analyse: { kind: 'PROPOSITION_ORGANISATION', preuve: 'mcp-tools-propose.test.ts' },
  propose_pssi: { kind: 'PROPOSITION_ORGANISATION', preuve: 'mcp-tools-propose.test.ts' },
  propose_risk: { kind: 'PROPOSITION_ANCREE', preuve: 'mcp-tools-propose.test.ts', analyses: true },
  propose_measure: { kind: 'PROPOSITION_ANCREE', preuve: 'mcp-tools-propose.test.ts', analyses: true },
  propose_plan_action: { kind: 'PROPOSITION_ANCREE', preuve: 'mcp-tools-propose.test.ts', analyses: true },
  propose_conformite: { kind: 'PROPOSITION_ANCREE', preuve: 'mcp-tools-propose.test.ts' },
  propose_analysis_import: { kind: 'PROPOSITION_ANCREE', preuve: 'mcp-tools-propose.test.ts', analyses: true },
  analyse_import_preview: { kind: 'LECTURE_METHODE', preuve: 'mcp-tools-propose.test.ts' },
  export_report: { kind: 'LECTURE_ORG', preuve: 'mcp-export-report.test.ts' },
}
// Grammaire G5 : chaque outil est exposé sous son nom canonique ET (s'il a changé) sous son ancien nom, alias déprécié
// au même handler ; la matrice reste tenue par l'ancien nom.
const entree = (nom: string) => MATRICE[nom] ?? MATRICE[ancienNom(nom) ?? '']
const ATTENDUS = [...new Set(Object.keys(MATRICE).flatMap(n => [n, nomCanonique(n)]))].sort()

describe('matrice d’isolation MCP', () => {
  it('chaque outil exposé est déclaré (et aucun outil déclaré n’a disparu), avec un fichier de preuve existant', () => {
    expect(buildMcpTools().map(t => t.name).sort()).toEqual(ATTENDUS)
    for (const [name, m] of Object.entries(MATRICE)) expect(existsSync(join(process.cwd(), 'src/__tests__/unit/lib', m.preuve)), `${name} → ${m.preuve}`).toBe(true)
  })
  it('un outil de proposition exige une ancre ; une lecture d’organisation ne prend jamais d’organizationId en argument', () => {
    for (const t of buildMcpTools()) {
      const kind = entree(t.name).kind
      const props = Object.keys((t.inputSchema as { properties?: Record<string, unknown> }).properties ?? {})
      expect(props, `${t.name} ne doit pas accepter organizationId`).not.toContain('organizationId')
      if (kind === 'PROPOSITION_ANCREE') expect(props.some(p => /analyseId|targetId|targetType/.test(p)), t.name).toBe(true)
      // Ancre = l'organisation de la clé, implicite : aucun identifiant d'ancre accepté, donc aucune autre organisation visable.
      if (kind === 'PROPOSITION_ORGANISATION') expect(props.some(p => /analyseId|targetId|targetType/.test(p)), t.name).toBe(false)
    }
  })
})

/** Arguments minimaux qui font lire l'analyse visée par chaque outil marqué `analyses`. */
const ARGS_ANALYSES: Record<string, Record<string, unknown>> = {
  read_analyses: {}, read_projet: { analyseId: 'a1' }, read_risk_posture: {},
  recommend_risks_scenarios: { analyseId: 'a1', kinds: ['SCENARIO'] },
  propose_risk: { analyseId: 'a1', risque: { nom: 'X' } }, propose_measure: { analyseId: 'a1', mesure: { nom: 'X' } },
  propose_plan_action: { targetType: 'ANALYSE', targetId: 'a1', planAction: { titre: 'P' } },
  propose_analysis_import: { analyseId: 'a1', import: { analysis: { title: 'T' } } },
}

describe('colonne « lit des analyses » : visibilité des écrans appliquée', () => {
  const ctx = { organizationId: 'orgA', keyId: 'k1', acteur: { userId: 'u9', role: 'ANALYSTE' as const } }
  for (const [name, m] of Object.entries(MATRICE).filter(([, m]) => m.analyses)) {
    it(`${name} filtre les analyses sur ce que voit le créateur de la clé`, async () => {
      expect(ARGS_ANALYSES[name], `${name} : arguments de preuve à déclarer`).toBeDefined()
      appels.length = 0
      const tool = buildMcpTools().find(t => t.name === name)!
      await tool.handler(ARGS_ANALYSES[name], ctx)
      const surAnalyses = appels.filter(a => a.model === 'analyse' || JSON.stringify(a.args ?? {}).includes('"analyse":'))
      expect(surAnalyses.length, `${name} doit interroger les analyses`).toBeGreaterThan(0)
      // Clause de visibilité : propres analyses ({ userId }) ou partagées avec l'acteur, bornées à l'organisation.
      for (const a of surAnalyses) {
        const texte = JSON.stringify(a.args)
        expect(texte, `${name} → ${a.model}.${a.method}`).toContain('{"userId":"u9"}')
        expect(texte).toContain('"accesUtilisateurs":{"some":{"userId":"u9"}}')
      }
      void m
    })
  }
})
