// Redirection ouverte (CWE-601) : après connexion, la page ne suit qu'une destination interne.
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { fr } from '@/lib/i18n/fr'

const h = vi.hoisted(() => ({ push: vi.fn(), params: new URLSearchParams() }))
vi.mock('@/lib/i18n/context', async () => {
  const { fr } = await import('@/lib/i18n/fr')
  return { useTranslation: () => ({ t: fr, locale: 'fr', setLocale: vi.fn() }) }
})
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: h.push, refresh: vi.fn() }), useSearchParams: () => h.params, usePathname: () => '/auth/signin' }))
vi.mock('next-auth/react', () => ({ signIn: vi.fn(async () => ({ error: null })) }))
vi.stubGlobal('fetch', vi.fn(async () => new Response('{}', { status: 200 })))

import Page from '@/app/auth/signin/page'

beforeEach(() => h.push.mockClear())

describe('/auth/signin : destination après connexion', () => {
  it.each([['https://evil.example/', '/dashboard'], ['//evil.example', '/dashboard'], ['/invitations/abc', '/invitations/abc']])('%s → %s', async (cible, attendu) => {
    h.params = new URLSearchParams({ callbackUrl: cible })
    render(<Page />)
    fireEvent.change(await screen.findByLabelText(fr.auth.email), { target: { value: 'a@ex.fr' } })
    fireEvent.change(screen.getByLabelText(fr.auth.password), { target: { value: 'x' } })
    fireEvent.click(screen.getByRole('button', { name: fr.auth.signIn.submit }))
    await waitFor(() => expect(h.push).toHaveBeenCalledWith(attendu))
  })
})
