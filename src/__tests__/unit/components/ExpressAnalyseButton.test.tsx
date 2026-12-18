// Analyse express : fenêtre accessible (role dialog, Échap, focus rendu) et erreur sans code brut.
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import ExpressAnalyseButton from '@/components/ExpressAnalyseButton'

vi.mock('@/lib/i18n/context', async () => {
  const { fr } = await import('@/lib/i18n/fr')
  return { useTranslation: () => ({ t: fr, locale: 'fr' }) }
})
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn() }) }))

const fetchMock = vi.fn()
beforeEach(() => { fetchMock.mockReset(); vi.stubGlobal('fetch', fetchMock) })

describe('ExpressAnalyseButton', () => {
  it('ouvre un dialogue modal nommé par son titre ; Échap ferme et rend le focus au bouton', () => {
    render(<ExpressAnalyseButton />)
    const bouton = screen.getByRole('button')
    bouton.focus()
    fireEvent.click(bouton)
    const dialog = screen.getByRole('dialog')
    expect(dialog.getAttribute('aria-modal')).toBe('true')
    const titre = document.getElementById(dialog.getAttribute('aria-labelledby') ?? '')
    expect(titre?.tagName).toBe('H2')
    expect(document.activeElement).toBe(screen.getByRole('textbox'))
    fireEvent.keyDown(document, { key: 'Escape' })
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(document.activeElement).toBe(bouton)
  })
  it('erreur 400 sector_required : aucun code technique affiché', async () => {
    fetchMock.mockResolvedValue({ ok: false, json: async () => ({ error: 'sector_required' }) })
    render(<ExpressAnalyseButton />)
    fireEvent.click(screen.getByRole('button'))
    fireEvent.change(screen.getByRole('textbox'), { target: { value: 'Mon analyse' } })
    fireEvent.submit(screen.getByRole('textbox').closest('form')!)
    await waitFor(() => expect(fetchMock).toHaveBeenCalled())
    await screen.findByText('Erreur')
    expect(document.body.textContent).not.toContain('sector_required')
  })
})
