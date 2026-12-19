// ─── Libellés officiels des référentiels livrés (recette 2026-12-16, constat C-6) ───
// NIS2 art. 21 § 2 : texte de la directive (UE) 2022/2555 repris mot pour mot, ×5 langues
// (publications.europa.eu/resource/celex/32022L2555, Accept-Language fra/eng/deu/spa/ita).
// DORA : terme officiel « TIC » (fr, es, it : « rischi informatici »), « IKT » (de), citation
// « règlement (UE) 2022/2554 » (publications.europa.eu/resource/celex/32022R2554).
import { describe, it, expect } from 'vitest'
import { NIS2_ART21_MEASURES } from '@/lib/nis2-mapping'
import { getCatalogueControle } from '@/lib/controles-catalogue'
import { getProgrammeAudit } from '@/lib/audit-programmes-catalogue'
import { getPdfStrings } from '@/lib/pdf-i18n'
import { getEbiosData } from '@/lib/ebios-data-i18n'
import { DORA_CONTROLES } from '@/lib/ebios-data'

// Extraits vérifiés sur le texte officiel (directive (UE) 2022/2555, art. 21, § 2).
const NIS2_OFFICIEL = {
  fr: {
    a: 'les politiques relatives à l’analyse des risques et à la sécurité des systèmes d’information',
    g: 'les pratiques de base en matière de cyberhygiène et la formation à la cybersécurité',
    j: 'l’utilisation de solutions d’authentification à plusieurs facteurs ou d’authentification continue, de communications vocales, vidéo et textuelles sécurisées et de systèmes sécurisés de communication d’urgence au sein de l’entité, selon les besoins',
  },
  en: { a: 'policies on risk analysis and information system security', g: 'basic cyber hygiene practices and cybersecurity training' },
  de: { a: 'Konzepte in Bezug auf die Risikoanalyse und Sicherheit für Informationssysteme', g: 'grundlegende Verfahren im Bereich der Cyberhygiene und Schulungen im Bereich der Cybersicherheit' },
  es: { a: 'las políticas de seguridad de los sistemas de información y análisis de riesgos', g: 'las prácticas básicas de ciberhigiene y formación en ciberseguridad' },
  it: { a: 'politiche di analisi dei rischi e di sicurezza dei sistemi informatici', g: 'pratiche di igiene informatica di base e formazione in materia di cibersicurezza' },
} as const

describe('NIS2 art. 21 § 2 — libellés officiels (directive (UE) 2022/2555)', () => {
  for (const [lang, attendus] of Object.entries(NIS2_OFFICIEL)) {
    it(`${lang} : texte officiel des points a→j`, () => {
      for (const [id, texte] of Object.entries(attendus)) {
        const m = NIS2_ART21_MEASURES.find(x => x.id === id)!
        expect(m.labels[lang as keyof typeof m.labels]).toBe(texte)
      }
      for (const m of NIS2_ART21_MEASURES) expect(m.labels[lang as keyof typeof m.labels]?.length).toBeGreaterThan(10)
    })
  }
  it('le libellé par défaut est le texte officiel français', () => {
    for (const m of NIS2_ART21_MEASURES) expect(m.label).toBe(m.labels.fr)
  })
})

/** Articles cités par « art. 18-19 », « art. 8 », « art. 24-25 »… */
function articles(s: string): number[] {
  const m = s.match(/art\. (\d+)(?:-(\d+))?/)
  if (!m) return []
  const a = Number(m[1]); const b = m[2] ? Number(m[2]) : a
  return Array.from({ length: b - a + 1 }, (_, i) => a + i)
}

describe('DORA — terminologie officielle et références (règlement (UE) 2022/2554)', () => {
  it('catalogue de contrôles DORA : « TIC », jamais « ICT » ; citation officielle', () => {
    const cat = getCatalogueControle('DORA')!
    expect(cat.nom).toContain('règlement (UE) 2022/2554')
    for (const c of cat.controles) {
      const texte = [c.intitule, c.description, ...(c.checklist ?? [])].join(' ')
      expect(texte).not.toMatch(/\bICT\b/)
    }
  })
  it('catalogue de contrôles DORA : chaque exigence liée relève de l’article cité', () => {
    const cat = getCatalogueControle('DORA')!
    for (const c of cat.controles) {
      const cites = articles(c.description)
      expect(cites.length).toBeGreaterThan(0)
      for (const ref of c.exigenceRefs ?? []) {
        const ex = DORA_CONTROLES.find(x => x.ref === ref)
        expect(ex, ref).toBeDefined()
        expect(cites, `${c.intitule} → ${ref}`).toContain(articles(ex!.description)[0])
      }
    }
  })
  it('programme d’audit DORA : « TIC », jamais « ICT »', () => {
    const p = getProgrammeAudit('DORA')!
    expect(p.nom).toContain('règlement (UE) 2022/2554')
    for (const pt of p.points) expect(pt).not.toMatch(/\bICT\b/)
  })
  it('italien : catégories DORA « rischi informatici » (capi II et V)', () => {
    const cats = getEbiosData('it').DORA_CATEGORIES as Record<string, { label: string }>
    expect(cats.ICT.label).toBe('Gestione dei rischi informatici')
    expect(cats.TPP.label).toBe('Gestione dei rischi informatici derivanti da terzi')
    for (const c of Object.values(cats)) expect(c.label).not.toMatch(/\bICT\b/)
  })
  it('rapport PDF : note DORA art. 8 avec le terme officiel ×5 et la citation (UE) 2022/2554', () => {
    const attendu = { fr: 'risque lié aux TIC', en: 'ICT risk', de: 'IKT-Risiko', es: 'riesgo relacionado con las TIC', it: 'rischi informatici' }
    for (const [lang, terme] of Object.entries(attendu)) {
      const s = getPdfStrings(lang).summary.usageDoraArt8
      expect(s).toContain(terme)
      expect(s).toMatch(/\((UE|EU)\) 2022\/2554/)
      if (lang !== 'en') expect(s).not.toMatch(/\bICT\b/)
    }
  })
})
