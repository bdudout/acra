// Lot « simplicité nouveaux utilisateurs » (audit UX 2026-12-15, A9) : /validations affiche date et heure sans les secondes.
import { render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import DemandesValidation from '@/components/DemandesValidation'

vi.mock('@/lib/i18n/context', async () => {
  const { fr } = await import('@/lib/i18n/fr')
  return { useTranslation: () => ({ t: fr, locale: 'fr' }) }
})
const demande = { id: 'd1', type: 'SUPPRESSION_CONTRAT_TIC', libelle: 'C-1', demandeur: 'Alice', peutDecider: true, peutAnnuler: false, statut: 'EN_ATTENTE', createdAt: '2026-12-15T22:49:55Z', decideLe: null, motifDecision: null, commentaire: null, valideur: null }
vi.stubGlobal('fetch', vi.fn(async () => ({ ok: true, json: async () => ({ demandes: [demande], enAttente: 1 }) })))

describe('DemandesValidation — horodatage (A9)', () => {
  it('pas de secondes dans l’horodatage', async () => {
    const { container } = render(<DemandesValidation />)
    await screen.findByText(/C-1/)
    expect(container.textContent).not.toMatch(/\d{1,2}:\d{2}:\d{2}/)
    expect(container.textContent).toMatch(/\d{1,2}:\d{2}/)
  })
})
