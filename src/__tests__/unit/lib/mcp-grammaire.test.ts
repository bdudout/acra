// Grammaire MCP unique (spec puits-donnees-golden-reporting §7.1) : noms canoniques, alias dépréciés appelables.
import { describe, expect, it } from 'vitest'
import { CORRESPONDANCE, aliasDeprecies, ancienNom, nomCanonique, remplacerAnciensNoms, respecteGrammaire } from '@/lib/mcp/grammaire'
import { dispatchMcpMessage, toolText, type McpTool } from '@/lib/mcp/protocol'
import { buildMcpTools } from '@/lib/mcp/tools.server'

describe('respecteGrammaire', () => {
  it('accepte les sept verbes, refuse le reste', () => {
    for (const n of ['list_risques', 'get_strategie', 'import_preview', 'import_submit', 'propose_risque', 'export_report', 'recommend_control_plan']) expect(respecteGrammaire(n), n).toBe(true)
    for (const n of ['read_risk_register', 'analyse_import_preview', 'propose_analysis_import' + 'X', 'list_', 'export_autre', 'import_autre', 'LIST_RISQUES', 'list-risques']) expect(respecteGrammaire(n), n).toBe(false)
  })
})

describe('table de correspondance', () => {
  it('exemples de la spec', () => {
    expect(nomCanonique('read_risk_register')).toBe('list_risques')
    expect(nomCanonique('read_incidents')).toBe('list_incidents')
    expect(nomCanonique('read_strategie')).toBe('get_strategie')
    expect(nomCanonique('read_projet')).toBe('get_projet')
    expect(nomCanonique('propose_risk')).toBe('propose_risque')
    expect(nomCanonique('propose_measure')).toBe('propose_mesure')
    expect(nomCanonique('analyse_import_preview')).toBe('import_preview')
    expect(nomCanonique('propose_analysis_import')).toBe('import_submit')
    expect(nomCanonique('recommend_control_plan')).toBe('recommend_control_plan')
    expect(ancienNom('list_risques')).toBe('read_risk_register')
    expect(ancienNom('recommend_control_plan')).toBeNull()
  })
  it('chaque nom canonique respecte la grammaire ; un nom conforme ne change pas (sauf objets francisés et lot → import_submit) ; pas de collision', () => {
    const canon = Object.values(CORRESPONDANCE)
    const exceptions = ['propose_risk', 'propose_measure', 'propose_analysis_import']
    for (const [ancien, nouveau] of Object.entries(CORRESPONDANCE)) {
      expect(respecteGrammaire(nouveau), nouveau).toBe(true)
      if (respecteGrammaire(ancien) && !exceptions.includes(ancien)) expect(nouveau, ancien).toBe(ancien)
    }
    expect(new Set(canon).size).toBe(canon.length)
  })
  it('remplace les anciens noms cités dans un texte', () => {
    expect(remplacerAnciensNoms('voir read_analyses puis propose_risk ; read_strategies avant read_strategie')).toBe('voir list_analyses puis propose_risque ; list_strategies avant get_strategie')
  })
})

describe('aliasDeprecies', () => {
  const handler = async () => toolText({ ok: 1 })
  const t = (name: string): McpTool<null> => ({ name, description: 'desc', inputSchema: { type: 'object' }, handler })
  it('un alias par ancien nom, même handler, description préfixée', () => {
    const al = aliasDeprecies([t('read_risk_register'), t('recommend_control_plan')])
    expect(al).toHaveLength(1)
    expect(al[0].name).toBe('read_risk_register')
    expect(al[0].handler).toBe(handler)
    expect(al[0].description).toBe('[Déprécié — utiliser list_risques, retiré à la prochaine version] desc')
  })
  it('l’ancien nom reste appelable via dispatch', async () => {
    const tools = [{ ...t('read_risk_register'), name: 'list_risques' }, ...aliasDeprecies([t('read_risk_register')])]
    const r = await dispatchMcpMessage({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'read_risk_register' } }, tools, null)
    expect(r.invoked).toEqual({ tool: 'read_risk_register', ok: true })
  })
})

describe('buildMcpTools — grammaire', () => {
  const tools = buildMcpTools()
  const noms = tools.map(t => t.name)
  it('aucun doublon de nom', () => expect(new Set(noms).size).toBe(noms.length))
  it('tout outil non déprécié respecte la grammaire ; tout ancien nom reste exposé', () => {
    for (const t of tools) {
      if (t.description.startsWith('[Déprécié')) expect(nomCanonique(t.name), t.name).not.toBe(t.name)
      else expect(respecteGrammaire(t.name), t.name).toBe(true)
    }
    for (const [ancien, nouveau] of Object.entries(CORRESPONDANCE)) { expect(noms).toContain(ancien); expect(noms).toContain(nouveau) }
    expect(noms).toContain('export_report')
  })
  it('les descriptions canoniques ne citent plus d’ancien nom', () => {
    for (const t of tools.filter(x => !x.description.startsWith('[Déprécié'))) {
      for (const ancien of Object.keys(CORRESPONDANCE).filter(a => a !== CORRESPONDANCE[a])) expect(t.description, `${t.name} cite ${ancien}`).not.toMatch(new RegExp(`\\b${ancien}\\b`))
    }
  })
})
