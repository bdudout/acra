// Import de tiers : aperçu, confirmation d'un doublon possible, création ; erreurs traduites ; modèle téléchargeable.
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import TierImportPanel from '@/components/TierImportPanel'

vi.mock('@/lib/i18n/context', async () => { const { fr } = await import('@/lib/i18n/fr'); return { useTranslation: () => ({ t: fr, locale: 'fr' }) } })
const apercu = {
  sheet: 'x', counts: { ready: 1, existing: 1, possibleDuplicate: 1, rejected: 1 },
  lines: [
    { line: 2, status: 'READY', nom: 'Alpha', lei: null, pays: 'FR', aliases: [], services: ['Paiement'] },
    { line: 3, status: 'EXISTING', nom: 'Beta', lei: 'B'.repeat(20), pays: null, aliases: [], services: [], duplicateOf: 'Beta SA' },
    { line: 4, status: 'POSSIBLE_DUPLICATE', nom: 'Gamma', lei: null, pays: null, aliases: [], services: [], duplicateOf: 'Gamma SAS' },
    { line: 5, status: 'REJECTED', reason: 'lei_invalide', nom: 'Delta', lei: null, pays: null, aliases: [], services: [] },
  ],
}
const fetchMock = vi.fn()
beforeEach(() => {
  fetchMock.mockReset(); vi.stubGlobal('fetch', fetchMock)
  fetchMock.mockImplementation(async (_u: string, i: RequestInit) => ({ ok: true, json: async () => (JSON.parse(String(i.body)).dryRun ? apercu : { ...apercu, created: 2, services: 1 }) }))
})
const deposer = () => fireEvent.change(screen.getByLabelText('Fichier CSV ou Excel des tiers'), { target: { files: [new File(['Nom\nAlpha\n'], 'tiers.csv', { type: 'text/csv' })] } })

describe('TierImportPanel', () => {
  it('aperçu, doublon confirmé, puis création', async () => {
    const onImported = vi.fn(); render(<TierImportPanel onImported={onImported} />); deposer()
    expect(await screen.findByText(/LEI invalide/)).toBeInTheDocument()
    expect(screen.getByText(/Beta SA/)).toBeInTheDocument()
    fireEvent.click(screen.getByRole('checkbox', { name: /Créer quand même.*Gamma/ }))
    fireEvent.click(screen.getByRole('button', { name: 'Créer 2 tiers' }))
    await waitFor(() => expect(onImported).toHaveBeenCalled())
    expect(screen.getByRole('status')).toHaveTextContent('2 tiers créé(s), 1 service(s) ajouté(s).')
    expect(JSON.parse(fetchMock.mock.calls[1][1].body)).toMatchObject({ dryRun: false, createAnyway: [4] })
  })
  it('colonne du nom absente : message clair', async () => {
    fetchMock.mockResolvedValue({ ok: false, json: async () => ({ error: 'name_column_missing', headers: ['Montant'] }) })
    render(<TierImportPanel onImported={() => {}} />); deposer()
    expect(await screen.findByRole('alert')).toHaveTextContent('Montant')
  })
})
