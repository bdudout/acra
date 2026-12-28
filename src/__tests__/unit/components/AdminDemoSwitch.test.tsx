// Limites connues 1.0.6 (accessibilité) : l'interrupteur « inscription publique » de /admin/demo était un bouton
// aria-pressed ; il devient un vrai role="switch" (composant Switch), état annoncé par aria-checked.
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { fr } from '@/lib/i18n/fr'

vi.mock('@/lib/i18n/context', async () => {
  const { fr } = await import('@/lib/i18n/fr')
  return { useTranslation: () => ({ t: fr, locale: 'fr' }) }
})
vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: vi.fn(), push: vi.fn() }), usePathname: () => '/admin/demo' }))
vi.mock('next-auth/react', () => ({ useSession: () => ({ data: { user: { role: 'SUPER_ADMIN' } }, status: 'authenticated' }) }))
vi.mock('@/components/Navbar', () => ({ default: () => null }))
vi.mock('@/components/EspaceParametres', () => ({ default: ({ children }: { children: React.ReactNode }) => children }))

import AdminDemoPage from '@/app/admin/demo/page'

const json = (b: unknown) => new Response(JSON.stringify(b), { status: 200, headers: { 'Content-Type': 'application/json' } })
let fetchMock: ReturnType<typeof vi.fn>
beforeEach(() => {
  fetchMock = vi.fn(async (url: string, init?: RequestInit) => {
    if (url === '/api/admin/public-signup') return json({ publicSignupActive: init?.method === 'PUT' ? JSON.parse(String(init.body)).publicSignupActive : false })
    return json({})
  })
  vi.stubGlobal('fetch', fetchMock)
})
afterEach(() => vi.unstubAllGlobals())

describe('/admin/demo — interrupteur d’inscription publique', () => {
  it('role="switch" nommé, aria-checked suivi, activable au clavier ; plus d’aria-pressed', async () => {
    const user = userEvent.setup()
    const { container } = render(<AdminDemoPage />)
    const sw = await screen.findByRole('switch', { name: fr.demo.publicSignupTitle })
    await waitFor(() => expect(sw).toHaveAttribute('aria-checked', 'false'))
    expect(container.querySelector('[aria-pressed]')).toBeNull()
    sw.focus()
    await user.keyboard(' ')
    await waitFor(() => expect(sw).toHaveAttribute('aria-checked', 'true'))
    expect(fetchMock).toHaveBeenCalledWith('/api/admin/public-signup', expect.objectContaining({ method: 'PUT' }))
  })
})
