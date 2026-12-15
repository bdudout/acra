// Rétention du journal d'audit : affichage de la durée et des purges archivées ; enregistrement ; durée hors bornes refusée.
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import RetentionJournal from '@/components/RetentionJournal'

vi.mock('@/lib/i18n/context', async () => {
  const { fr } = await import('@/lib/i18n/fr')
  return { useTranslation: () => ({ t: fr, locale: 'fr' }) }
})
const etat = { retentionMois: 60, min: 12, max: 240, purges: [{ id: 'p1', nb: 1500, jusquaSeq: '1500', avant: '2021-11-03T00:00:00Z', archiveCle: 'audit-archives/journal-1-1500-2026-11-03.jsonl.gz', archiveSha256: 'a'.repeat(64), createdAt: '2026-11-03T03:00:00Z' }] }
const fetchMock = vi.fn()
beforeEach(() => {
  fetchMock.mockReset()
  fetchMock.mockImplementation(async (_u: string, init?: RequestInit) => (init?.method === 'PUT'
    ? (JSON.parse(String(init.body)).retentionMois === 6 ? { ok: false, json: async () => ({ error: 'retention_hors_bornes' }) } : { ok: true, json: async () => ({}) })
    : { ok: true, json: async () => etat }))
  vi.stubGlobal('fetch', fetchMock)
})

describe('RetentionJournal', () => {
  it('affiche la durée et les purges archivées', async () => {
    render(<RetentionJournal />)
    expect(await screen.findByText('Conservation actuelle : 60 mois.')).toBeInTheDocument()
    expect(screen.getByText('audit-archives/journal-1-1500-2026-11-03.jsonl.gz')).toBeInTheDocument()
  })
  it('enregistre une durée ; refuse une durée hors bornes', async () => {
    render(<RetentionJournal />)
    const champ = await screen.findByLabelText(/Durée de conservation en mois/)
    fireEvent.change(champ, { target: { value: '120' } })
    fireEvent.click(screen.getByRole('button', { name: 'Enregistrer' }))
    expect(await screen.findByRole('status')).toHaveTextContent('Rétention enregistrée.')
    expect(JSON.parse(fetchMock.mock.calls.find(c => c[1]?.method === 'PUT')![1].body)).toEqual({ retentionMois: 120 })
    fireEvent.change(champ, { target: { value: '6' } })
    fireEvent.click(screen.getByRole('button', { name: 'Enregistrer' }))
    fireEvent.click(await screen.findByRole('button', { name: 'Réduire la durée' }))
    await waitFor(() => expect(screen.getByRole('alert')).toHaveTextContent('entre 12 et 240'))
  })
})

describe('RetentionJournal — erreurs et confirmation (UX-6)', () => {
  it('une erreur autre que hors bornes n’affiche pas « hors bornes »', async () => {
    fetchMock.mockImplementation(async (_u: string, init?: RequestInit) => (init?.method === 'PUT' ? { ok: false, status: 500, json: async () => ({ error: 'boom' }) } : { ok: true, json: async () => etat }))
    render(<RetentionJournal />)
    fireEvent.change(await screen.findByLabelText(/Durée de conservation en mois/), { target: { value: '120' } })
    fireEvent.click(screen.getByRole('button', { name: 'Enregistrer' }))
    const alerte = await screen.findByRole('alert')
    expect(alerte).toHaveTextContent('Enregistrement impossible')
    expect(alerte).not.toHaveTextContent('entre 12 et 240')
  })
  it('échec de chargement : état d’erreur avec Réessayer, pas de section vide', async () => {
    fetchMock.mockImplementation(async () => ({ ok: false, status: 500, json: async () => ({}) }))
    render(<RetentionJournal />)
    expect(await screen.findByRole('alert')).toHaveTextContent('Chargement impossible')
    fetchMock.mockImplementation(async () => ({ ok: true, json: async () => etat }))
    fireEvent.click(screen.getByRole('button', { name: 'Réessayer' }))
    expect(await screen.findByText('Conservation actuelle : 60 mois.')).toBeInTheDocument()
  })
  it('pas d’aria-label contredisant le libellé visible', async () => {
    render(<RetentionJournal />)
    const champ = await screen.findByLabelText(/Durée de conservation en mois/)
    expect(champ).not.toHaveAttribute('aria-label')
  })
  it('une baisse de durée demande confirmation ; annuler n’envoie rien ; une hausse ne demande rien', async () => {
    render(<RetentionJournal />)
    const champ = await screen.findByLabelText(/Durée de conservation en mois/)
    const puts = () => fetchMock.mock.calls.filter(c => c[1]?.method === 'PUT')
    fireEvent.change(champ, { target: { value: '24' } })
    fireEvent.click(screen.getByRole('button', { name: 'Enregistrer' }))
    expect(await screen.findByRole('dialog')).toHaveTextContent('60')
    fireEvent.click(screen.getByRole('button', { name: 'Annuler' }))
    expect(puts()).toHaveLength(0)
    fireEvent.click(screen.getByRole('button', { name: 'Enregistrer' }))
    fireEvent.click(await screen.findByRole('button', { name: 'Réduire la durée' }))
    await waitFor(() => expect(puts()).toHaveLength(1))
    fireEvent.change(champ, { target: { value: '120' } })
    fireEvent.click(screen.getByRole('button', { name: 'Enregistrer' }))
    await waitFor(() => expect(puts()).toHaveLength(2))
    expect(screen.queryByRole('dialog')).toBeNull()
  })
})
