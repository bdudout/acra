// @vitest-environment jsdom
// BAL-KO-3 (recette 2026-12-16) : « Retirez la soumission » avait un message mais aucun bouton. Le bouton « Retirer
// la soumission » envoie PATCH {statut:'EN_COURS'} (transition ouverte à l'éditeur par le serveur) ; le message de
// statut cite le Risk Manager ET le RSSI, qui peuvent tous deux approuver.
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent, waitFor } from '@testing-library/react'
import { fr } from '@/lib/i18n/fr'

const refresh = vi.fn()
vi.mock('@/lib/i18n/context', async () => {
  const { fr } = await import('@/lib/i18n/fr')
  return { useTranslation: () => ({ t: fr, locale: 'fr' }) }
})
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh }), useSearchParams: () => new URLSearchParams(), usePathname: () => '/analyses/a1' }))
const fetchMock = vi.fn(async (_u: string, _i?: RequestInit) => new Response('{"analyse":{"statut":"EN_COURS"}}', { status: 200, headers: { 'content-type': 'application/json' } }))
vi.stubGlobal('fetch', fetchMock)
import AccessPanel from '@/components/AccessPanel'
import RetirerSoumission from '@/components/workshops/RetirerSoumission'

beforeEach(() => { fetchMock.mockClear(); refresh.mockClear() })
const base = { analyseId: 'a1', ownerId: 'auteur', currentUserId: 'auteur', currentUserRole: 'ANALYSTE' as const, canManage: false, canApprove: false }
const patchs = () => (fetchMock.mock.calls as unknown as [string, RequestInit | undefined][])
  .filter(([u, i]) => u === '/api/analyses/a1' && i?.method === 'PATCH').map(([, i]) => JSON.parse(String(i?.body)))

describe('AccessPanel — analyse SOUMISE (BAL-KO-3)', () => {
  it('le message cite « Risk Manager ou un RSSI »', () => {
    render(<AccessPanel {...base} canSubmit statut="SOUMIS" />)
    expect(screen.getByText(/Risk Manager ou un RSSI/)).toBeTruthy()
  })
  it('« Retirer la soumission » envoie PATCH {statut:EN_COURS} et repasse l\'analyse « En cours »', async () => {
    const onStatutChange = vi.fn()
    render(<AccessPanel {...base} canSubmit statut="SOUMIS" onStatutChange={onStatutChange} />)
    fireEvent.click(screen.getByRole('button', { name: fr.access.withdrawBtn }))
    await waitFor(() => expect(onStatutChange).toHaveBeenCalledWith('EN_COURS'))
    expect(patchs()).toEqual([{ statut: 'EN_COURS' }])
    expect(screen.queryByRole('button', { name: fr.access.withdrawBtn })).toBeNull()
  })
  it('sans droit de soumission (lecteur) : pas de bouton', () => {
    render(<AccessPanel {...base} canSubmit={false} statut="SOUMIS" />)
    expect(screen.queryByRole('button', { name: fr.access.withdrawBtn })).toBeNull()
  })
})

// FIN-KO-2 (rejeu final 2026-12-16) : le bouton suit la règle du serveur (éditeur + transition SOUMIS → EN_COURS
// permise par `transitionStatutPatch`), pas le seul droit de soumettre : un RSSI ou un RM avec un partage EDITION le voit.
describe('AccessPanel — retrait par un éditeur sans droit de soumission (FIN-KO-2)', () => {
  it('RSSI avec un partage EDITION : bouton présent', () => {
    render(<AccessPanel {...base} currentUserId="rssi" currentUserRole="RSSI" canSubmit={false} canApprove canEdit statut="SOUMIS" />)
    expect(screen.getByRole('button', { name: fr.access.withdrawBtn })).toBeTruthy()
  })
  it('RISK_MANAGER avec un partage EDITION : bouton présent', () => {
    render(<AccessPanel {...base} currentUserId="rm" currentUserRole="RISK_MANAGER" canSubmit={false} canApprove canEdit statut="SOUMIS" />)
    expect(screen.getByRole('button', { name: fr.access.withdrawBtn })).toBeTruthy()
  })
  it('RSSI sans partage (pas éditeur) : pas de bouton', () => {
    render(<AccessPanel {...base} currentUserId="rssi" currentUserRole="RSSI" canSubmit={false} canApprove canEdit={false} statut="SOUMIS" />)
    expect(screen.queryByRole('button', { name: fr.access.withdrawBtn })).toBeNull()
  })
  it('hors statut SOUMIS : pas de bouton', () => {
    render(<AccessPanel {...base} canSubmit canEdit statut="EN_COURS" />)
    expect(screen.queryByRole('button', { name: fr.access.withdrawBtn })).toBeNull()
  })
})

describe('RetirerSoumission (bandeau des ateliers)', () => {
  it('refus du serveur : message d\'erreur, pas de rafraîchissement', async () => {
    fetchMock.mockResolvedValueOnce(new Response('{"error":"forbidden"}', { status: 403, headers: { 'content-type': 'application/json' } }))
    render(<RetirerSoumission analyseId="a1" />)
    fireEvent.click(screen.getByRole('button', { name: fr.access.withdrawBtn }))
    expect(await screen.findByRole('alert')).toBeTruthy()
    expect(refresh).not.toHaveBeenCalled()
  })
  it('succès sans rappel : rafraîchit la page (ateliers rouverts à la saisie)', async () => {
    render(<RetirerSoumission analyseId="a1" />)
    fireEvent.click(screen.getByRole('button', { name: fr.access.withdrawBtn }))
    await waitFor(() => expect(refresh).toHaveBeenCalled())
    expect(patchs()).toEqual([{ statut: 'EN_COURS' }])
  })
})
