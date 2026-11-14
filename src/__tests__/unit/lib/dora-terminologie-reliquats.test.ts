// ─── Terminologie DORA officielle — reliquats (lot G4d) ───
// Libellés en dur hors i18n (pack comité, rapport de contrôle interne, packs sectoriels,
// titres MCP) et registre réglementaire italien : termes du Règlement (UE) 2022/2554
// vérifiés sur publications.europa.eu/resource/celex/32022R2554 (fr, en, de, es, it).
import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

const lire = (p: string) => readFileSync(join(process.cwd(), p), 'utf8')

describe('terminologie DORA officielle — reliquats', () => {
  it('pack comité : incidents majeurs liés aux TIC et résilience opérationnelle numérique ×5', () => {
    const s = lire('src/lib/comite-pack-pdf-template.tsx')
    for (const attendu of [
      'incident(s) majeur(s) lié(s) aux TIC (DORA)', 'major ICT-related incident(s) (DORA)',
      'schwerwiegende(r) IKT-bezogene(r) Vorfall/Vorfälle (DORA)', 'incidente(s) grave(s) relacionado(s) con las TIC (DORA)',
      'incidente/i grave/i connesso/i alle TIC (DORA)',
      'Résilience opérationnelle numérique (DORA)', 'Digital operational resilience (DORA)',
      'Digitale operationale Resilienz (DORA)', 'Resiliencia operativa digital (DORA)', 'Resilienza operativa digitale (DORA)',
    ]) expect(s).toContain(attendu)
    expect(s).not.toMatch(/TIC majeur|major ICT incident|Résilience TIC|ICT resilience/)
  })
  it('rapport de contrôle interne (PDF, PPTX) : incidents majeurs liés aux TIC', () => {
    for (const p of ['src/lib/rapport-controle-interne-pdf-template.tsx', 'src/lib/rapport-controle-interne-pptx.ts']) {
      const s = lire(p)
      expect(s).not.toMatch(/TIC majeur|major ICT incident/)
      expect(s).toContain('incident(s) majeur(s) lié(s) aux TIC (DORA)')
      expect(s).toContain('major ICT-related incident(s) (DORA)')
    }
  })
  it('packs sectoriels : prestataires tiers de services TIC, pas de « ICT » en italien', () => {
    const s = lire('src/lib/sector-packs-deepen-d.ts')
    expect(s).not.toMatch(/fornitore ICT|servizi ICT|Incidenti ICT|prestataire TIC'|ICT provider/)
    for (const attendu of ['prestataire tiers de services TIC', 'ICT third-party service provider', 'fornitore terzo di servizi TIC',
      'proveedor tercero de servicios de TIC', 'fornitori terzi di servizi TIC', 'connessi alle TIC']) expect(s).toContain(attendu)
  })
  it('titres MCP : registre d’informations (art. 28 § 3)', () => {
    const s = lire('src/lib/mcp/tools.server.ts')
    expect(s).not.toContain('Registre d’informations TIC')
    expect(s).toContain('Registre d’informations (DORA)')
  })
  it('italien : registre des incidents « connessi alle TIC », jamais « ICT »', () => {
    const s = lire('src/lib/i18n/it.ts')
    expect(s).not.toMatch(/\bICT\b/)
  })
})
