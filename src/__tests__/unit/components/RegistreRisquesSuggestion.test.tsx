// Registre : appliquer une vraisemblance suggérée traite la réponse du PATCH comme l'enregistrement du formulaire
// (erreur affichée, bandeau « demande transmise » en double validation) — lot L1-bis.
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

const risk = {
  id: 'r1', intitule: 'Fraude au virement', taxonomieCode: null, familleRisqueTic: null, processusId: null, processusNom: null,
  entite: null, proprietaire: null, statut: 'ACCEPTE', provenance: 'MANUEL',
  graviteInherente: 4, vraisemblanceInherente: 4, graviteResiduelle: 4, vraisemblanceResiduelle: 1, niveauInherent: 16, niveauResiduel: 4,
  actionsSummary: { total: 0, faits: 0, enCours: 0, aFaire: 0, enRetard: 0, tauxAvancement: 0 },
  calibration: { occurrences: 3, vraisemblanceSuggeree: 3 }, controleEfficacite: null,
}
const fetchMock = vi.fn()
const rep = (status: number, b: unknown) => Promise.resolve({ ok: status < 300, status, json: async () => b } as Response)
const monter = (patch: () => Promise<Response>) => {
  fetchMock.mockImplementation((url: string, init?: RequestInit) => {
    if (init?.method === 'PATCH') return patch()
    if (url.startsWith('/api/risk-items?')) return rep(200, {
      active: true, risks: [risk], pagination: { page: 1, taille: 50, total: 1, pages: 1 },
      synthese: { total: 1, entiteFrequente: null, valeurs: { category: [], process: [], statut: ['ACCEPTE'] } },
    })
    if (url === '/api/taxonomie') return rep(200, { taxonomie: [] })
    if (url === '/api/processus') return rep(200, { processus: [] })
    return rep(200, { ok: true })
  })
}
beforeEach(() => {
  fetchMock.mockReset()
  vi.stubGlobal('fetch', fetchMock)
  vi.stubGlobal('confirm', () => true)
})
const appliquer = async () => {
  render(<RegistreRisques canEdit />)
  await screen.findByText('Fraude au virement')
  fireEvent.click(screen.getByRole('button', { name: /V3 suggérée/ }))
}

describe('RegistreRisques — application d’une suggestion de vraisemblance', () => {
  it('202 (double validation) : bandeau « demande transmise »', async () => {
    monter(() => rep(202, { doubleValidation: true, demandeId: 'd1', existante: false }))
    await appliquer()
    expect(await screen.findByText(fr.doubleValidation.transmise, { exact: false })).toBeTruthy()
  })
  it('400 cotation_residuelle_requise : message d’erreur visible (formulaire fermé)', async () => {
    monter(() => rep(400, { error: 'cotation_residuelle_requise' }))
    await appliquer()
    expect((await screen.findByRole('alert')).textContent).toContain(fr.registre.errors.cotation_residuelle_requise)
  })
})
