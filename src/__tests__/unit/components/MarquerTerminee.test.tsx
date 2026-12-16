// @vitest-environment jsdom
// A3 (rejeu v2-2, 2026-12-16) : une analyse approuvée n'avait aucun bouton pour passer à TERMINE. La carte de statut
// (AccessPanel) affiche « Marquer comme terminée » UNIQUEMENT si la page l'autorise (`peutMarquerTerminee`, même règle
// que PATCH /api/analyses/:id) ; confirmation, puis PATCH {statut:'TERMINE'} ; un refus du serveur est affiché traduit.
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent, waitFor, within } from '@testing-library/react'
import { fr } from '@/lib/i18n/fr'

const refresh = vi.fn()
vi.mock('@/lib/i18n/context', async () => {
  const { fr } = await import('@/lib/i18n/fr')
  return { useTranslation: () => ({ t: fr, locale: 'fr' }) }
})
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh }), useSearchParams: () => new URLSearchParams(), usePathname: () => '/analyses/a1' }))
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } })
const fetchMock = vi.fn(async (_u: string, _i?: RequestInit) => json({ analyse: { statut: 'TERMINE' } }))
vi.stubGlobal('fetch', fetchMock)
import AccessPanel from '@/components/AccessPanel'

beforeEach(() => { fetchMock.mockClear(); refresh.mockClear() })
const base = { analyseId: 'a1', ownerId: 'auteur', currentUserId: 'rm', currentUserRole: 'RISK_MANAGER' as const, canManage: false, canSubmit: false, canApprove: true, canEdit: true, approuveLe: '2026-12-15T10:00:00.000Z' }
const patchs = () => (fetchMock.mock.calls as unknown as [string, RequestInit | undefined][])
  .filter(([u, i]) => u === '/api/analyses/a1' && i?.method === 'PATCH').map(([, i]) => JSON.parse(String(i?.body)))
const bouton = () => screen.queryByRole('button', { name: fr.access.terminateBtn })
const confirmer = () => {
  fireEvent.click(bouton()!)
  const dialog = screen.getByRole('dialog')
  expect(dialog.textContent).toContain(fr.access.terminateConfirm)
  fireEvent.click(within(dialog).getByRole('button', { name: fr.access.terminateConfirmBtn }))
}

describe('AccessPanel — « Marquer comme terminée » (A3)', () => {
  it('approbateur autorisé, analyse APPROUVE : bouton, confirmation, PATCH {statut:TERMINE}', async () => {
    const onStatutChange = vi.fn()
    render(<AccessPanel {...base} statut="APPROUVE" canTerminate onStatutChange={onStatutChange} />)
    confirmer()
    await waitFor(() => expect(onStatutChange).toHaveBeenCalledWith('TERMINE'))
    expect(patchs()).toEqual([{ statut: 'TERMINE' }])
    expect(refresh).toHaveBeenCalled()
    expect(bouton()).toBeNull()
  })
  it('annuler la confirmation : aucun appel', () => {
    render(<AccessPanel {...base} statut="APPROUVE" canTerminate />)
    fireEvent.click(bouton()!)
    fireEvent.click(screen.getByRole('button', { name: fr.deleteDialog.cancelBtn }))
    expect(patchs()).toEqual([])
  })
  it('sans autorisation (auteur, RM sans partage…) : jamais de bouton', () => {
    render(<AccessPanel {...base} statut="APPROUVE" canTerminate={false} />)
    expect(bouton()).toBeNull()
  })
  it('autorisation transmise mais statut autre qu’APPROUVE : pas de bouton', () => {
    render(<AccessPanel {...base} statut="TERMINE" canTerminate />)
    expect(bouton()).toBeNull()
  })
  it('refus 403 du serveur : message traduit, pas de changement de statut', async () => {
    fetchMock.mockResolvedValueOnce(json({ error: 'statut_approuvee_reserve' }, 403))
    const onStatutChange = vi.fn()
    render(<AccessPanel {...base} statut="APPROUVE" canTerminate onStatutChange={onStatutChange} />)
    confirmer()
    expect((await screen.findByRole('alert')).textContent).toBe(fr.access.terminateForbidden)
    expect(onStatutChange).not.toHaveBeenCalled()
  })
  it('analyse gelée entre-temps (403 ANALYSE_GELEE) : message de gel traduit', async () => {
    fetchMock.mockResolvedValueOnce(json({ error: 'ANALYSE_GELEE' }, 403))
    render(<AccessPanel {...base} statut="APPROUVE" canTerminate />)
    confirmer()
    expect((await screen.findByRole('alert')).textContent).toBe(fr.apiErrors.ANALYSE_GELEE)
  })
  it('statut changé entre-temps (400 / 409) : message de conflit traduit', async () => {
    for (const [status, error] of [[400, 'statut_transition_interdite'], [409, 'conflit_concurrent']] as const) {
      fetchMock.mockResolvedValueOnce(json({ error }, status))
      const { unmount } = render(<AccessPanel {...base} statut="APPROUVE" canTerminate />)
      confirmer()
      expect((await screen.findByRole('alert')).textContent).toBe(fr.access.terminateConflict)
      unmount()
    }
  })
})
