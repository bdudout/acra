// Couloir 1, point 3 (recette 2026-12-16) : /configuration en anglais affichait les
// codes BALE_1…BALE_7 bruts (texte et infobulle). Les catégories de Bâle reprennent
// les libellés existants (t.taxonomie.bale.*), le champ a un nom accessible traduit.
import { describe, expect, it, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import TaxonomieEditor from '@/components/TaxonomieEditor'

vi.mock('@/lib/i18n/context', async () => {
  const { en } = await import('@/lib/i18n/en')
  return { useTranslation: () => ({ t: en, locale: 'en' }) }
})

describe('TaxonomieEditor (en)', () => {
  it('n’affiche pas les codes BALE_n bruts et reprend les libellés de Bâle', () => {
    const { container } = render(<TaxonomieEditor initial={[]} />)
    expect(container.textContent).not.toMatch(/BALE_\d/)
    expect(container.innerHTML).not.toMatch(/title="BALE_\d"/)
    expect(screen.getByTitle('Internal fraud')).toBeInTheDocument()
    expect(screen.getByText('Basel 1')).toBeInTheDocument()
    expect(screen.getByRole('textbox', { name: 'Category name 1' })).toHaveValue('Internal fraud')
  })

  it('garde le code d’une catégorie personnalisée', () => {
    render(<TaxonomieEditor initial={[{ code: 'CAT_9', label: 'Cyber', domaine: 'OP_RISK', ordre: 1, parent: null }]} />)
    expect(screen.getByText('CAT_9')).toBeInTheDocument()
  })
})
