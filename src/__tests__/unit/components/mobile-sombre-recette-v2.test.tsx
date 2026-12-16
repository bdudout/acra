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
