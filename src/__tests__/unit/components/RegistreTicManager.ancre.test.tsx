// Lot G3b (relecture) — lien « un clic vers chaque donnée bloquante » : /registre-tic#contrat-<id> mène à la ligne.
import { render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import RegistreTicManager from '@/components/RegistreTicManager'

vi.mock('@/lib/i18n/context', async () => {
  const { fr } = await import('@/lib/i18n/fr')
  return { useTranslation: () => ({ t: fr, locale: 'fr' }) }
})
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }), useSearchParams: () => new URLSearchParams() }))

const list = {
  active: true, canManage: false, completude: { total: 1, complets: 1, incomplets: 0, taux: 1 },
  synthese: { arrangements: 1, prestataires: 1, critiques: 0, sousTraitance: 0, concentrationTop: null, expirentBientot: 0 }, tiersOptions: [],
  arrangements: [{ id: 'a1', reference: 'C-1', prestataireNom: 'ACME', identifiant: null, pays: null, typeService: 'CLOUD', fonctionSupportee: null, criticite: 'NON_CRITIQUE', dateDebut: null, dateFin: null, paysDonnees: null, sousTraitance: false, champsManquants: [], questionnaire: [], statutQualite: 'BROUILLON', contestee: false }],
}
const scroll = vi.fn()
beforeEach(() => {
  vi.stubGlobal('fetch', vi.fn(() => Promise.resolve({ ok: true, status: 200, json: async () => list } as Response)))
  Element.prototype.scrollIntoView = scroll
  scroll.mockReset()
})
afterEach(() => { window.location.hash = '' })

describe('RegistreTicManager — ancre de contrat', () => {
  it('chaque ligne porte l’ancre contrat-<id>', async () => {
    render(<RegistreTicManager canManage={false} />)
    const cell = await screen.findByText('C-1')
    expect(cell.closest('tr')!.id).toBe('contrat-a1')
  })
  it('hash #contrat-<id> au chargement : défilement vers la ligne', async () => {
    window.location.hash = '#contrat-a1'
    render(<RegistreTicManager canManage={false} />)
    await screen.findByText('C-1')
    await waitFor(() => expect(scroll).toHaveBeenCalled())
    expect((scroll.mock.contexts[0] as HTMLElement).id).toBe('contrat-a1')
  })
})
