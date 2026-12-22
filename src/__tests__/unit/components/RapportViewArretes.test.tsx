// Lot G3b — édition arrêtée : part non validée, écart N vs N-1, objets bloquants avec lien vers leur fiche.
import { fireEvent, render, screen } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import RapportView from '@/components/RapportView'

vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }) }))
vi.mock('next/link', () => ({ default: ({ children, href }: { children: React.ReactNode; href: string }) => <a href={href}>{children}</a> }))
vi.mock('@/lib/i18n/context', async () => {
  const { fr } = await import('@/lib/i18n/fr')
  return { useTranslation: () => ({ t: fr, locale: 'fr' }) }
})

const edition = (o = {}) => ({
  id: 'e2', code: 'R-TIC', statut: 'BROUILLON', periodeDebut: '2026-01-01T00:00:00.000Z', periodeFin: '2026-12-31T00:00:00.000Z', createdById: 'u1', canWrite: true, destinataires: [],
  contenu: { code: 'R-TIC', periode: { debut: '2026-01-01', fin: '2026-12-31' }, genereLe: '2027-01-02T05:00:00.000Z', deviseReference: 'EUR',
    qualite: { total: 4, brouillon: 1, valide: 3, valide4yeux: 0, contestees: 0, pourcentBrouillon: 25 },
    sections: [{ id: 'tic_synthese', blocs: [{ type: 'kpis', items: [{ cle: 'tic.arrangements', valeur: 5 }, { cle: 'tic.prestataires', valeur: 2 }] }] }] },
  precedente: { id: 'e1', statut: 'DIFFUSE', periodeDebut: '2025-01-01T00:00:00.000Z', periodeFin: '2025-12-31T00:00:00.000Z' },
  deltas: { 'tic_synthese.tic.arrangements': { actuel: 5, precedent: 3, delta: 2 }, 'tic_synthese.tic.prestataires': { actuel: 2, precedent: 3, delta: -1 } },
  ...o,
})
const fetchMock = vi.fn()
const rep = (b: unknown, status = 200) => Promise.resolve({ ok: status < 400, status, json: async () => b } as Response)
beforeEach(() => { fetchMock.mockReset(); vi.stubGlobal('fetch', fetchMock) })

describe('RapportView — édition arrêtée', () => {
  it('affiche la part de données en brouillon, l’édition de comparaison et les écarts par indicateur', async () => {
    fetchMock.mockImplementation(() => rep(edition()))
    render(<RapportView id="e2" />)
    expect(await screen.findByText('25 % des données en brouillon (1 / 4)')).toBeTruthy()
    expect(screen.getByText(/Comparée à l’édition du 01\/01\/2025 au 31\/12\/2025/)).toBeTruthy()
    expect(screen.getByText('+2').getAttribute('title')).toBe('vs édition précédente')
    expect(screen.getByText('−1')).toBeTruthy()
  })
  it('sans édition précédente : aucun écart affiché', async () => {
    fetchMock.mockImplementation(() => rep(edition({ precedente: null, deltas: {} })))
    render(<RapportView id="e2" />)
    expect(await screen.findByText('Accords contractuels')).toBeTruthy()
    expect(screen.queryByText('+2')).toBeNull()
  })
  it('régénération bloquée par la qualité : message et lien vers chaque fiche', async () => {
    fetchMock.mockImplementation((_u: string, init?: RequestInit) => init?.method === 'PATCH'
      ? rep({ error: 'edition_bloquee_qualite', bloquants: [{ id: 'a1', type: 'CONTRAT_TIC', libelle: 'C-1 — Hébergeur', raison: 'non_valide', href: '/registre-tic#contrat-a1' }] }, 409)
      : rep(edition()))
    render(<RapportView id="e2" />)
    fireEvent.click(await screen.findByRole('button', { name: 'Régénérer' }))
    expect(await screen.findByRole('alert')).toBeTruthy()
    const lien = await screen.findByRole('link', { name: /C-1 — Hébergeur/ })
    expect(lien.getAttribute('href')).toBe('/registre-tic#contrat-a1')
    expect(screen.getByText(/Non validé/)).toBeTruthy()
  })
})
