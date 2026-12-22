// ─── Terminologie DORA officielle — reliquats (lot G4d) ───
// Libellés en dur hors i18n (pack comité, rapport de contrôle interne, packs sectoriels,
// titres MCP) et registre réglementaire italien : termes du Règlement (UE) 2022/2554
// vérifiés sur publications.europa.eu/resource/celex/32022R2554 (fr, en, de, es, it).
import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { getFrameworkCategories } from '@/lib/frameworks-data'
import { buildSoaExport, libellerCategoriesSoa } from '@/lib/soa-export'
import { DORA_CONTROLES } from '@/lib/ebios-data'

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

  // Rejeu recette 2026-12-16 (C-6, réserve) : le SoA PDF DORA titrait ses sections par le CODE de catégorie
  // (« ICT ») dans toutes les langues. Titres = intitulés officiels des chapitres II à VI du règlement (UE) 2022/2554,
  // relevés sur publications.europa.eu/resource/celex/32022R2554 (Accept-Language fr, en, de, es, it).
  const CHAPITRES_DORA: Record<string, Record<string, string>> = {
    fr: { ICT: 'Gestion du risque lié aux TIC', INC: 'Gestion, classification et notification des incidents liés aux TIC', TEST: 'Tests de résilience opérationnelle numérique', TPP: 'Gestion des risques liés aux prestataires tiers de services TIC', INFO: 'Dispositifs de partage d’informations' },
    en: { ICT: 'ICT risk management', INC: 'ICT-related incident management, classification and reporting', TEST: 'Digital operational resilience testing', TPP: 'Managing of ICT third-party risk', INFO: 'Information-sharing arrangements' },
    de: { ICT: 'IKT-Risikomanagement', INC: 'Behandlung, Klassifizierung und Berichterstattung IKT-bezogener Vorfälle', TEST: 'Testen der digitalen operationalen Resilienz', TPP: 'Management des IKT-Drittparteienrisikos', INFO: 'Vereinbarungen über den Austausch von Informationen' },
    es: { ICT: 'Gestión del riesgo relacionado con las TIC', INC: 'Gestión, clasificación y notificación de incidentes relacionados con las TIC', TEST: 'Pruebas de resiliencia operativa digital', TPP: 'Gestión del riesgo relacionado con las TIC derivado de terceros', INFO: 'Acuerdos de intercambio de información' },
    it: { ICT: 'Gestione dei rischi informatici', INC: 'Gestione, classificazione e segnalazione degli incidenti informatici', TEST: 'Test di resilienza operativa digitale', TPP: 'Gestione dei rischi informatici derivanti da terzi', INFO: 'Meccanismi di condivisione delle informazioni' },
  }
  it('catégories DORA = titres officiels des chapitres II à VI ×5', () => {
    for (const [lang, attendus] of Object.entries(CHAPITRES_DORA)) {
      const cats = getFrameworkCategories('DORA', lang as never)
      for (const [code, titre] of Object.entries(attendus)) expect(cats[code]?.label, `${lang} ${code}`).toBe(titre)
    }
  })
  it('SoA PDF DORA : sections titrées par le chapitre officiel, jamais par le code « ICT » (fr, de, es, it)', () => {
    const controles = DORA_CONTROLES.map(c => ({ ref: c.ref, nom: c.nom, categorie: c.categorie }))
    for (const [lang, attendus] of Object.entries(CHAPITRES_DORA)) {
      const data = buildSoaExport(libellerCategoriesSoa(controles, getFrameworkCategories('DORA', lang as never)), [])
      const titres = data.groupes.map(g => g.categorie)
      expect(titres, lang).toEqual(['ICT', 'INC', 'TEST', 'TPP', 'INFO'].map(c => attendus[c]))
      if (lang !== 'en') for (const t of titres) expect(t, lang).not.toMatch(/\bICT\b/)
    }
  })
  it('SoA : une catégorie sans libellé connu garde son code', () => {
    expect(libellerCategoriesSoa([{ ref: 'X', nom: 'x', categorie: 'AUTRE' }, { ref: 'Y', nom: 'y', categorie: null }], {}))
      .toEqual([{ ref: 'X', nom: 'x', categorie: 'AUTRE' }, { ref: 'Y', nom: 'y', categorie: null }])
  })
})
