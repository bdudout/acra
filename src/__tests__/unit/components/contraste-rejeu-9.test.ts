// v2-rejeu-9 : contraste (KO-R9-2 à R9-5), nested-interactive du radar (KO-R9-4) et débordement mobile du
// titre du tableau de bord (KO-R9-6). Teintes Tailwind v4 en clair ; remappages sombres de globals.css.
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { contrastRatio } from '@/lib/contrast-color'

const lire = (f: string) => readFileSync(join(process.cwd(), f), 'utf8')
const ligneAvec = (f: string, ...morceaux: string[]) => {
  const l = lire(f).split('\n').find(x => morceaux.every(m => x.includes(m)))
  expect(l, `${f} : ${morceaux.join(' + ')}`).toBeDefined()
  return l as string
}
const PALE = /(?<![\w:/-])text-(?:gray-(?:300|400)|red-(?:400|500|600))(?![\w/-])/
const HEX = {
  white: '#ffffff', red50: '#fef2f2', red100: '#ffe2e2', red500: '#fb2c36', red600: '#e7000b', red700: '#c10007',
  gray400: '#99a1af', gray600: '#4a5565', gray800: '#1f2937', darkRed: '#450a0a', darkRedHover: '#991b1b',
  darkRed700: '#fecaca', darkGray600: '#d1d5db', darkRed500: '#fca5a5',
}

describe('valeurs de contraste', () => {
  it('clair : red-500/600 insuffisants (blanc, red-50), red-700 suffisant', () => {
    expect(contrastRatio(HEX.red500, HEX.white)).toBeLessThan(4.5)
    expect(contrastRatio(HEX.red600, HEX.red50)).toBeLessThan(4.5)
    expect(contrastRatio(HEX.red700, HEX.white)).toBeGreaterThanOrEqual(4.5)
    expect(contrastRatio(HEX.red700, HEX.red50)).toBeGreaterThanOrEqual(4.5)
    expect(contrastRatio(HEX.red700, HEX.red100)).toBeGreaterThanOrEqual(4.5) // survol
    expect(contrastRatio(HEX.gray400, HEX.white)).toBeLessThan(4.5)
    expect(contrastRatio(HEX.gray600, HEX.white)).toBeGreaterThanOrEqual(4.5)
  })
  it('sombre : text-red-700 → red-200 et text-gray-600 → gray-300 lisibles sur leurs fonds assombris', () => {
    expect(contrastRatio(HEX.darkRed700, HEX.darkRed)).toBeGreaterThanOrEqual(4.5)
    expect(contrastRatio(HEX.darkRed700, HEX.darkRedHover)).toBeGreaterThanOrEqual(4.5)
    expect(contrastRatio(HEX.darkRed700, HEX.gray800)).toBeGreaterThanOrEqual(4.5)
    expect(contrastRatio(HEX.darkGray600, HEX.gray800)).toBeGreaterThanOrEqual(4.5)
  })
  it('globals.css remappe bien text-red-700 et text-gray-600 en sombre', () => {
    const css = lire('src/app/globals.css')
    expect(css).toMatch(/\.dark \.text-red-700\s+\{ color: #fecaca !important; \}/)
    expect(css).toMatch(/\.dark \.text-gray-600\s+\{ color: #d1d5db !important; \}/)
  })
})

describe('KO-R9-2 : /registre, bouton « Supprimer »', () => {
  it('text-red-700, plus de rouge pâle', () => {
    // Refonte 2026-12 : entrée destructrice du menu de ligne ; sa couleur est posée par MenuActions.
    expect(ligneAvec('src/components/RegistreRisques.tsx', 'remove(x.id)', 'r.delete')).toContain('danger: true')
    const l = ligneAvec('src/components/ui/MenuActions.tsx', 'a.danger ?', 'text-')
    expect(l).not.toMatch(PALE)
    expect(l).toMatch(/(?<![\w:/-])text-red-700(?![\w/-])/)
  })
})

describe('KO-R9-3 : /incidents, « détecté en n j »', () => {
  it('ligne de date en text-gray-600', () => {
    const src = lire('src/components/IncidentsManager.tsx').split('\n')
    const i = src.findIndex(x => x.includes('n.detectedIn.replace'))
    const conteneur = src[i - 2]
    expect(conteneur).toMatch(/block text-(xs|sm)/)
    expect(conteneur).not.toMatch(PALE)
    expect(conteneur).toMatch(/(?<![\w:/-])text-gray-600(?![\w/-])/)
  })
})

describe('KO-R9-4 : radar d’écosystème', () => {
  const f = 'src/components/EcosystemRadar.tsx'
  it('compteurs de légende, aide au zoom et notes de l’aide lisibles (clair et sombre)', () => {
    for (const m of ['points.filter(p => p.zone === z).length', '{r.zoomHint', '{r.editHint}', '{r.multiLegend}']) {
      const l = ligneAvec(f, m)
      expect(l, m).not.toMatch(/(?<![\w:/-])text-gray-(?:300|400)(?![\w/-])/)
      expect(l, m).not.toMatch(/dark:text-gray-500/)
    }
  })
  it('nested-interactive : le svg qui contient des points focusables (role="button") n’a pas role="img"', () => {
    const src = lire(f)
    const debut = src.indexOf('<svg\n          ref={svgRef}')
    expect(debut).toBeGreaterThan(-1)
    const ouverture = src.slice(debut, src.indexOf('>', src.indexOf('onPointerLeave', debut)))
    expect(ouverture).not.toContain('role="img"')
    expect(ouverture).toContain('role="group"')
    expect(ouverture).toContain('aria-label={r.title}')
    expect(src).toContain('role="button"') // usage clavier des points conservé
  })
})

describe('KO-R9-5 : tableau de bord, encart « risque critique »', () => {
  it('nombre de risques critiques et « Traiter → » en text-red-700', () => {
    const src = lire('src/app/dashboard/page.tsx').split('\n')
    const i = src.findIndex(x => x.includes('t.dashboard.criticalScoreSg'))
    expect(src[i - 1]).not.toMatch(PALE)
    expect(src[i - 1]).toMatch(/(?<![\w:/-])text-red-700(?![\w/-])/)
    const traiter = ligneAvec('src/app/dashboard/page.tsx', '{t.dashboard.treat}')
    expect(traiter).not.toMatch(PALE)
    expect(traiter).toMatch(/(?<![\w:/-])text-red-700(?![\w/-])/)
  })
})

describe('KO-R9-6 : titre « Bonjour, <e-mail> » à 375 px', () => {
  it('le h1 peut couper une adresse sans espace', () => {
    const src = lire('src/app/dashboard/page.tsx').split('\n')
    const i = src.findIndex(x => x.includes('{t.dashboard.greeting}'))
    expect(src[i - 1]).toContain('<h1')
    expect(src[i - 1]).toMatch(/wrap-anywhere|break-all/)
    expect(src[i]).not.toContain("'Analyste'")
  })
})
