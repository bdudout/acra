// G5b — bascule du récapitulatif « Mes actions » sur la page profil : PATCH /api/user/profile (soi-même), retour
// arrière en cas d'échec.
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import RecapActionsToggle from '@/components/RecapActionsToggle'

vi.mock('@/lib/i18n/context', async () => {
  const { fr } = await import('@/lib/i18n/fr')
  return { useTranslation: () => ({ t: fr, locale: 'fr' }) }
})
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }) }))

const fetchMock = vi.fn()
beforeEach(() => { fetchMock.mockReset(); vi.stubGlobal('fetch', fetchMock) })
const nom = /Recevoir par e-mail le récapitulatif périodique/

describe('RecapActionsToggle', () => {
  it('reflète la valeur initiale ; décocher → PATCH { recapActionsActif: false } puis confirmation', async () => {
    fetchMock.mockResolvedValue({ ok: true, json: async () => ({ ok: true }) })
    render(<RecapActionsToggle initial={true} />)
    const box = screen.getByRole('checkbox', { name: nom })
    expect(box).toBeChecked()
    fireEvent.click(box)
    await waitFor(() => expect(fetchMock).toHaveBeenCalled())
    expect(fetchMock.mock.calls[0][0]).toBe('/api/user/profile')
    expect(fetchMock.mock.calls[0][1].method).toBe('PATCH')
    expect(JSON.parse(fetchMock.mock.calls[0][1].body)).toEqual({ recapActionsActif: false })
    expect(await screen.findByRole('status')).toHaveTextContent('Préférence enregistrée.')
    expect(box).not.toBeChecked()
  })
  it('échec → valeur précédente et message d’erreur', async () => {
    fetchMock.mockResolvedValue({ ok: false, json: async () => ({}) })
    render(<RecapActionsToggle initial={false} />)
    fireEvent.click(screen.getByRole('checkbox', { name: nom }))
    expect(await screen.findByRole('alert')).toHaveTextContent('Échec de l’enregistrement.')
    expect(screen.getByRole('checkbox', { name: nom })).not.toBeChecked()
  })
})
