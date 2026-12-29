// Limites connues 1.0.6 (accessibilité) : Échap ferme le formulaire en ligne « Créer un compte » de /admin/users
// (panneau non modal, hook useModalA11y) et rend le focus au bouton déclencheur.
import { fireEvent, render, screen } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { fr } from '@/lib/i18n/fr'

vi.mock('@/lib/i18n/context', async () => {
  const { fr } = await import('@/lib/i18n/fr')
  return { useTranslation: () => ({ t: fr, locale: 'fr' }) }
})
vi.mock('next-auth/react', () => ({ useSession: () => ({ data: { user: { id: 'u1', role: 'ADMIN', orgRole: 'ADMIN' } }, status: 'authenticated' }) }))
vi.mock('next/navigation', () => ({ useRouter: () => ({ replace: vi.fn(), push: vi.fn() }), usePathname: () => '/admin/users' }))
vi.mock('@/components/Navbar', () => ({ default: () => null }))
vi.mock('@/components/EspaceParametres', () => ({ default: ({ children }: { children: React.ReactNode }) => children }))

import AdminUsersPage from '@/app/admin/users/page'

beforeEach(() => {
  vi.stubGlobal('fetch', vi.fn(async () => ({ ok: true, status: 200, json: async () => ({ users: [] }) } as Response)))
})

describe('/admin/users — formulaire « Créer un compte »', () => {
  it('focus dans le premier champ ; Échap ferme et rend le focus au bouton', async () => {
    render(<AdminUsersPage />)
    const bouton = await screen.findByRole('button', { name: fr.admin.createBtn })
    bouton.focus()
    fireEvent.click(bouton)
    const champ = screen.getByLabelText(fr.admin.createName)
    expect(document.activeElement).toBe(champ)
    fireEvent.keyDown(champ, { key: 'Escape' })
    expect(screen.queryByLabelText(fr.admin.createName)).toBeNull()
    expect(document.activeElement).toBe(screen.getByRole('button', { name: fr.admin.createBtn }))
  })
})
