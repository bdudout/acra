/**
 * Contraste en thème sombre — sélecteur de langue posé dans une carte sombre (pages /auth/*).
 * Régression : `text-slate-600` sans variante `dark:` donnait ≈ 1,3:1 sur la carte gray-800
 * (texte « FR » illisible, « sombre sur sombre »). Les classes slate ne sont pas remappées par globals.css.
 */
import { describe, it, expect, afterEach, vi } from 'vitest'
import { fireEvent, render, screen } from '@testing-library/react'
import LanguageSwitcher from '@/components/LanguageSwitcher'

describe('LanguageSwitcher — thème sombre', () => {
  it('variante par défaut : le bouton a une couleur claire en thème sombre', () => {
    render(<LanguageSwitcher />)
    const btn = screen.getByRole('button', { name: /Langue sélectionnée/i })
    expect(btn.className).toMatch(/dark:text-(slate|gray)-(100|200|300)/)
    expect(btn.className).toMatch(/dark:hover:text-white/)
  })

  it('variante par défaut : le chevron reste visible en thème sombre', () => {
    const { container } = render(<LanguageSwitcher />)
    const chevron = container.querySelector('svg.lucide-chevron-down')
    expect(chevron?.getAttribute('class') ?? '').toMatch(/dark:text-(slate|gray)-(300|400)/)
  })

  // Recette 2026-12-16 E-K4 : le menu OUVERT restait clair (bg-slate-50) en thème sombre et la langue
  // active, en indigo clair sur fond clair, tombait à 1,76:1.
  it('menu ouvert : fond, bordure et textes ont une variante sombre', () => {
    render(<LanguageSwitcher />)
    fireEvent.click(screen.getByRole('button', { name: /Langue sélectionnée/i }))
    const menu = screen.getByRole('listbox')
    expect(menu.className).toMatch(/dark:bg-(slate|gray)-(800|900)/)
    expect(menu.className).toMatch(/dark:border-(slate|gray)-(600|700)/)
    const options = screen.getAllByRole('option').map(o => o.querySelector('button') as HTMLButtonElement)
    const actif = options.find(b => b.closest('[aria-selected="true"]'))!
    const inactif = options.find(b => b.closest('[aria-selected="false"]'))!
    // Élément actif : texte clair sur fond sombre (≥ 4,5:1), plus de texte indigo clair sur fond clair.
    expect(actif.className).toMatch(/dark:bg-(slate|gray)-700/)
    expect(actif.className).toMatch(/dark:text-(white|ebios-(100|200))/)
    // Éléments inactifs : texte clair et survol sombre.
    expect(inactif.className).toMatch(/dark:text-(slate|gray)-(100|200)/)
    expect(inactif.className).toMatch(/dark:hover:bg-(slate|gray)-700/)
  })

  it('variante onDark inchangée (texte blanc)', () => {
    render(<LanguageSwitcher onDark />)
    expect(screen.getByRole('button', { name: /Langue sélectionnée/i }).className).toContain('text-white/80')
  })
})

// FIN-KO-3 (rejeu final 2026-12-16) : le menu ouvert passait SOUS le bandeau cookies (z-50, fixé en bas) et sortait
// de l'écran. Il passe au-dessus du bandeau et s'ouvre vers le haut quand la place manque en dessous.
describe('LanguageSwitcher — position du menu ouvert (FIN-KO-3)', () => {
  afterEach(() => { vi.restoreAllMocks() })
  const ouvrirAvecBouton = (bottom: number) => {
    render(<LanguageSwitcher />)
    const btn = screen.getByRole('button', { name: /Langue sélectionnée/i })
    vi.spyOn(btn, 'getBoundingClientRect').mockReturnValue({ top: bottom - 32, bottom, left: 0, right: 80, width: 80, height: 32, x: 0, y: bottom - 32, toJSON: () => ({}) } as DOMRect)
    fireEvent.click(btn)
    return screen.getByRole('listbox')
  }
  it('au-dessus du bandeau cookies (z-index > z-50)', () => {
    const menu = ouvrirAvecBouton(100)
    const z = /(?:^|\s)z-(?:\[(\d+)\]|(\d+))(?:\s|$)/.exec(menu.className)
    expect(z).not.toBeNull()
    expect(Number(z![1] ?? z![2])).toBeGreaterThan(50)
  })
  it('place suffisante en dessous : s\'ouvre vers le bas', () => {
    const menu = ouvrirAvecBouton(100)
    expect(menu.className).toContain('top-full')
    expect(menu.className).not.toContain('bottom-full')
  })
  it('près du bas de la fenêtre : s\'ouvre vers le haut', () => {
    const menu = ouvrirAvecBouton(window.innerHeight - 40)
    expect(menu.className).toContain('bottom-full')
    expect(menu.className).not.toContain('top-full')
  })
  it('reste dans la fenêtre : hauteur bornée et défilement', () => {
    const menu = ouvrirAvecBouton(100)
    expect(menu.className).toMatch(/max-h-/)
    expect(menu.className).toContain('overflow-y-auto')
  })
})
