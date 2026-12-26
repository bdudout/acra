/**
 * Recette 2026-12-16, couloir E : UI transverse.
 * - E-K6 : chaînes restées en français dans les 4 autres langues (bandeau cookies, lien d'évitement,
 *   menu utilisateur, libellés et descriptions des rôles de /admin/users).
 * - E-K8 : noms accessibles (cases, listes, champs à placeholder seul, boutons Oui/Non sans état) et
 *   cible du lien d'évitement.
 * - E-K7 : débordement horizontal à 375 px (contrôles de structure ; la mesure réelle de scrollWidth
 *   exige un navigateur, jsdom ne calcule pas la mise en page).
 */
import { readFileSync } from 'node:fs'
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { fireEvent, render, screen } from '@testing-library/react'
import { fr } from '@/lib/i18n/fr'
import { en } from '@/lib/i18n/en'
import { de } from '@/lib/i18n/de'
import { es } from '@/lib/i18n/es'
import { it as itLang } from '@/lib/i18n/it'

const i18n = vi.hoisted(() => ({ locale: 'en' as string }))
vi.mock('@/lib/i18n/context', async () => {
  const mods = {
    fr: (await import('@/lib/i18n/fr')).fr, en: (await import('@/lib/i18n/en')).en,
  } as Record<string, unknown>
  return { useTranslation: () => ({ t: mods[i18n.locale], locale: i18n.locale, setLocale: () => {} }) }
})
vi.mock('next/link', () => ({ default: ({ href, children, ...p }: { href: string; children: React.ReactNode }) => <a href={href} {...p}>{children}</a> }))

import SkipLink from '@/components/SkipLink'
import CookieBanner from '@/components/CookieBanner'
import QualificationQuestions from '@/components/QualificationQuestions'

const src = (p: string) => readFileSync(p, 'utf8')
const LANGS = { en, de, es, it: itLang }

beforeEach(() => { i18n.locale = 'en'; localStorage.clear(); document.body.innerHTML = '' })

describe('E-K6 — clés i18n présentes et traduites dans les 5 langues', () => {
  it('lien d’évitement, menu utilisateur, bandeau cookies et descriptions de rôles', () => {
    for (const [code, t] of Object.entries(LANGS)) {
      expect(t.a11y.skipLink, code).toBeTruthy()
      expect(t.a11y.skipLink, code).not.toBe(fr.a11y.skipLink)
      expect(t.a11y.userMenu, code).not.toBe(fr.a11y.userMenu)
      expect(t.cookieBanner.ok, code).not.toBe(fr.cookieBanner.ok)
      expect(t.cookieBanner.before, code).not.toBe(fr.cookieBanner.before)
      expect(Object.keys(t.roleDescriptions).sort(), code).toEqual(Object.keys(fr.roleDescriptions).sort())
      expect(t.roleDescriptions.ANALYSTE, code).not.toBe(fr.roleDescriptions.ANALYSTE)
    }
  })

  it('le bandeau cookies s’affiche dans la langue active', () => {
    vi.stubGlobal('ResizeObserver', class { observe() {} disconnect() {} })
    render(<CookieBanner />)
    expect(screen.getByRole('region', { name: en.cookieBanner.region })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: en.cookieBanner.ok })).toBeInTheDocument()
    expect(screen.queryByText(/strictement nécessaires/)).not.toBeInTheDocument()
  })

  it('Navbar : plus de « Menu utilisateur » ni de « Compte » en dur', () => {
    const s = src('src/components/Navbar.tsx')
    expect(s).not.toMatch(/['"`]Menu utilisateur/)
    expect(s).not.toMatch(/\|\| 'Compte'/)
  })

  it('/admin/users : libellés et descriptions de rôles via t.roles / t.roleDescriptions', () => {
    const s = src('src/app/admin/users/page.tsx')
    expect(s).not.toMatch(/\{ROLE_LABELS\[/)
    expect(s).not.toMatch(/ROLE_DESCRIPTIONS\[/)
    expect(s).toMatch(/t\.roleDescriptions\[/)
  })

  it('layout : le lien d’évitement n’est plus écrit en dur', () => {
    expect(src('src/app/layout.tsx')).not.toMatch(/Aller au contenu principal\s*</)
  })
})

describe('E-K8 — lien d’évitement avec cible', () => {
  it('libellé traduit et focus sur #main-content (tabIndex -1)', () => {
    const main = document.createElement('main'); main.id = 'main-content'; document.body.appendChild(main)
    render(<SkipLink />)
    const link = screen.getByRole('link', { name: en.a11y.skipLink })
    expect(link.getAttribute('href')).toBe('#main-content')
    fireEvent.click(link)
    expect(main.getAttribute('tabindex')).toBe('-1')
    expect(document.activeElement).toBe(main)
  })

  it('repli sur <main>, puis sur le premier <h1>, quand la page n’a pas d’id main-content', () => {
    const h1 = document.createElement('h1'); h1.textContent = 'Titre'; document.body.appendChild(h1)
    render(<SkipLink />)
    fireEvent.click(screen.getByRole('link', { name: en.a11y.skipLink }))
    expect(document.activeElement).toBe(h1)
    expect(h1.getAttribute('tabindex')).toBe('-1')
  })

  it('pages signalées : un contenu principal id="main-content"', () => {
    for (const p of [
      'src/app/profile/page.tsx', 'src/app/mcp-propositions/page.tsx', 'src/app/mcp-activite/page.tsx',
      'src/app/admin/organizations/page.tsx', 'src/app/admin/instance/page.tsx',
      'src/app/admin/journalisation/page.tsx', 'src/app/admin/audit/page.tsx',
    ]) expect(src(p), p).toMatch(/id="main-content"/)
  })
})

describe('E-K8 — noms accessibles', () => {
  it('qualification : boutons Oui/Non avec aria-pressed et groupe nommé', () => {
    render(<QualificationQuestions answers={{ externalisation: true }} onChange={() => {}} labels={{
      questions: { externalisation: 'Externalisation critique' }, criticiteOptions: {}, statutOptions: {}, yes: 'Oui', no: 'Non',
    }} config={{ overrides: {}, custom: [] }} />)
    const groupe = screen.getByRole('group', { name: 'Externalisation critique' })
    const [oui, non] = Array.from(groupe.querySelectorAll('button'))
    expect(oui.getAttribute('aria-pressed')).toBe('true')
    expect(non.getAttribute('aria-pressed')).toBe('false')
  })

  it('QualificationPanel : boutons avec aria-pressed', () => {
    expect(src('src/components/QualificationPanel.tsx')).toMatch(/aria-pressed=\{answers\[q\.id\] === v\}/)
  })

  it('/admin/instance : cases et listes portent le nom de ce qu’elles règlent', () => {
    const s = src('src/app/admin/instance/page.tsx')
    expect(s).toMatch(/type="checkbox" checked=\{row\.value\} aria-label=\{row\.title\}/)
    expect(s).toMatch(/type="checkbox" checked=\{on\} aria-label=\{name\}/)
    expect(s).toMatch(/aria-label=\{t\.a11y\.policyFor\.replace\('\{module\}', m\.label\)\}/)
  })

  it('/admin/users : liste de rôle nommée, champs de création liés à leur libellé', () => {
    const s = src('src/app/admin/users/page.tsx')
    expect(s).toMatch(/aria-label=\{t\.a11y\.roleOf\.replace/)
    expect(s).toMatch(/htmlFor="admin-new-user-name"/)
    expect(s).toMatch(/aria-label=\{t\.admin\.searchPh\}/)
  })

  it('/profile : champs liés à leur libellé (htmlFor/id)', () => {
    const s = src('src/app/profile/page.tsx')
    for (const id of ['profile-name', 'profile-email', 'profile-phone', 'profile-current-password', 'profile-new-password', 'profile-confirm-password']) {
      expect(s, id).toMatch(new RegExp(`htmlFor="${id}"`))
      expect(s, id).toMatch(new RegExp(`id="${id}"`))
    }
  })

  it('registre : listes de cotation nommées (gravité/vraisemblance, inhérent/résiduel) et champs nommés', () => {
    const s = src('src/components/RegistreRisques.tsx')
    // Audit UX 2026-12-15 (C2) : libellés visibles associés (htmlFor/id) plutôt que des noms accessibles seuls.
    expect(s).toMatch(/r\.cotation\.gi/)
    expect(s).toMatch(/r\.cotation\.vr/)
    for (const id of ['registre-intitule', 'registre-categorie', 'registre-processus', 'registre-entite']) {
      expect(s, id).toMatch(new RegExp(`htmlFor="${id}"`))
      expect(s, id).toMatch(new RegExp(`id="${id}"`))
    }
  })

  it('/configuration : choix du nombre de niveaux avec aria-pressed', () => {
    expect(src('src/app/configuration/page.tsx')).toMatch(/aria-pressed=\{config\.nbNiveaux === n\}/)
  })
})

describe('E-K7 — mobile 375 px (structure ; mesure réelle en navigateur)', () => {
  it('/mcp-activite : le main occupe la largeur et peut rétrécir (enfant d’un flex colonne)', () => {
    expect(src('src/app/mcp-activite/page.tsx')).toMatch(/<main id="main-content" tabIndex=\{-1\} className="[^"]*\bcadre\b[^"]*\bmin-w-0\b/)
  })
  it('/dashboard : colonnes de la grille principale en min-w-0, en-tête qui passe à la ligne', () => {
    const s = src('src/app/dashboard/page.tsx')
    expect(s).toMatch(/lg:col-span-2 min-w-0 space-y-6/)
    expect(s).toMatch(/<div className="min-w-0 space-y-6">/)
    expect(s).toMatch(/mb-6 flex flex-wrap items-center justify-between gap-3/)
  })
  it('/configuration : en-tête et barre de boutons qui passent à la ligne', () => {
    // Refonte 2026-12 : l'en-tête commun porte le retour à la ligne du titre et des boutons.
    expect(src('src/app/configuration/page.tsx')).toMatch(/<EnTetePage\b[\s\S]*?actions=/)
    const s = src('src/components/ui/EnTetePage.tsx')
    expect(s).toMatch(/flex flex-col gap-4 sm:flex-row/)
    expect(s).toMatch(/flex flex-wrap items-center gap-2/)
  })
})
