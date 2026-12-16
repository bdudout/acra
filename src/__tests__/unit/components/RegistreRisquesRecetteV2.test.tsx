// Recette 2026-12-16 (v2-couloir-1, amélioration) : Échap ferme le formulaire « Déclarer un risque » (panneau non modal),
// le focus est placé dans le premier champ à l'ouverture et rendu au bouton à la fermeture.
import { fireEvent, render, screen } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import RegistreRisques from '@/components/RegistreRisques'
import { fr } from '@/lib/i18n/fr'

vi.mock('@/lib/i18n/context', async () => {
  const { fr } = await import('@/lib/i18n/fr')
  return { useTranslation: () => ({ t: fr, locale: 'fr' }) }
})
vi.mock('next/navigation', () => ({ useSearchParams: () => new URLSearchParams(), useRouter: () => ({ replace: vi.fn() }), usePathname: () => '/registre' }))
vi.mock('@/components/AutocompleteInput', () => ({ default: () => <input /> }))
vi.mock('@/components/SectorSuggestionsPanel', () => ({ default: () => null }))
vi.mock('@/components/RisquesViewTabs', () => ({ default: () => null }))
vi.mock('@/components/PropositionsRisquesTic', () => ({ default: () => null }))

const ok = (b: unknown) => Promise.resolve({ ok: true, status: 200, json: async () => b } as Response)
beforeEach(() => {
  vi.stubGlobal('fetch', vi.fn((url: string) => {
    if (url.startsWith('/api/risk-items?')) return ok({ active: true, risks: [], pagination: { page: 1, taille: 50, total: 0, pages: 1 }, synthese: { total: 0, entiteFrequente: null, valeurs: {} } })
    if (url === '/api/taxonomie') return ok({ taxonomie: [] })
    if (url === '/api/processus') return ok({ processus: [] })
    return ok({})
  }))
})

describe('RegistreRisques — formulaire « Déclarer un risque »', () => {
  it('focus dans le premier champ ; Échap ferme et rend le focus au bouton', async () => {
    render(<RegistreRisques canEdit />)
    const bouton = await screen.findByRole('button', { name: fr.registre.newBtn })
    bouton.focus()
    fireEvent.click(bouton)
    const champ = screen.getByRole('textbox', { name: fr.registre.intitulePlaceholder })
    expect(document.activeElement).toBe(champ)
    fireEvent.keyDown(champ, { key: 'Escape' })
    expect(screen.queryByRole('textbox', { name: fr.registre.intitulePlaceholder })).toBeNull()
    expect(document.activeElement?.textContent).toBe(fr.registre.newBtn)
  })
})
