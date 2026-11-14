// ─── Terminologie DORA officielle (lot G3d) ───
// Les libellés réglementaires des rapports DORA reprennent les termes définis du
// Règlement (UE) 2022/2554 (EUR-Lex, art. 3, art. 6 § 5, art. 28 § 3) dans chaque langue.
import { describe, it, expect } from 'vitest'
import { fr } from '@/lib/i18n/fr'
import { en } from '@/lib/i18n/en'
import { de } from '@/lib/i18n/de'
import { es } from '@/lib/i18n/es'
import { it as itLang } from '@/lib/i18n/it'

// Termes vérifiés sur le texte officiel (publications.europa.eu/resource/celex/32022R2554).
const OFFICIEL = {
  fr: { registre: 'Registre d’informations', accords: 'Accords contractuels', prestataires: 'Prestataires tiers de services TIC', fonctions: 'Fonctions critiques ou importantes', incident: 'liés aux TIC', majeur: 'Incidents majeurs liés aux TIC', revue: 'réexamen du cadre de gestion du risque lié aux TIC', resilience: 'Résilience opérationnelle numérique' },
  en: { registre: 'Register of information', accords: 'Contractual arrangements', prestataires: 'ICT third-party service providers', fonctions: 'Critical or important functions', incident: 'ICT-related incidents', majeur: 'Major ICT-related incidents', revue: 'review of the ICT risk management framework', resilience: 'Digital operational resilience' },
  de: { registre: 'Informationsregister', accords: 'Vertragliche Vereinbarungen', prestataires: 'IKT-Drittdienstleister', fonctions: 'Kritische oder wichtige Funktionen', incident: 'IKT-bezogenen Vorfälle', majeur: 'Schwerwiegende IKT-bezogene Vorfälle', revue: 'Überprüfung des IKT-Risikomanagementrahmens', resilience: 'Digitale operationale Resilienz' },
  es: { registre: 'Registro de información', accords: 'Acuerdos contractuales', prestataires: 'Proveedores terceros de servicios de TIC', fonctions: 'Funciones esenciales o importantes', incident: 'relacionados con las TIC', majeur: 'Incidentes graves relacionados con las TIC', revue: 'revisión del marco de gestión del riesgo relacionado con las TIC', resilience: 'Resiliencia operativa digital' },
  it: { registre: 'Registro delle informazioni', accords: 'Accordi contrattuali', prestataires: 'Fornitori terzi di servizi TIC', fonctions: 'Funzioni essenziali o importanti', incident: 'connessi alle TIC', majeur: 'Gravi incidenti TIC', revue: 'riesame del quadro per la gestione dei rischi informatici', resilience: 'Resilienza operativa digitale' },
} as const

const LANGUES = { fr, en, de, es, it: itLang } as const

describe('terminologie DORA officielle dans les libellés de rapports', () => {
  for (const [code, t] of Object.entries(LANGUES)) {
    const o = OFFICIEL[code as keyof typeof OFFICIEL]
    it(`${code} : registre d'informations, incidents, réexamen`, () => {
      const lib = t.rapportCatalogue.libelles as Record<string, string>
      expect(lib['REGISTRE-TIC']).toContain(o.registre)
      expect(lib['REGISTRE-TIC']).toMatch(/28/)
      expect(lib['DORA-INCIDENTS']).toContain(o.incident)
      expect(lib['TESTS-RESILIENCE-RAPPORT']).toContain(o.revue)
    })
    it(`${code} : indicateurs du registre arrêté`, () => {
      const r = t.rapports as unknown as { kpisArr: { tic: Record<string, string>; comPoints: Record<string, string> }; sectionsArr: Record<string, string>; texteArr: Record<string, string> }
      expect(r.kpisArr.tic.arrangements).toBe(o.accords)
      expect(r.kpisArr.tic.prestataires).toBe(o.prestataires)
      expect(r.kpisArr.tic.critiques).toBe(o.fonctions)
      expect(r.kpisArr.comPoints.doraMajeurs).toContain(o.majeur)
      expect(r.sectionsArr.com_dora).toContain(o.resilience)
      expect(r.texteArr.ticReference).toContain('2022/2554')
    })
  }
})
