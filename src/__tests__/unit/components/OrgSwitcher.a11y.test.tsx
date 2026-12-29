// @vitest-environment jsdom
// Recette 2026-12-16 (v2-couloir-1, amélioration) : la liste du sélecteur d'organisation n'avait pas de nom accessible.
import { describe, it, expect, vi } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import { fr } from '@/lib/i18n/fr'

vi.mock('@/lib/i18n/context', async () => {
  const { fr } = await import('@/lib/i18n/fr')
  return { useTranslation: () => ({ t: fr, locale: 'fr' }) }
})
vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({ options: [{ id: 'a', nom: 'Alpha', path: '/a' }, { id: 'b', nom: 'Beta', path: '/b' }], activeOrgId: 'a' }), { status: 200, headers: { 'content-type': 'application/json' } })))
import OrgSwitcher from '@/components/OrgSwitcher'

describe('OrgSwitcher — nom accessible', () => {
  it('la liste des organisations porte un nom traduit', async () => {
    render(<OrgSwitcher />)
    fireEvent.click(await screen.findByRole('button', { name: /Alpha/ }))
    expect(screen.getByRole('listbox', { name: fr.nav.organization })).toBeTruthy()
  })
  it('une seule organisation : pas de sélecteur, même pour le super-administrateur', async () => {
    const lu = vi.fn(async () => ({ options: [{ id: 'a', nom: 'Alpha', path: '/a' }], activeOrgId: 'a', canSelectAll: true }))
    vi.mocked(fetch).mockResolvedValueOnce({ ok: true, json: lu } as unknown as Response)
    const { container } = render(<OrgSwitcher />)
    await vi.waitFor(() => expect(lu).toHaveBeenCalled())
    await new Promise(r => setTimeout(r, 0))
    expect(container.innerHTML).toBe('')
  })
})
