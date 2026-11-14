// Registre unique des domaines (spec puits-donnees-golden-reporting §7.3) : il génère les descriptions des outils list_/get_.
import { describe, expect, it } from 'vitest'
import { DOMAINES, descriptionOutil, domaineDe } from '@/lib/mcp/domaines'
import { respecteGrammaire } from '@/lib/mcp/grammaire'
import { buildMcpTools } from '@/lib/mcp/tools.server'

describe('registre des domaines', () => {
  it('entrées uniques, noms conformes à la grammaire et cohérents avec le verbe', () => {
    const noms = DOMAINES.map(d => d.outil)
    expect(new Set(noms).size).toBe(noms.length)
    for (const d of DOMAINES) {
      expect(respecteGrammaire(d.outil), d.outil).toBe(true)
      expect(d.outil.startsWith(`${d.verbe}_`), d.outil).toBe(true)
      expect(d.description.length, d.outil).toBeGreaterThan(20)
      expect(d.lecture.length, d.outil).toBeGreaterThan(3)
      // Chaque list_ désigne la clé de sa liste (et, s'il existe, la source du total ou de la troncature).
      if (d.verbe === 'list') expect(d.reponse?.liste, d.outil).toBeTruthy()
    }
    expect(domaineDe('list_risques')?.qualite).toBe('riskItem')
    expect(domaineDe('list_incidents')?.qualite).toBe('incident')
    expect(domaineDe('list_registre_tic')?.qualite).toBe('arrangementTic')
    expect(domaineDe('get_strategie')?.qualite).toBeNull()
    expect(domaineDe('inconnu')).toBeUndefined()
  })
  it('description générée : texte, filtres, droits, et mention de l’enveloppe pour list_', () => {
    const d = domaineDe('list_risques')!
    const txt = descriptionOutil(d)
    expect(txt).toContain(d.description)
    for (const f of d.filtres) expect(txt).toContain(f)
    expect(txt).toContain(d.lecture)
    expect(txt).toMatch(/enveloppe/i)
    expect(txt).toMatch(/statut qualité/i)
    expect(txt).toMatch(/tout le domaine/i)
    expect(descriptionOutil(domaineDe('get_strategie')!)).not.toMatch(/enveloppe/i)
  })
})

describe('registre ↔ outils exposés', () => {
  const canon = buildMcpTools().filter(t => /^(list|get)_/.test(t.name) && !t.description.startsWith('[Déprécié'))
  it('chaque outil list_/get_ a une entrée de registre, et inversement', () => {
    expect(canon.map(t => t.name).sort()).toEqual(DOMAINES.map(d => d.outil).sort())
  })
  it('la description vient du registre ; les filtres déclarés sont des arguments réels', () => {
    for (const t of canon) {
      const d = domaineDe(t.name)!
      expect(t.description, t.name).toBe(descriptionOutil(d))
      const props = Object.keys((t.inputSchema as { properties?: Record<string, unknown> }).properties ?? {})
      for (const f of d.filtres) expect(props, `${t.name}.${f}`).toContain(f)
    }
  })
})
