// Recette 2026-12-16 (v2-couloir-1 §2.3, §2.4) : pas de débordement horizontal à 375 px, contraste ≥ 4,5:1 en thème sombre.
// jsdom ne calcule pas la mise en page : on vérifie les classes qui garantissent le retour à la ligne et la largeur bornée,
// et les couleurs effectives du thème sombre (remappage de globals.css) par le calcul de contraste WCAG.
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import Pagination from '@/components/Pagination'
import PlanificationSettings from '@/components/PlanificationSettings'
import { contrastRatio } from '@/lib/contrast-color'

vi.mock('@/lib/i18n/context', async () => {
  const { fr } = await import('@/lib/i18n/fr')
  return { useTranslation: () => ({ t: fr, locale: 'fr' }) }
})

const racine = join(__dirname, '..', '..', '..')
const css = readFileSync(join(racine, 'app', 'globals.css'), 'utf8')
/** Couleur effective d'une classe de texte en thème sombre (remappage `.dark .text-x`), sinon null. */
function couleurSombre(classe: string): string | null {
  const m = css.match(new RegExp(`\\.dark \\.${classe.replace(/[-/]/g, m => `\\${m}`)}\\s*\\{\\s*color:\\s*(#[0-9a-fA-F]{6})`))
  return m ? m[1] : null
}

describe('contrastRatio (WCAG 2.1)', () => {
  it('noir sur blanc = 21, même couleur = 1', () => {
    expect(contrastRatio('#000000', '#ffffff')).toBeCloseTo(21, 1)
    expect(contrastRatio('#777777', '#777777')).toBeCloseTo(1, 5)
  })
  it('opacité : la couleur mélangée au fond baisse le contraste (cause de 3,05:1 sur /configuration)', () => {
    expect(contrastRatio('#8191f8', '#111827', 0.6)).toBeLessThan(4.5)
    expect(contrastRatio('#8191f8', '#111827')).toBeGreaterThanOrEqual(4.5)
  })
})

describe('Thème sombre — contraste des textes signalés', () => {
  // Surfaces sombres : carte (bg-white → gray-800), page et cartes grisées (bg-gray-50 → gray-900).
  for (const fond of ['#1f2937', '#111827']) {
    it(`« Supprimer » (text-red-500), lien (text-ebios-600) et description (text-gray-500) ≥ 4,5:1 sur ${fond}`, () => {
      for (const classe of ['text-red-500', 'text-ebios-600', 'text-gray-500']) {
        const c = couleurSombre(classe)
        expect(c, classe).not.toBeNull()
        expect(contrastRatio(c!, fond), classe).toBeGreaterThanOrEqual(4.5)
      }
    })
  }
  it('/configuration > Fonctionnalités : une option indisponible n’atténue pas ses textes (opacité réservée à l’interrupteur)', () => {
    const src = readFileSync(join(racine, 'app', 'configuration', 'page.tsx'), 'utf8')
    expect(src).not.toMatch(/\$\{off \? 'opacity-60' : ''\}/)
  })
})

describe('Mobile 375 px — retour à la ligne et largeur bornée', () => {
  it('Pagination (/registre) : les commandes reviennent à la ligne', () => {
    render(<Pagination pagination={{ page: 1, pages: 3, total: 120, taille: 50 }} onPage={() => {}} onTaille={() => {}} />)
    const nav = screen.getByRole('navigation')
    const commandes = screen.getByRole('combobox').closest('label')!.parentElement!
    expect(nav.className).toContain('flex-wrap')
    expect(commandes.className).toContain('flex-wrap')
  })
  it('Planification (/configuration > Référentiels et options) : le choix du mode ne dépasse pas la largeur', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => ({ ok: true, json: async () => ({ planificationConfig: { modeDefaut: 'FIGE', doubleRegard: false, seuilAnglesMortsAns: 3, AUDIT: { preparateurs: [], validateurs: [] }, CONTROLE: { preparateurs: [], validateurs: [] } } }) })))
    render(<PlanificationSettings />)
    const mode = await screen.findByLabelText('Mode par défaut des plans')
    expect(mode.className).toContain('max-w-full')
    expect(mode.closest('label')!.className).toContain('max-w-full')
  })
})

// ─── Recette v2-rejeu-4 (2026-12-16) : K1, K2, K3 sur /analyses/[id] ─────────
// Couleurs Tailwind v4 (sRGB) utilisées par les classes vérifiées ci-dessous.
const TW: Record<string, string> = {
  'gray-400': '#99a1af', 'gray-500': '#6a7282', 'gray-800': '#1e2939',
  'green-600': '#00a63e', 'green-700': '#008236', 'green-800': '#016630',
  'amber-500': '#fe9a00', 'amber-600': '#e17100', 'amber-700': '#bb4d00', 'amber-800': '#973c00',
  'red-600': '#e7000b', 'red-700': '#c10007',
}
const source = (rel: string) => readFileSync(join(racine, rel), 'utf8')
const PANNEAUX_FICHE = ['components/DerogationsPanel.tsx', 'components/ResidualRisksPanel.tsx', 'components/AccessPanel.tsx', 'components/RevisionPanel.tsx', 'components/DerogationsRegistre.tsx']

describe('K1 — thème sombre : textes informatifs des panneaux ≥ 4,5:1', () => {
  it('dark:text-gray-500 sur la carte sombre est sous le seuil (cause mesurée 3,03:1)', () => {
    expect(contrastRatio(TW['gray-500'], TW['gray-800'])).toBeLessThan(4.5)
  })
  it('aucun panneau de la fiche ne force dark:text-gray-500 ni dark:text-gray-600', () => {
    for (const f of PANNEAUX_FICHE) expect(source(f), f).not.toMatch(/dark:text-gray-(500|600)\b/)
  })
  it('« Aucune dérogation » et « Seule la Direction métier… » : gris lisible en clair et en sombre', () => {
    const vide = source('components/DerogationsPanel.tsx').match(/<p className="([^"]*)"[^>]*>\{d\.empty\}/)
    const lecture = source('components/ResidualRisksPanel.tsx').match(/<p className="([^"]*)"[^>]*>\{r\.readOnlyHint\}/)
    for (const m of [vide, lecture]) {
      expect(m).not.toBeNull()
      const cls = m![1].split(/\s+/)
      expect(cls).toContain('text-gray-500')
      expect(cls).not.toContain('text-gray-400')
      // clair : gray-500 sur blanc ; sombre : remappage .dark .text-gray-500 sur la carte sombre
      expect(contrastRatio(TW['gray-500'], '#ffffff')).toBeGreaterThanOrEqual(4.5)
      expect(contrastRatio(couleurSombre('text-gray-500')!, TW['gray-800'])).toBeGreaterThanOrEqual(4.5)
    }
  })
})

describe('K2 — mobile 375 px en allemand : en-têtes et boutons des panneaux reviennent à la ligne', () => {
  it('DerogationsPanel : l’en-tête passe à la ligne et « + Ausnahmegenehmigung beantragen » se coupe', () => {
    const src = source('components/DerogationsPanel.tsx')
    const entete = src.match(/<div className="([^"]*)">\s*<h3[^>]*>[\s\S]*?\{d\.title\}/)
    expect(entete).not.toBeNull()
    expect(entete![1]).toContain('flex-wrap')
    const bouton = src.match(/<button onClick=\{\(\) => setCreating\(v => !v\)\} className="([^"]*)"/)
    expect(bouton).not.toBeNull()
    expect(bouton![1]).toContain('whitespace-normal')
    expect(bouton![1]).toContain('break-words')
    expect(bouton![1]).toContain('min-w-0')
  })
  it('ResidualRisksPanel, AccessPanel : rangées de titre et de boutons en flex-wrap', () => {
    const res = source('components/ResidualRisksPanel.tsx')
    expect(res).toMatch(/<div className="flex flex-wrap items-center justify-between[^"]*">\s*<h2/)
    expect(res).toMatch(/<div className="flex flex-wrap items-center justify-between[^"]*">\s*<span[^>]*>\{r\.summaryTitle\}/)
    const acc = source('components/AccessPanel.tsx')
    expect(acc).toMatch(/<div className="flex flex-wrap items-center gap-3 mb-4">/)
    expect(acc).toMatch(/<div className="flex flex-wrap gap-2">\s*<button\s+onClick=\{\(\) => handleApprobation\('APPROUVER'\)\}/)
    const rev = source('components/RevisionPanel.tsx')
    expect(rev).not.toMatch(/whitespace-nowrap/)
  })
})

describe('K3 — boutons colorés à texte blanc ≥ 4,5:1 (clair et sombre : ni le fond ni le blanc ne sont remappés)', () => {
  it('les fonds incriminés sont sous le seuil, les fonds retenus au-dessus', () => {
    expect(contrastRatio('#ffffff', TW['green-600'])).toBeLessThan(4.5)
    expect(contrastRatio('#ffffff', TW['amber-500'])).toBeLessThan(4.5)
    for (const c of ['green-700', 'green-800', 'amber-700', 'amber-800', 'red-600', 'red-700']) {
      expect(contrastRatio('#ffffff', TW[c]), c).toBeGreaterThanOrEqual(4.5)
    }
  })
  it('« Approuver », « Accepter » et les avis de dérogation n’utilisent plus blanc sur green-600', () => {
    for (const f of ['components/AccessPanel.tsx', 'components/ResidualRisksPanel.tsx', 'components/DerogationsPanel.tsx']) {
      const src = source(f)
      expect(src, f).not.toMatch(/bg-green-600[^"`]*text-white|text-white[^"`]*bg-green-600/)
      expect(src, f).not.toMatch(/bg-amber-500[^"`]*text-white|text-white[^"`]*bg-amber-500/)
    }
    expect(css).not.toMatch(/\.dark \.bg-green-700|\.dark \.bg-amber-700|\.dark \.text-white/)
  })
})

// ─── Recette v2-rejeu-5 (2026-12-16) : KO-R5-2 et KO-R5-4 ─────────────────────
describe('KO-R5-2 — axe color-contrast : sous-titre du logo et « ⌘K » ≥ 4,5:1 en clair et en sombre', () => {
  // Fonds : barre de navigation (bg-white → gray-800 en sombre), champ de recherche (bg-gray-50 → gray-900).
  const cas = [
    { fichier: 'components/Navbar.tsx', motif: /<span className="([^"]*)">\{branding\.baseline\}/, clair: '#ffffff', sombre: '#1f2937' },
    { fichier: 'components/GlobalSearch.tsx', motif: /<span className="([^"]*)">⌘K<\/span>/, clair: '#f9fafb', sombre: '#111827' },
  ]
  for (const { fichier, motif, clair, sombre } of cas) {
    it(fichier, () => {
      const m = source(fichier).match(motif)
      expect(m, fichier).not.toBeNull()
      const cls = m![1].split(/\s+/)
      const texte = cls.find(c => /^text-gray-\d00$/.test(c))
      expect(texte, fichier).toBeDefined()
      const tw: Record<string, string> = { ...TW, 'gray-600': '#4a5565', 'gray-700': '#364153' }
      const couleurClair = tw[texte!.replace('text-', '')]
      expect(couleurClair, texte).toBeDefined()
      expect(contrastRatio(couleurClair, clair), `${texte} en clair`).toBeGreaterThanOrEqual(4.5)
      // Sombre : une variante dark:text-* explicite l'emporte, sinon le remappage de globals.css.
      const dark = cls.find(c => c.startsWith('dark:text-'))
      const couleurSombreEff = dark ? tw[dark.replace('dark:text-', '')] : couleurSombre(texte!)
      expect(couleurSombreEff, `${texte} en sombre`).toBeTruthy()
      expect(contrastRatio(couleurSombreEff!, sombre), `${texte} en sombre`).toBeGreaterThanOrEqual(4.5)
    })
  }
})

describe('KO-R5-4 — mobile 375 px : la matrice des risques défile au lieu d’élargir /analyses/[id]', () => {
  it('RiskMatrix : la table est dans un conteneur à défilement horizontal borné', () => {
    const m = source('components/RiskMatrix.tsx').match(/<div className="([^"]*)">\s*<table[^>]*aria-label=\{t\.a11y\.riskMatrix\}/)
    expect(m).not.toBeNull()
    for (const c of ['overflow-x-auto', 'max-w-full', 'min-w-0']) expect(m![1].split(/\s+/)).toContain(c)
  })
  it('RiskMatrixTabs : la carte ne s’élargit pas (min-w-0)', () => {
    expect(source('components/RiskMatrixTabs.tsx')).toMatch(/<div className="card p-5 min-w-0[^"]*">/)
  })
  it('/analyses/[id] : les colonnes de la grille principale ont min-w-0', () => {
    const page = source('app/analyses/[id]/page.tsx')
    expect(page).toMatch(/<div className="grid grid-cols-1 lg:grid-cols-3 gap-6 min-w-0">/)
    expect(page).toMatch(/<div className="lg:col-span-2 space-y-6 min-w-0">/)
    expect(page).toMatch(/<div className="space-y-4 min-w-0">\s*\{\/\* Socle toggle/)
  })
})
