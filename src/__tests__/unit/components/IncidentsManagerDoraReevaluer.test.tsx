// Incident horodaté « majeur » que la règle du RTS (UE) 2024/1772 ne classe plus majeur : il reste signalé dans le registre
// des incidents, avec l'explication et le lien vers son évaluation.
import { fireEvent, render, screen } from '@testing-library/react'
import { expect, it, vi } from 'vitest'
import IncidentsManager from '@/components/IncidentsManager'
import { resolveIncidentsConfig } from '@/lib/incidents-config'
import { fr } from '@/lib/i18n/fr'

vi.mock('@/lib/i18n/context', async () => {
  const { fr } = await import('@/lib/i18n/fr')
  return { useTranslation: () => ({ t: fr, locale: 'fr' }) }
})
vi.mock('next/navigation', () => ({ useSearchParams: () => new URLSearchParams(), useRouter: () => ({ replace: vi.fn() }), usePathname: () => '/incidents' }))
vi.mock('@/components/AutocompleteInput', () => ({ default: () => <input /> }))

const cfg = resolveIncidentsConfig({ regimes: [], seuilGrandePerte: 5000 })
const ok = (b: unknown) => Promise.resolve({ ok: true, status: 200, json: async () => b } as Response)
const echeances = [['INITIALE', '2026-10-01T10:00:00Z'], ['INTERMEDIAIRE', null], ['FINALE', null]].map(([phase, soumiseLe]) => ({ phase, echeance: null, statut: 'INAPPLICABLE', soumiseLe }))
const incident = {
  id: 'i1', intitule: 'Panne du virement', description: null, statut: 'QUALIFIE', dateSurvenance: null, dateDetection: null, createdAt: '2026-10-01T08:00:00Z',
  montantBrut: null, recuperations: null, taxonomieCode: null, processusId: null, riskItemId: null,
  doraReporting: { classe: 'SIGNIFICATIF', aReevaluer: true, echeances, synthese: { applicable: false, prochaineEcheance: null, enRetard: 0, soumises: 0 } },
}

it('badge « à réévaluer » dans la liste, explication et lien d’évaluation dans le détail', async () => {
  vi.stubGlobal('fetch', vi.fn((url: string) => {
    if (url.startsWith('/api/incidents?') && !url.includes('vue=')) return ok({ incidents: [incident], active: true, config: cfg })
    if (url === '/api/taxonomie') return ok({ taxonomie: [] })
    if (url === '/api/processus') return ok({ processus: [] })
    return ok({ incidents: [], risks: [] })
  }))
  render(<IncidentsManager canQualify reglementaireActive />)
  fireEvent.click(await screen.findByRole('button', { name: fr.reglementaire.aReevaluer }))
  expect(screen.getByText(fr.reglementaire.aReevaluerAide)).toBeInTheDocument()
  expect(screen.queryByText(fr.incidents.doraNonApplicable)).toBeNull()
  expect(screen.getByRole('link', { name: fr.reglementaire.assess })).toHaveAttribute('href', '/reglementaire?incident=i1')
})
