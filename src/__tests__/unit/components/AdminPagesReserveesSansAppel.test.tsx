// Limites connues 1.0.6 (accessibilité / console) : un ADMIN d'organisation qui ouvre /admin/security ou
// /admin/organizations par l'URL est renvoyé vers /dashboard (comportement conservé) ; la page n'appelle plus
// les API réservées au SUPER_ADMIN (plus de réponses 403 en console). Le SUPER_ADMIN les charge toujours.
import { render, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const h = vi.hoisted(() => ({ role: 'ADMIN', push: vi.fn(), replace: vi.fn() }))

vi.mock('@/lib/i18n/context', async () => {
  const { fr } = await import('@/lib/i18n/fr')
  return { useTranslation: () => ({ t: fr, locale: 'fr' }) }
})
vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: vi.fn(), push: h.push, replace: h.replace }), usePathname: () => '/admin' }))
vi.mock('next-auth/react', () => ({ useSession: () => ({ data: { user: { id: 'u1', role: h.role } }, status: 'authenticated' }) }))
vi.mock('@/components/Navbar', () => ({ default: () => null }))
vi.mock('@/components/EspaceParametres', () => ({ default: ({ children }: { children: React.ReactNode }) => children }))

import AdminSecurityPage from '@/app/admin/security/page'
import AdminOrganizationsPage from '@/app/admin/organizations/page'

let fetchMock: ReturnType<typeof vi.fn>
beforeEach(() => {
  h.push.mockReset(); h.replace.mockReset()
  fetchMock = vi.fn(async () => new Response(JSON.stringify({}), { status: 200, headers: { 'Content-Type': 'application/json' } }))
  vi.stubGlobal('fetch', fetchMock)
})
afterEach(() => vi.unstubAllGlobals())

const appelsAdmin = () => fetchMock.mock.calls.map(c => String(c[0])).filter(u => u.startsWith('/api/admin/'))

describe('pages réservées au SUPER_ADMIN ouvertes par un ADMIN d’organisation', () => {
  it('/admin/security : renvoi vers /dashboard, aucun appel /api/admin/*', async () => {
    h.role = 'ADMIN'
    render(<AdminSecurityPage />)
    await waitFor(() => expect(h.push).toHaveBeenCalledWith('/dashboard'))
    expect(appelsAdmin()).toEqual([])
  })
  it('/admin/organizations : renvoi vers /dashboard, aucun appel /api/admin/*', async () => {
    h.role = 'ADMIN'
    render(<AdminOrganizationsPage />)
    await waitFor(() => expect(h.replace).toHaveBeenCalledWith('/dashboard'))
    expect(appelsAdmin()).toEqual([])
  })
  it('SUPER_ADMIN : les deux pages chargent leurs données', async () => {
    h.role = 'SUPER_ADMIN'
    render(<AdminSecurityPage />)
    await waitFor(() => expect(appelsAdmin()).toEqual(expect.arrayContaining(['/api/admin/password-policy', '/api/admin/sso-config', '/api/admin/smtp-config'])))
    fetchMock.mockClear()
    render(<AdminOrganizationsPage />)
    await waitFor(() => expect(appelsAdmin()).toEqual(expect.arrayContaining(['/api/admin/organizations', '/api/admin/scales-scope'])))
  })
})
