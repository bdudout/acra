// Recette 2026-12-16 E-K2 : le menu (modules actifs) d'un compte ne s'affiche pas pour le compte suivant sur le même
// navigateur : cache `acra:navModules` lié à l'utilisateur et vidé à la déconnexion.
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { act, fireEvent, render, screen } from '@testing-library/react'
import type { ImgHTMLAttributes, ReactNode } from 'react'

const h = vi.hoisted(() => ({ signOut: vi.fn(), user: { id: 'u2', name: 'Bob', role: 'ANALYSTE' } }))
vi.mock('next-auth/react', () => ({ useSession: () => ({ data: { user: h.user } }), signOut: h.signOut }))
vi.mock('next/navigation', () => ({ usePathname: () => '/dashboard' }))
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

import Navbar from '@/components/Navbar'
import { fr } from '@/lib/i18n/fr'
import { NAV_MODULES_STORAGE_KEY, __resetNavModulesCacheForTest } from '@/lib/nav-modules-cache'

const TOUT_ACTIF = { registre: true, incidents: true, controles: true, audit: true, kri: true, reglementaire: true, profilsOperationnels: true, projets: true }

beforeEach(() => {
  __resetNavModulesCacheForTest()
  localStorage.clear()
  h.signOut.mockReset()
})

describe('Navbar — cache du menu par compte (E-K2)', () => {
  it('le cache d’un autre compte n’est pas affiché pendant le chargement de /api/modules', async () => {
    localStorage.setItem(NAV_MODULES_STORAGE_KEY, JSON.stringify({ proprietaire: 'u1', modules: TOUT_ACTIF }))
    vi.stubGlobal('fetch', vi.fn(() => new Promise(() => {}))) // /api/modules ne répond pas
    await act(async () => { render(<Navbar />) })
    expect(screen.queryByRole('link', { name: new RegExp(fr.nav.kri) })).toBeNull()
  })
  it('la déconnexion vide le cache du menu avant de quitter la session', async () => {
    vi.stubGlobal('fetch', vi.fn(async (url: string) => ({ ok: true, json: async () => (url === '/api/modules' ? { registreRisquesActive: true, kriActive: true } : { pending: 0 }) })))
    await act(async () => { render(<Navbar />) })
    expect(JSON.parse(localStorage.getItem(NAV_MODULES_STORAGE_KEY) ?? 'null')).toMatchObject({ proprietaire: 'u2' })
    fireEvent.click(screen.getByRole('button', { name: /Menu utilisateur/ }))
    fireEvent.click(screen.getByRole('menuitem', { name: fr.nav.logout }))
    expect(localStorage.getItem(NAV_MODULES_STORAGE_KEY)).toBeNull()
    expect(h.signOut).toHaveBeenCalled()
  })
})
