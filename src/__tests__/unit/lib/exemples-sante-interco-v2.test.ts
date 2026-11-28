import { describe, expect, it } from 'vitest'
import { sectorExemplesFor } from '@/lib/exemples-sectoriels'
import { patternExemplesFor, PATTERN_ITEMS } from '@/lib/exemples-patterns'
import { EXT_ITEMS } from '@/lib/exemples-sectoriels-ext'
import { listSectorSuggestions, CATALOGUE_PACK_VERSION } from '@/lib/sector-suggestions'
import { CATALOGUE_CHANGELOG } from '@/lib/sector-suggestions-changelog'
import { readSectorExamplesTool } from '@/lib/mcp/tools-context.server'

const SANTE = 'Santé / Médico-social'
const all = (sec: string, sub: string) => JSON.stringify(['evenementsRedoutes', 'actionsElementaires', 'mesures', 'partiesPrenantes'].flatMap(c => sectorExemplesFor(sec, c as never, 'fr', sub)))

describe('contenu sectoriel — compléments (pièces jointes, intégrité, analyseurs, continuité, écosystème)', () => {
  it('portail : pièce jointe malveillante par la messagerie et intégrité du contenu des documents', () => {
    const p = all(SANTE, 'sante-portail')
    expect(p).toMatch(/pièce jointe malveillante/i)
    expect(p).toMatch(/intégrité du contenu|empreinte/i)
  })
  it('interconnexions : validation de schéma et analyseurs de fichiers durcis, dans les mesures communes', () => {
    const m = JSON.stringify(patternExemplesFor(['INTERCO_TIERS'], 'mesures', 'fr'))
    expect(m).toMatch(/schéma/i); expect(m).toMatch(/entités externes/i); expect(m).toMatch(/formules/i)
    expect(JSON.stringify(['evenementsRedoutes', 'actionsElementaires', 'mesures', 'partiesPrenantes'].flatMap(c => patternExemplesFor(['INTERCO_TIERS', 'EXTERNALISATION_DONNEES', 'API_PARTENAIRES', 'ECHANGE_FICHIERS'], c as never, 'fr')))).toMatch(/analyseur/i)
  })
  it('e-santé : test de continuité et de reprise de la plateforme', () => {
    expect(JSON.stringify(sectorExemplesFor(SANTE, 'mesures', 'fr', 'sante-esante'))).toMatch(/test du plan de continuité et de reprise de la plateforme/i)
  })
  it('écosystème : les personnes concernées et les autorités figurent parmi les parties prenantes', () => {
    for (const sub of ['sante-delegataire', 'sante-amc', 'sante-portail']) {
      const pp = sectorExemplesFor(SANTE, 'partiesPrenantes', 'fr', sub)
      expect(pp.some(x => x.type === 'ORGANISME_REGULATION'), `${sub} autorité`).toBe(true)
    }
    expect(patternExemplesFor(['INTERCO_TIERS'], 'partiesPrenantes', 'fr').some(x => x.type === 'ORGANISME_REGULATION'), 'INTERCO_TIERS autorité').toBe(true)
    expect(JSON.stringify(sectorExemplesFor(SANTE, 'partiesPrenantes', 'fr', 'sante-delegataire'))).toMatch(/assurés|adhérents/i)
  })
  it('chaque action élémentaire de l’extension porte sa technique MITRE ATT&CK (identifiant bien formé)', () => {
    const ae = [...EXT_ITEMS, ...PATTERN_ITEMS].filter(x => x.category === 'actionsElementaires')
    expect(ae.length).toBeGreaterThan(30)
    for (const x of ae) expect(String(x.data.attack), JSON.stringify(x.data.nom)).toMatch(/^T\d{4}(\.\d{3})?$/)
    expect(sectorExemplesFor(SANTE, 'actionsElementaires', 'en', 'sante-portail')[0].attack).toMatch(/^T\d{4}/)
  })
})

describe('catalogue 1.13', () => {
  it('ajoute l’exploitation d’un analyseur de fichiers, sa revue de validation des entrées et le test de continuité d’une plateforme de santé', () => {
    const t = new Set(listSectorSuggestions(null, 'fr', ['ECHANGE_FICHIERS']).map(i => i.key))
    expect(t).toContain('technique.risk.parser-exploit'); expect(t).toContain('technique.control.input-validation-review')
    const s = new Set(listSectorSuggestions('SANTE', 'fr').map(i => i.key))
    expect(s).toContain('sante.control.platform-continuity-test'); expect(s).toContain('sante.risk.portal-malicious-attachment')
    expect(Number(CATALOGUE_PACK_VERSION.split('.')[1])).toBeGreaterThanOrEqual(13)
    expect(CATALOGUE_CHANGELOG.find(e => e.version === '1.13')!.added).toEqual(expect.arrayContaining(['technique.risk.parser-exploit', 'sante.control.platform-continuity-test']))
  })
})

describe('MCP read_sector_examples : consignes pour l’assistant', () => {
  it('rappelle que les exemples sont un socle à compléter (chaîne d’attaque, vecteurs techniques) et à restituer sans identifiants internes', async () => {
    const out = JSON.parse((await readSectorExamplesTool.handler({ secteur: 'santé', sousSecteur: 'sante-portail' }, { organizationId: 'o', keyId: 'k', acteur: { userId: 'u1', role: 'ADMIN' as const } })).content[0].text)
    expect(out.consignes).toMatch(/socle/i); expect(out.consignes).toMatch(/ATT&CK/); expect(out.consignes).toMatch(/identifiants internes/i)
  })
})
