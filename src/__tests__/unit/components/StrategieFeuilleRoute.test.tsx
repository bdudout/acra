// Lot S4 : onglet « Feuille de route » du détail d'une stratégie — grille axe × trimestre, avancement par axe,
// boutons d'export PPTX et PDF (liens vers /api/strategies/[id]/export).
import { fireEvent, render, screen, within } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import StrategieDetail from '@/components/strategie/StrategieDetail'

vi.mock('@/lib/i18n/context', async () => {
  const { fr } = await import('@/lib/i18n/fr')
  return { useTranslation: () => ({ t: fr, locale: 'fr' }) }
})
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }) }))

const fetchMock = vi.fn()
const json = (body: unknown) => ({ ok: true, status: 200, json: async () => body })
beforeEach(() => {
  fetchMock.mockReset()
  vi.stubGlobal('fetch', fetchMock)
  fetchMock.mockImplementation(async (url: string) => {
    if (url === '/api/strategies/s1') return json({ cadreFige: true, strategie: {
      id: 's1', titre: 'Stratégie cyber 2027', type: 'CYBER', statut: 'VALIDEE', version: 2, description: null,
      periodeDebut: '2027-01-01T00:00:00.000Z', periodeFin: '2027-12-31T00:00:00.000Z', referenceInterne: null, identifiantsExternes: null,
      valideeLe: '2027-01-10T09:00:00.000Z', valideeParNom: 'Alice Martin',
      axes: [{
        id: 'a1', ordre: 0, titre: 'Protéger', description: null,
        objectifs: [{ id: 'ob1', axeId: 'a1', titre: 'MFA généralisée', indicateur: null, cible: null, echeance: '2027-06-30T00:00:00.000Z', kriId: null }],
        rattachements: [{ id: 'r1', axeId: 'a1', sourceType: 'AUDIT', sourceId: 'c1', provenance: 'MANUEL' }, { id: 'r2', axeId: 'a1', sourceType: 'PLAN_ACTION', sourceId: 'p1', provenance: 'MANUEL' }],
      }],
    } })
    if (url === '/api/actions') return json({ items: [
      { source: 'AUDIT', sourceId: 'c1', titre: 'Revue des accès', lien: '/audit/m1', statut: 'FAIT', echeance: '2027-02-01T00:00:00.000Z', porteur: 'DSI' },
      { source: 'PLAN_ACTION', sourceId: 'p1', titre: 'Former les équipes', lien: null, statut: 'A_FAIRE', echeance: null, porteur: null },
    ] })
    return json({})
  })
})

describe('StrategieDetail — onglet Feuille de route', () => {
  it('onglet ARIA présent ; grille axe × trimestre, sans échéance, avancement ; boutons d’export', async () => {
    render(<StrategieDetail id="s1" role="AUDITEUR" />)
    const onglet = await screen.findByRole('tab', { name: 'Feuille de route' })
    fireEvent.click(onglet)
    expect(onglet).toHaveAttribute('aria-selected', 'true')
    const panneau = screen.getByRole('tabpanel')
    expect(panneau).toHaveAttribute('id', onglet.getAttribute('aria-controls'))
    const grille = within(panneau).getByRole('table')
    for (const col of ['Axe', 'T1 2027', 'T2 2027', 'T3 2027', 'T4 2027', 'Sans échéance']) expect(within(grille).getByRole('columnheader', { name: col })).toBeTruthy()
    const ligne = within(grille).getByRole('rowheader', { name: 'Protéger' }).closest('tr')!
    const cellules = within(ligne).getAllByRole('cell')
    expect(cellules[0]).toHaveTextContent('Revue des accès')
    expect(cellules[1]).toHaveTextContent('MFA généralisée')
    expect(cellules[4]).toHaveTextContent('Former les équipes')
    const barre = within(panneau).getByRole('progressbar', { name: /Protéger/ })
    expect(barre).toHaveAttribute('aria-valuenow', '50')
    expect(within(panneau).getAllByText('1 / 2 actions terminées', { exact: false })).toHaveLength(2) // global + axe
    expect(within(panneau).getByRole('link', { name: 'Exporter PPTX' })).toHaveAttribute('href', expect.stringContaining('/api/strategies/s1/export?format=pptx&lang=fr&tz='))
    expect(within(panneau).getByRole('link', { name: 'Exporter PDF' })).toHaveAttribute('href', expect.stringContaining('/api/strategies/s1/export?format=pdf&lang=fr&tz='))
  })
})
