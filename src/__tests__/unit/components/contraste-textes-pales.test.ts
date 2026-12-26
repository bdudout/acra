// Garde de contraste (v2-rejeu-6, KO-R6-3 et KO-R6-4) : textes pâles signalés par axe en clair et en sombre.
// - En clair : text-gray-300/400 (2,6:1 sur blanc), text-green-600 (3,2:1), text-amber-600 (3,2:1),
//   text-orange-500/600 (2,9 / 3,6:1) et text-gray-500 sur fond teinté (4,3:1) n'atteignent pas 4,5:1.
// - En sombre : globals.css remappe text-gray-500 en #9ca3af !important (une variante dark: ne s'applique donc pas),
//   4,06:1 sur gray-700 ; et text-*-900 sans remappage reste foncé sur un fond -50 assombri (1,42:1).
import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { contrastRatio } from '@/lib/contrast-color'

const ROOT = process.cwd()
const lire = (f: string) => readFileSync(join(ROOT, f), 'utf8')

function fichiers(dir: string, sortie: string[] = []): string[] {
  for (const nom of readdirSync(dir)) {
    const p = join(dir, nom)
    if (statSync(p).isDirectory()) { if (nom !== '__tests__') fichiers(p, sortie) } else if (p.endsWith('.tsx')) sortie.push(p)
  }
  return sortie
}

// Teintes Tailwind v4 (clair) et remappages sombres de globals.css.
const HEX = {
  white: '#ffffff', gray50: '#f9fafb', ebios50: '#f0f4ff', blue950: '#172554', gray700: '#374151', gray800: '#1f2937',
  gray400: '#99a1af', gray500: '#6a7282', gray600: '#4a5565', green600: '#00a63e', green700: '#008236',
  amber600: '#e17100', amber700: '#bb4d00', orange500: '#ff6900', orange600: '#f54900', orange700: '#ca3500',
  blue900: '#1c398e', blue100: '#dbeafe', darkGray500: '#9ca3af', darkGray600: '#d1d5db',
}

describe('valeurs de contraste qui fondent les règles', () => {
  it('clair : classes pâles < 4,5:1, remplaçantes ≥ 4,5:1', () => {
    for (const c of [HEX.gray400, HEX.green600, HEX.amber600, HEX.orange500, HEX.orange600]) expect(contrastRatio(c, HEX.white), c).toBeLessThan(4.5)
    expect(contrastRatio(HEX.gray500, HEX.ebios50)).toBeLessThan(4.5)
    for (const c of [HEX.gray500, HEX.green700, HEX.amber700, HEX.orange700]) expect(contrastRatio(c, HEX.white), c).toBeGreaterThanOrEqual(4.5)
    expect(contrastRatio(HEX.gray500, HEX.gray50)).toBeGreaterThanOrEqual(4.5)
    expect(contrastRatio(HEX.gray600, HEX.ebios50)).toBeGreaterThanOrEqual(4.5)
  })
  it('sombre : gray-500 remappé insuffisant sur gray-700, gray-600 remappé suffisant ; blue-100 sur blue-950', () => {
    expect(contrastRatio(HEX.darkGray500, HEX.gray700)).toBeLessThan(4.5)
    expect(contrastRatio(HEX.darkGray600, HEX.gray700)).toBeGreaterThanOrEqual(4.5)
    expect(contrastRatio(HEX.blue900, HEX.blue950)).toBeLessThan(4.5)
    expect(contrastRatio(HEX.blue100, HEX.blue950)).toBeGreaterThanOrEqual(4.5)
  })
})

// ─── KO-R6-3 : texte foncé sans remappage sur fond -50/-100 assombri ─────────
describe('bandeaux teintés en sombre (KO-R6-3)', () => {
  const css = lire('src/app/globals.css')
  const texteRemappe = new Set([...css.matchAll(/\.dark \.(text-[a-z]+-\d+)\s/g)].map(m => m[1]))
  const fondAssombri = new Set([...css.matchAll(/\.dark \.(bg-[a-z]+-\d+)\s/g)].map(m => m[1]))
  const teintesAssombries = new Set([...fondAssombri].map(b => b.split('-')[1]))

  it('aucun text-<teinte>-800/900/950 non remappé sans variante dark:text- (teintes dont le fond clair est assombri)', () => {
    const fautifs: string[] = []
    for (const f of fichiers(join(ROOT, 'src'))) {
      readFileSync(f, 'utf8').split('\n').forEach((ligne, i) => {
        if (/^\s*\{?\s*\/[*/]/.test(ligne)) return // code commenté
        for (const m of ligne.matchAll(/(["'`])((?:(?!\1).)*)\1/g)) {
          const s = m[2]
          if (/(?<![\w-])dark:text-/.test(s)) continue
          // Une variante d'opacité (text-ebios-800/90) n'est pas couverte par le remappage de la classe pleine.
          for (const t of s.matchAll(/(?<![\w:/-])text-([a-z]+)-(800|900|950)(\/\d+)?(?![\w/-])/g)) {
            if (teintesAssombries.has(t[1]) && (t[3] || !texteRemappe.has(`text-${t[1]}-${t[2]}`))) fautifs.push(`${f.replace(ROOT + '/', '')}:${i + 1} ${t[0]}`)
          }
        }
      })
    }
    expect([...new Set(fautifs)]).toEqual([])
  })

  it('bandeau « lecture seule » de l’atelier : texte clair en sombre', () => {
    const ligne = lire('src/app/analyses/[id]/atelier/[num]/page.tsx').split('\n').find(l => l.includes('role="status"') && l.includes('bg-blue-50'))
    expect(ligne).toMatch(/dark:text-blue-100/)
  })
})

// ─── KO-R6-4 : textes pâles sur les écrans mesurés ───────────────────────────
// Un texte porté par l'élément (contenu littéral ou expression) avec une classe pâle, hors icône aria-hidden.
const PALE_TEXTE = /(?<![\w:/-])text-(?:gray-(?:300|400)|green-600|amber-600|orange-(?:500|600))(?![\w/-])/
function lignesPales(contenu: string): number[] {
  const out: number[] = []
  contenu.split('\n').forEach((ligne, i) => {
    if (ligne.includes('aria-hidden') || /^\s*\{?\s*\/[*/]/.test(ligne)) return
    for (const m of ligne.matchAll(/className=(?:"([^"]*)"|\{`([^`]*)`\})[^>]*>([^<]*)/g)) {
      const cls = m[1] ?? m[2] ?? ''
      if (PALE_TEXTE.test(cls) && /[\p{L}\p{N}{]/u.test(m[3])) out.push(i + 1)
    }
  })
  return out
}

const ECRANS_MESURES = [
  'src/components/IncidentsManager.tsx', 'src/components/RegistreRisques.tsx', 'src/components/ConformiteTrackingCard.tsx',
  'src/components/AnalysesChart.tsx', 'src/components/RevisionPanel.tsx', 'src/components/ConformitePie.tsx',
  'src/components/QualificationPanel.tsx', 'src/components/AccessPanel.tsx', 'src/app/dashboard/page.tsx',
  'src/app/configuration/page.tsx', 'src/components/GlobalSearch.tsx',
  // v2-rejeu-8 §2 : /actions, /configuration/entites et /admin/security.
  'src/components/PlansActionsView.tsx', 'src/components/EntitesRolesManager.tsx', 'src/components/ReferentielEntites.tsx',
  'src/components/HistoriqueEntites.tsx', 'src/components/EntitySyncManager.tsx', 'src/app/admin/security/page.tsx',
  // v2-rejeu-16 : écran complet /conformite en clair.
  'src/components/ConformiteHeatmap.tsx', 'src/app/conformite/page.tsx',
  // Audit UX 2026-12-23, n° 9 : ateliers, page d'analyse, projets, profil.
  ...[1, 2, 3, 4, 5].map(n => `src/components/workshops/Atelier${n}.tsx`), 'src/components/workshops/SectorMeasuresPanel.tsx',
  'src/app/analyses/[id]/page.tsx', 'src/app/profile/page.tsx', 'src/components/ProjetsManager.tsx',
]

describe('textes pâles (KO-R6-4)', () => {
  it.each(ECRANS_MESURES)('%s : aucun texte gris clair, vert/ambre 600 ou orange 500/600', (f) => {
    expect(lignesPales(lire(f))).toEqual([])
  })

  it('« Atelier 1/5 » et « Approuvée » du tableau de bord : couleurs lisibles (orange réservé aux risques depuis la refonte)', () => {
    const l = lire('src/components/AnalysesChart.tsx')
    expect(l).toMatch(/fini \? 'text-green-700' : 'text-gray-600'/)
  })

  it('libellés text-gray-500 sur fond teinté → text-gray-600 (dashboard, qualification, configuration)', () => {
    expect(lire('src/app/dashboard/page.tsx')).toMatch(/className="text-sm text-gray-600">\{s\.label\}/)
    expect(lire('src/components/QualificationPanel.tsx')).toMatch(/className="text-sm text-gray-600">\{t\.qualification\.noOrientation\}/)
    expect(lire('src/app/configuration/page.tsx')).toMatch(/className="block text-sm text-gray-600">\s*\n\s*\{n === 4 \? t\.config\.level4desc/)
  })

  it('« ⌘K » : pas de text-gray-500 (remappé à 4,06:1 sur le champ sombre)', () => {
    const ligne = lire('src/components/GlobalSearch.tsx').split('\n').find(l => l.includes('⌘K'))
    expect(ligne).toBeDefined()
    expect(ligne).not.toMatch(/(?<![\w:/-])text-gray-(?:300|400|500)(?![\w/-])/)
  })

  // KO-R7-1 : en-têtes de groupe de la palette ⌘K ouverte (texte sur la ligne suivante, invisible pour lignesPales).
  it('⌘K ouvert : en-têtes de groupe (bg-gray-50, uppercase) en text-gray-600, ≥ 4,5:1 en clair et en sombre', () => {
    const entetes = lire('src/components/GlobalSearch.tsx').split('\n').filter(l => l.includes('uppercase') && l.includes('bg-gray-50'))
    expect(entetes.length).toBe(1) // refonte : un seul en-tête, commun aux trois groupes
    for (const l of entetes) {
      expect(l).not.toMatch(/(?<![\w:/-])text-gray-(?:300|400|500)(?![\w/-])/)
      expect(l).toMatch(/(?<![\w:/-])text-gray-600(?![\w/-])/)
    }
    expect(contrastRatio(HEX.gray400, HEX.gray50)).toBeLessThan(4.5) // 2,48:1 mesuré par axe
    expect(contrastRatio(HEX.gray600, HEX.gray50)).toBeGreaterThanOrEqual(4.5)
    // Sombre : bg-gray-50 → #111827, text-gray-600 → #d1d5db (globals.css).
    expect(contrastRatio(HEX.darkGray600, '#111827')).toBeGreaterThanOrEqual(4.5)
  })

  // v2-rejeu-7 §4 : « ▾ » des en-têtes de colonnes (/actions…) en text-gray-300, 1,47:1 sur blanc.
  it('ColumnMenu : le bouton « ▾ » n’est pas en gris pâle', () => {
    const ligne = lire('src/components/ColumnMenu.tsx').split('\n').find(l => l.includes("isFiltered ? 'text-ebios-600"))
    expect(ligne).toBeDefined()
    expect(ligne).not.toMatch(/(?<![\w:/-])text-gray-(?:300|400)(?![\w/-])/)
    expect(contrastRatio(HEX.gray600, HEX.white)).toBeGreaterThanOrEqual(4.5)
    expect(contrastRatio(HEX.darkGray600, HEX.gray800)).toBeGreaterThanOrEqual(4.5)
  })

  // v2-rejeu-8 §2 : gris 500 sur fond teinté (4,39 à 4,44:1) et survol sombre à 1,85:1.
  it('/actions : date du bandeau « Validations à faire » (bg-blue-50) en text-gray-600', () => {
    const ligne = lire('src/components/PlansActionsView.tsx').split('\n').find(l => l.includes('fmtDate(new Date(v.createdAt))'))
    expect(ligne).toBeDefined()
    expect(ligne).toMatch(/(?<![\w:/-])text-gray-600(?![\w/-])/)
    expect(contrastRatio(HEX.gray500, '#eff6ff')).toBeLessThan(4.5) // 4,44:1 mesuré par axe
    expect(contrastRatio(HEX.gray600, '#eff6ff')).toBeGreaterThanOrEqual(4.5)
    expect(contrastRatio(HEX.darkGray600, HEX.blue950)).toBeGreaterThanOrEqual(4.5) // sombre : bg-blue-50 → blue-950
  })

  it('/configuration/entites : badge « Organisation » (bg-gray-100) en text-gray-600, ≥ 4,5:1 en clair et en sombre', () => {
    const ligne = lire('src/components/EntitesRolesManager.tsx').split('\n').find(l => l.includes('{e.rootBadge}') && l.includes('rounded-sm'))
    expect(ligne).toBeDefined()
    expect(ligne).not.toMatch(/(?<![\w:/-])text-gray-(?:300|400|500)(?![\w/-])/)
    expect(ligne).toMatch(/(?<![\w:/-])text-gray-600(?![\w/-])/)
    expect(contrastRatio(HEX.gray500, '#f3f4f6')).toBeLessThan(4.5) // 4,39:1 mesuré par axe
    expect(contrastRatio(HEX.gray600, '#f3f4f6')).toBeGreaterThanOrEqual(4.5)
    expect(contrastRatio(HEX.darkGray600, HEX.gray800)).toBeGreaterThanOrEqual(4.5) // sombre : bg-gray-100 → gray-800
  })

  it('/configuration/entites : « n membre(s) » lisible aussi sur l’entité sélectionnée (bg-ebios-50)', () => {
    const ligne = lire('src/components/EntitesRolesManager.tsx').split('\n').find(l => l.includes('e.membresN'))
    expect(ligne).toMatch(/(?<![\w:/-])text-gray-600(?![\w/-])/)
    expect(contrastRatio(HEX.gray600, HEX.ebios50)).toBeGreaterThanOrEqual(4.5)
    expect(contrastRatio(HEX.darkGray600, '#1e1b4b')).toBeGreaterThanOrEqual(4.5) // sombre : bg-ebios-50 → ebios-950
  })

  it('« Petite structure » : le survol sombre reste lisible (dark:hover:text-ebios-300)', () => {
    const ligne = lire('src/components/PetiteStructureGuide.tsx').split('\n').find(l => l.includes('aria-controls="petite-structure-detail"'))
    expect(ligne).toMatch(/hover:text-ebios-700/)
    expect(ligne).toMatch(/dark:hover:text-ebios-300/)
    expect(contrastRatio('#4338ca', '#1e2939')).toBeLessThan(4.5) // 1,85:1 mesuré par axe
    expect(contrastRatio('#a5b8fc', '#1e2939')).toBeGreaterThanOrEqual(4.5)
  })

  // v2-rejeu-16 : 5 nœuds color-contrast en clair sur /conformite (liens CSV/PDF/PPTX et légende #99a1af à 2,6:1,
  // « évalués/total » en opacity-70 à 3,4:1). Les liens SoA sont dans un <span> pâle : invisible pour lignesPales.
  it('/conformite : liens SoA, motif de refus, légende et « évalués/total » lisibles en clair et en sombre', () => {
    const heatmap = lire('src/components/ConformiteHeatmap.tsx')
    const pale = /(?<![\w:/-])text-gray-(?:300|400)(?![\w/-])/
    for (const repere of ['flex gap-2', 'cursor-help', '{c.evalues}/{c.total}']) {
      const ligne = heatmap.split('\n').find(l => l.includes(repere))
      expect(ligne, repere).toBeDefined()
      expect(ligne, repere).not.toMatch(pale)
      expect(ligne, repere).not.toMatch(/(?<![\w:/-])opacity-(?:[1-7]\d)(?![\w/-])/)
    }
    expect(heatmap.split('\n').find(l => l.includes('flex gap-2'))).toMatch(/(?<![\w:/-])text-gray-600(?![\w/-])/)
    const legende = lire('src/app/conformite/page.tsx').split('\n').find(l => l.includes('t.conformiteGlobal.legend}'))
    expect(legende).toMatch(/(?<![\w:/-])text-gray-600(?![\w/-])/)
    expect(contrastRatio(HEX.gray600, HEX.white)).toBeGreaterThanOrEqual(4.5)
    expect(contrastRatio(HEX.darkGray600, HEX.gray800)).toBeGreaterThanOrEqual(4.5) // sombre : carte gray-800
    expect(contrastRatio('#016630', '#dcfce7')).toBeGreaterThanOrEqual(4.5) // green-800 sur green-100, sans opacité
  })

  // Cliquet : le reste du code ne doit pas ajouter de texte gris clair (dette historique, à réduire).
  it('cliquet global : le nombre de textes pâles ne doit pas augmenter', () => {
    let total = 0
    for (const f of fichiers(join(ROOT, 'src'))) total += lignesPales(readFileSync(f, 'utf8')).length
    expect(total).toBeLessThanOrEqual(CLIQUET)
  })
})

// Relevé du 19/12/2026 après v2-rejeu-16 (/conformite corrigé : 289 → 287) ; à abaisser quand on en corrige d’autres.
const CLIQUET = 287
