import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { fr } from '@/lib/i18n/fr'

// Recette du 2026-12-28 : changer le mot de passe révoque la session en cours ; sans reconnexion, le compte
// créé par l'administrateur restait bloqué sur cette page.
const signIn = vi.fn()
const signOut = vi.fn()
const replace = vi.fn()
vi.mock('next-auth/react', () => ({
  useSession: () => ({ data: { user: { email: 'nouveau@exemple.fr' } }, status: 'authenticated', update: vi.fn() }),
  signIn: (...a: unknown[]) => signIn(...a), signOut: (...a: unknown[]) => signOut(...a),
}))
vi.mock('next/navigation', () => ({ useRouter: () => ({ replace, push: vi.fn() }) }))
vi.mock('@/lib/i18n/context', () => ({ useTranslation: () => ({ t: fr, locale: 'fr', setLocale: vi.fn() }) }))
vi.mock('@/lib/theme', () => ({ useTheme: () => ({ theme: 'light', setTheme: vi.fn() }) }))
vi.mock('@/components/Navbar', () => ({ default: () => null }))
import Page from '@/app/auth/change-password/page'
import Profil from '@/app/profile/page'

function valider(container: HTMLElement) {
  const [ancien, nouveau, confirmation] = Array.from(container.querySelectorAll('input'))
  fireEvent.change(ancien, { target: { value: 'Temporaire-1!' } })
  fireEvent.change(nouveau, { target: { value: 'Definitif-2026!' } })
  fireEvent.change(confirmation, { target: { value: 'Definitif-2026!' } })
  fireEvent.click(screen.getByRole('button', { name: fr.changePassword.submit }))
}

describe('changement de mot de passe obligatoire', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    vi.stubGlobal('fetch', vi.fn(async (_u: string, o?: RequestInit) => new Response(JSON.stringify(o?.method === 'POST' ? { ok: true } : {}))))
  })
  afterEach(() => vi.unstubAllGlobals())

  it('ouvre une nouvelle session avec le nouveau mot de passe, puis le tableau de bord', async () => {
    signIn.mockResolvedValue({ ok: true, error: null })
    valider(render(<Page />).container)
    await waitFor(() => expect(replace).toHaveBeenCalledWith('/dashboard'))
    expect(signIn).toHaveBeenCalledWith('credentials', { email: 'nouveau@exemple.fr', password: 'Definitif-2026!', redirect: false })
    expect(signOut).not.toHaveBeenCalled()
  })
  it('second facteur demandé : retour à la page de connexion, jamais de boucle', async () => {
    signIn.mockResolvedValue({ ok: false, error: 'MFA_REQUIRED' })
    valider(render(<Page />).container)
    await waitFor(() => expect(signOut).toHaveBeenCalledWith({ callbackUrl: '/auth/signin' }))
    expect(replace).not.toHaveBeenCalled()
  })
})

describe('changement de mot de passe depuis le profil', () => {
  it('la session reste ouverte après le changement', async () => {
    vi.clearAllMocks()
    signIn.mockResolvedValue({ ok: true, error: null })
    vi.stubGlobal('fetch', vi.fn(async (u: string, o?: RequestInit) => new Response(JSON.stringify(
      o?.method === 'POST' ? { ok: true } : String(u).includes('/api/user/profile') ? { user: { email: 'nouveau@exemple.fr', name: 'N' } } : {}))))
    const { container } = render(<Profil />)
    await waitFor(() => expect(container.querySelector<HTMLInputElement>('#profile-email')?.value).toBe('nouveau@exemple.fr'))
    const champs = Array.from(container.querySelectorAll<HTMLInputElement>('input[type=password]'))
    champs.forEach((c, i) => fireEvent.change(c, { target: { value: i === 0 ? 'Temporaire-1!' : 'Definitif-2026!' } }))
    fireEvent.submit(champs[0].closest('form')!)
    await waitFor(() => expect(signIn).toHaveBeenCalledWith('credentials', { email: 'nouveau@exemple.fr', password: 'Definitif-2026!', redirect: false }))
    vi.unstubAllGlobals()
  })
})
