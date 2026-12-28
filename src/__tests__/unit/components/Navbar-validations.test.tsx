// Navbar : le compteur de validations en attente est relu à chaque changement de page (UX-5)
// et les libellés d'accessibilité passent par l'i18n (UX-17).
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { act, render, screen } from '@testing-library/react'
import type { ImgHTMLAttributes, ReactNode } from 'react'

const nav = vi.hoisted(() => ({ pathname: '/validations' }))
const stableUser = vi.hoisted(() => ({ id: 'u1', name: 'Valideur', role: 'RISK_MANAGER' }))
vi.mock('next-auth/react', () => ({ useSession: () => ({ data: { user: stableUser } }), signOut: vi.fn() }))
vi.mock('next/navigation', () => ({ usePathname: () => nav.pathname }))
vi.mock('next/link', () => ({ default: ({ href, children, ...props }: { href: string; children: ReactNode }) => <a href={href} {...props}>{children}</a> }))
vi.mock('next/image', () => ({ default: ({ priority: _priority, ...props }: ImgHTMLAttributes<HTMLImageElement> & { priority?: boolean }) => <img {...props} /> }))
vi.mock('@/lib/i18n/context', async () => {
  const { fr } = await import('@/lib/i18n/fr')
  return { useTranslation: () => ({ t: fr, locale: 'fr' }) }
})
vi.mock('@/components/BrandingProvider', () => ({ useBranding: () => ({ nom: 'ACRA', baseline: 'Cyber risk' }) }))
vi.mock('@/components/GlobalSearch', () => ({ default: () => <span>Recherche</span> }))
vi.mock('@/components/OrgSwitcher', () => ({ default: () => <span>Organisation</span> }))
vi.mock('@/components/ATraiterLien', () => ({ default: () => <span>À traiter</span> }))
vi.mock('@/lib/nav-modules-cache', () => ({ NAV_MODULES_CHANGES: 'acra:nav-modules-changes',
  peekNavModules: () => ({ registre: true, incidents: true, controles: true, audit: true, kri: true, reglementaire: true, profilsOperationnels: true }),
  loadNavModules: vi.fn(), setCachedNavModules: vi.fn(), clearNavModulesCache: vi.fn(),
}))

import Navbar from '@/components/Navbar'

const fetchMock = vi.fn()
let enAttente = 1
beforeEach(() => {
  enAttente = 1; nav.pathname = '/validations'; fetchMock.mockReset()
  fetchMock.mockImplementation(async (url: string) => ({ ok: true, json: async () => (url === '/api/validations' ? { enAttente } : url === '/api/derogations' ? { pending: 2 } : {}) }))
  vi.stubGlobal('fetch', fetchMock)
})
const lectures = () => fetchMock.mock.calls.filter(c => c[0] === '/api/validations').length

describe('Navbar — compteur de validations', () => {
  it('est relu quand la page change', async () => {
    const { rerender } = render(<Navbar />)
    await act(async () => {})
    expect(lectures()).toBe(1)
    enAttente = 0; nav.pathname = '/dashboard'
    await act(async () => { rerender(<Navbar />) })
    expect(lectures()).toBe(2)
  })
  it('est relu après une décision (événement émis par la file de validations)', async () => {
    render(<Navbar />)
    await act(async () => {})
    const avant = lectures()
    await act(async () => { window.dispatchEvent(new Event('acra:validations-changees')) })
    expect(lectures()).toBe(avant + 1)
  })
  it('un changement de statut NIS 2 fait relire les entrées du menu', async () => {
    render(<Navbar />)
    await act(async () => {})
    const modules = () => fetchMock.mock.calls.filter(c => c[0] === '/api/modules').length
    const avant = modules()
    await act(async () => { window.dispatchEvent(new Event('acra:nav-modules-changes')) })
    expect(modules()).toBe(avant + 1)
  })
  it('le libellé « en attente » des pastilles vient de l’i18n', async () => {
    const source = (await import('node:fs')).readFileSync('src/components/Navbar.tsx', 'utf8')
    expect(source).not.toMatch(/`\$\{[a-zA-Z]+\} en attente`/)
  })
})
