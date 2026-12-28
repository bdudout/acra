/** Rejeu 13 KO-R13-3 : hors instance démo, /admin/demo n'appelle pas /api/admin/demo-config (403 en console). */
import { describe, expect, it, vi } from 'vitest'
import { render, waitFor } from '@testing-library/react'
import AdminDemoPage from '@/app/admin/demo/page'

vi.mock('next-auth/react', () => ({ useSession: () => ({ data: { user: { role: 'SUPER_ADMIN' } }, status: 'authenticated' }) }))
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn(), replace: vi.fn() }) }))
vi.mock('@/components/Navbar', () => ({ default: () => null }))
vi.mock('@/components/EspaceParametres', () => ({ default: ({ children }: { children: React.ReactNode }) => children }))
vi.mock('@/lib/i18n/context', async () => {
  const { fr } = await import('@/lib/i18n/fr')
  return { useTranslation: () => ({ t: fr, locale: 'fr' }) }
})

describe('/admin/demo hors instance démo', () => {
  it("n'appelle pas /api/admin/demo-config quand /api/demo/status répond demo:false", async () => {
    const fetchMock = vi.fn(async (url: string) => ({
      ok: true,
      json: async () => (url === '/api/demo/status' ? { demo: false } : {}),
    }))
    vi.stubGlobal('fetch', fetchMock)
    render(<AdminDemoPage />)
    await waitFor(() => expect(fetchMock).toHaveBeenCalledWith('/api/demo/status'))
    await waitFor(() => expect(fetchMock).toHaveBeenCalledWith('/api/admin/public-signup'))
    expect(fetchMock.mock.calls.map(c => c[0])).not.toContain('/api/admin/demo-config')
  })
})
