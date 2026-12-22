// ─── Libellés officiels ISO/IEC 27001:2022 ; PCI : sens hérité conservé (recette 2026-12-16, constat C-6) ───
// ISO/IEC 27001:2022, annexe A (intitulés identiques à ISO/IEC 27002:2022, art. 5 à 8) :
//   en : ISO/IEC 27002:2022(E), sommaire public (DIN, VDE) ;
//   fr : ISO/IEC 27002:2022(F), sommaire public (aperçu iTeh de la version française ISO) ;
//   de : DIN EN ISO/IEC 27002:2024-01 (D), sommaire public (din.de) ;
//   es, it : aucune traduction officielle publique trouvée → intitulé anglais officiel conservé.
// PCI-5.3, 8.6, 11.3, 11.4 : NON relibellés (décision 2026-12-16) tant que les évaluations stockées ne sont pas migrées.
import { describe, it, expect } from 'vitest'
import { getEbiosData } from '@/lib/ebios-data-i18n'
import { ISO27001_ANNEXE_A, PCI_DSS_CONTROLES } from '@/lib/ebios-data'

type Lang = 'fr' | 'en' | 'de' | 'es' | 'it'

const ISO_EN = {
  '5.2': 'Information security roles and responsibilities',
  '5.5': 'Contact with authorities',
  '6.1': 'Screening',
  '6.2': 'Terms and conditions of employment',
}
const ISO_OFFICIEL: Record<Lang, Record<string, string>> = {
  fr: {
    '5.2': "Fonctions et responsabilités liées à la sécurité de l'information",
    '5.5': 'Contacts avec les autorités',
    '6.1': 'Sélection des candidats',
    '6.2': 'Termes et conditions du contrat de travail',
  },
  en: ISO_EN,
  de: {
    '5.2': 'Informationssicherheitsrollen und -verantwortlichkeiten',
    '5.5': 'Kontakt mit Behörden',
    '6.1': 'Sicherheitsüberprüfung',
    '6.2': 'Beschäftigungs- und Vertragsbedingungen',
  },
  es: ISO_EN,
  it: ISO_EN,
}

const LANGS: Lang[] = ['fr', 'en', 'de', 'es', 'it']

describe('ISO/IEC 27001:2022 annexe A — intitulés officiels (5.2, 5.5, 6.1, 6.2)', () => {
  for (const lang of LANGS) {
    it(`${lang} : intitulés officiels`, () => {
      const ctrls = getEbiosData(lang).ISO27001_ANNEXE_A as { ref: string; nom: string }[]
      for (const [ref, nom] of Object.entries(ISO_OFFICIEL[lang])) {
        expect(ctrls.find(c => c.ref === ref)?.nom, `${lang} ${ref}`).toBe(nom)
      }
    })
  }
  it('source FR (ebios-data.ts) = intitulé officiel français, sans anglicisme', () => {
    for (const [ref, nom] of Object.entries(ISO_OFFICIEL.fr)) {
      expect(ISO27001_ANNEXE_A.find(c => c.ref === ref)?.nom).toBe(nom)
    }
    for (const c of ISO27001_ANNEXE_A) expect(c.nom).not.toMatch(/background check/i)
  })
})

describe('PCI DSS — sens hérité conservé (5.3, 8.6, 11.3, 11.4)', () => {
  it('les 4 références restent présentes avec leur sens d\'origine (aucun relibellé v4.0.1 sans migration des évaluations)', () => {
    const noms = Object.fromEntries(PCI_DSS_CONTROLES.map(c => [c.ref, c.nom]))
    expect(noms['PCI-5.3']).toMatch(/phishing|hameçonnage/i)
    expect(noms['PCI-8.6']).toMatch(/mots de passe/i)
    expect(noms['PCI-11.3']).toMatch(/pénétration/i)
    expect(noms['PCI-11.4']).toMatch(/sans fil/i)
  })
})
