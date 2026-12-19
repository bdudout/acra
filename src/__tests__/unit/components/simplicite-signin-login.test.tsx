// Lot « simplicité nouveaux utilisateurs » (audit UX 2026-12-15) :
// C3 : /auth/signin — « Email » et « Mot de passe » associés à leurs champs, autocomplete username / current-password ;
// A7 : /login ne répond plus 404 (y compris en retour de connexion, callbackUrl=/login).
import { render, screen, waitFor } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { fr } from '@/lib/i18n/fr'

vi.mock('@/lib/i18n/context', async () => {
  const { fr } = await import('@/lib/i18n/fr')
  return { useTranslation: () => ({ t: fr, locale: 'fr', setLocale: vi.fn() }) }
})
vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }), useSearchParams: () => new URLSearchParams(), usePathname: () => '/auth/signin',
  redirect: vi.fn((url: string) => { throw new Error(`REDIRECT:${url}`) }),
}))
vi.mock('next-auth/react', () => ({ useSession: () => ({ data: null, status: 'unauthenticated' }), signIn: vi.fn(), signOut: vi.fn() }))
vi.mock('@/lib/branding-context', () => ({ useBranding: () => ({ nom: 'ACRA', baseline: '' }) }))
const session = vi.hoisted(() => ({ valeur: null as unknown }))
vi.mock('next-auth', () => ({ getServerSession: vi.fn(async () => session.valeur) }))
vi.mock('@/lib/auth', () => ({ authOptions: {} }))
vi.stubGlobal('fetch', vi.fn(async () => new Response('{}', { status: 200, headers: { 'content-type': 'application/json' } })))

describe('/auth/signin (C3)', () => {
  it('Email et Mot de passe : libellés associés et autocomplete username / current-password', async () => {
    const { default: Page } = await import('@/app/auth/signin/page')
    render(<Page />)
    const email = await waitFor(() => screen.getByLabelText(fr.auth.email))
    expect(email).toHaveAttribute('autocomplete', 'username')
    expect(screen.getByLabelText(fr.auth.password)).toHaveAttribute('autocomplete', 'current-password')
  })
})

describe('/login (A7)', () => {
  it('sans session : redirige vers /auth/signin', async () => {
    session.valeur = null
    const { default: Login } = await import('@/app/login/page')
    await expect(Login()).rejects.toThrow('REDIRECT:/auth/signin')
  })
  it('déjà connecté (retour callbackUrl=/login) : redirige vers le tableau de bord', async () => {
    session.valeur = { user: { id: 'u1' } }
    const { default: Login } = await import('@/app/login/page')
    await expect(Login()).rejects.toThrow('REDIRECT:/dashboard')
  })
})
