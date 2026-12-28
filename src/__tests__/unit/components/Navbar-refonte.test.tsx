// Refonte 2026-12, vues 71 (domaines), 72 (compte) et 83 (navigation mobile) : disposition seulement, mêmes droits.
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { act, fireEvent, render, screen, within } from '@testing-library/react'
import type { ImgHTMLAttributes, ReactNode } from 'react'
import { fr } from '@/lib/i18n/fr'

const h = vi.hoisted(() => ({ user: { id: 'u1', name: 'Camille Martin', email: 'camille@exemple.test', role: 'ADMIN' }, pathname: '/dashboard' }))
vi.mock('next-auth/react', () => ({ useSession: () => ({ data: { user: h.user } }), signOut: vi.fn() }))
vi.mock('next/navigation', () => ({ usePathname: () => h.pathname, useRouter: () => ({ push: vi.fn() }) }))
vi.mock('next/link', () => ({ default: ({ href, children, ...p }: { href: string; children: ReactNode }) => <a href={href} {...p}>{children}</a> }))
vi.mock('next/image', () => ({ default: ({ priority: _p, ...p }: ImgHTMLAttributes<HTMLImageElement> & { priority?: boolean }) => <img {...p} /> }))
vi.mock('@/lib/i18n/context', async () => {
  const { fr } = await import('@/lib/i18n/fr')
  return { useTranslation: () => ({ t: fr, locale: 'fr' }) }
})
vi.mock('@/components/OrgSwitcher', () => ({ default: () => null }))
vi.mock('@/components/ATraiterLien', () => ({ default: () => null }))

import Navbar from '@/components/Navbar'
import { __resetNavModulesCacheForTest } from '@/lib/nav-modules-cache'

const MODULES = { registreRisquesActive: true, incidentsActive: true, kriActive: true, reglementaireActive: true, projets360Active: true, registreIaActive: true, homologationsActive: true, appetenceActive: true, strategieActive: true, profilsOperationnelsActive: true }
async function monter(role: string, compte = role) {
  h.user = { ...h.user, role: compte }
  vi.stubGlobal('fetch', vi.fn(async (u: string) => ({ ok: true, json: async () => (u === '/api/modules' ? { ...MODULES, role } : u === '/api/validations' ? { enAttente: 3 } : { pending: 2 }) })))
  await act(async () => { render(<Navbar />) })
}
beforeEach(() => { localStorage.clear(); __resetNavModulesCacheForTest(); h.pathname = '/dashboard' })

const DOMAINES = [fr.nav.grpPilotage, fr.nav.grpAnalyses, fr.nav.grpRegistre, fr.nav.grpConformite, fr.nav.grpReglementaire]
const mobile = () => document.getElementById('mobile-main-navigation')!
const domaine = (nom: string) => screen.getAllByRole('button', { name: new RegExp(`^${nom}`) }).find(b => !mobile().contains(b))!

describe('71 — domaines', () => {
  it('cinq domaines, domaine actif souligné et annoncé', async () => {
    await monter('ADMIN')
    for (const d of DOMAINES) expect(domaine(d)).toHaveAttribute('aria-haspopup', 'menu')
    expect(domaine(DOMAINES[0])).toHaveAttribute('aria-current', 'true')
    expect(domaine(DOMAINES[0]).className).toMatch(/(^|\s)border-ebios-700/)
    expect(domaine(DOMAINES[1])).not.toHaveAttribute('aria-current')
  })
  it('sous-entrées au clavier, largeur selon les libellés, page courante, Échap rend le focus', async () => {
    h.pathname = '/tiers'
    await monter('ADMIN')
    const b = domaine(fr.nav.grpAnalyses)
    b.focus(); fireEvent.keyDown(b, { key: 'ArrowDown' })
    const menu = screen.getByRole('menu', { name: new RegExp(fr.nav.grpAnalyses) })
    expect(within(menu).getAllByRole('menuitem').map(i => i.textContent)).toEqual([fr.nav.analyses, fr.nav.projets, fr.nav.risks, fr.nav.tiers])
    expect(menu.className).toMatch(/\bw-max\b/); expect(menu.className).not.toMatch(/\bw-56\b/)
    expect(within(menu).getByRole('menuitem', { name: fr.nav.tiers })).toHaveAttribute('aria-current', 'page')
    expect(within(menu).getAllByRole('menuitem')[0]).toHaveFocus()
    fireEvent.keyDown(document.activeElement!, { key: 'Escape' })
    expect(screen.queryByRole('menu')).toBeNull(); expect(b).toHaveFocus()
  })
  it('dérogations en attente : pastille sur le domaine et sur l’entrée', async () => {
    await monter('RSSI')
    fireEvent.click(domaine(fr.nav.grpConformite))
    expect(within(screen.getByRole('menu')).getByLabelText('2 en attente')).toBeInTheDocument()
  })
})

describe('72 — compte', () => {
  const ouvrir = () => { fireEvent.click(screen.getByRole('button', { name: /Menu utilisateur/ })); return screen.getByRole('menu', { name: fr.a11y.userMenu }) }
  const entrees = (m: HTMLElement) => within(m).getAllByRole('menuitem').map(i => i.getAttribute('href') ?? i.textContent)
  it('identité, rôle neutre, préférences / tâches, déconnexion', async () => {
    await monter('ADMIN')
    const m = ouvrir()
    expect(within(m).getByText('Camille Martin')).toBeInTheDocument()
    expect(within(m).getByText('camille@exemple.test')).toBeInTheDocument()
    expect(within(m).getByText(fr.nav.menuRole.replace('{role}', fr.roles.ADMIN)).className).not.toMatch(/red|orange|purple|rounded-full/)
    const groupe = (n: string) => entrees(within(m).getByRole('group', { name: n }))
    expect(groupe(fr.nav.menuPreferences)).toEqual(['/profile', '/configuration'])
    expect(groupe(fr.nav.menuTaches)).toEqual(['/validations', '/mcp-propositions'])
    // Un seul espace de réglage : activité des assistants et administration sont dans « Paramètres » (lib/parametres-nav).
    expect(within(m).getByRole('menuitem', { name: fr.parametres.titre })).toHaveAttribute('href', '/configuration')
    expect(entrees(m)).toHaveLength(5)
    expect(entrees(m).at(-1)).toBe(fr.nav.logout)
    expect(within(m).getByRole('menuitem', { name: `${fr.doubleValidation.menu} (3)` })).toBeInTheDocument()
  })
  it('droits inchangés : Lecteur, Analyste, super-administrateur', async () => {
    await monter('LECTEUR')
    const m = ouvrir()
    expect(entrees(m)).toEqual(['/profile', fr.nav.logout])
    expect(within(m).queryByRole('group', { name: fr.nav.menuTaches })).toBeNull()
  })
  it('Analyste : ni activité MCP ni espace d’instance', async () => {
    await monter('ANALYSTE')
    expect(entrees(ouvrir())).toEqual(['/profile', '/configuration', '/validations', '/mcp-propositions', fr.nav.logout])
  })
  it('super-administrateur : une seule entrée « Paramètres », même sans rôle d’administrateur dans l’organisation', async () => {
    await monter('LECTEUR', 'SUPER_ADMIN')
    expect(entrees(ouvrir())).toContain('/configuration')
  })
})

describe('83 — navigation mobile', () => {
  it('une colonne sans ellipse, toutes les entrées, recherche en tête', async () => {
    await monter('ADMIN')
    const b = screen.getByRole('button', { name: fr.nav.mobileMenu })
    expect(within(mobile()).queryByRole('combobox')).toBeNull()
    fireEvent.click(b)
    expect(mobile().innerHTML).not.toMatch(/grid-cols-2|truncate/)
    for (const d of DOMAINES) expect(within(mobile()).getByRole('group', { name: d })).toBeInTheDocument()
    const recherche = within(mobile()).getByRole('combobox', { name: fr.a11y.globalSearch })
    expect(recherche.compareDocumentPosition(within(mobile()).getAllByRole('link')[0]) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    expect(within(mobile()).getByRole('link', { name: fr.nav.registre }).className).toMatch(/min-h-11/)
    const ids = [...document.querySelectorAll('[id]')].map(e => e.id)
    expect(new Set(ids).size).toBe(ids.length)
  })
  it('Échap ferme le menu et rend le focus au bouton', async () => {
    await monter('ADMIN')
    const b = screen.getByRole('button', { name: fr.nav.mobileMenu })
    fireEvent.click(b); fireEvent.keyDown(document, { key: 'Escape' })
    expect(b).toHaveAttribute('aria-expanded', 'false'); expect(b).toHaveFocus()
  })
})
