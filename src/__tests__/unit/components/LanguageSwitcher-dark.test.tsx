/**
 * Contraste en thème sombre — sélecteur de langue posé dans une carte sombre (pages /auth/*).
 * Régression : `text-slate-600` sans variante `dark:` donnait ≈ 1,3:1 sur la carte gray-800
 * (texte « FR » illisible, « sombre sur sombre »). Les classes slate ne sont pas remappées par globals.css.
 */
import { describe, it, expect } from 'vitest'
import { render, screen } from '@testing-library/react'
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

  it('variante onDark inchangée (texte blanc)', () => {
    render(<LanguageSwitcher onDark />)
    expect(screen.getByRole('button', { name: /Langue sélectionnée/i }).className).toContain('text-white/80')
  })
})
