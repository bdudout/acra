// @vitest-environment jsdom
// Lot « simplicité nouveaux utilisateurs » (audit UX 2026-12-15, C7) : /configuration.
// - « Nécessite l'activation de la qualification ci-dessus » ne s'affiche que sous l'option qui en dépend (plus sous
//   l'appétence, les campagnes RCSA… dont la description porte déjà leur propre prérequis) ;
// - sans organisation active, le motif affiché est « aucune organisation active », pas « seul un administrateur… ».
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, act } from '@testing-library/react'
import { fr } from '@/lib/i18n/fr'

vi.mock('@/lib/i18n/context', async () => {
  const { fr } = await import('@/lib/i18n/fr')
  return { useTranslation: () => ({ t: fr, locale: 'fr', setLocale: vi.fn() }) }
})
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }), useSearchParams: () => new URLSearchParams(), usePathname: () => '/configuration' }))
vi.mock('next-auth/react', () => ({ useSession: () => ({ data: { user: { id: 'u1', role: 'ADMIN', email: 'a@b.c' } }, status: 'authenticated' }), signIn: vi.fn(), signOut: vi.fn() }))
vi.mock('@/components/Navbar', () => ({ default: () => null }))
vi.mock('@/lib/branding-context', () => ({ useBranding: () => ({ nom: 'ACRA', baseline: '' }) }))

let reponses: Record<string, unknown> = {}
beforeEach(() => {
  vi.stubGlobal('fetch', vi.fn(async (u: string) => {
    const corps = reponses[String(u).split('?')[0]] ?? {}
    return new Response(JSON.stringify(corps), { status: 200, headers: { 'content-type': 'application/json' } })
  }))
})
async function rendre() {
  const { default: Page } = await import('@/app/configuration/page')
  render(<Page />)
  await act(async () => { await new Promise(r => setTimeout(r, 50)) })
}

describe('/configuration (C7)', () => {
  it('le prérequis « qualification ci-dessus » ne s’affiche que sous la qualification obligatoire', async () => {
    reponses = {
      '/api/org/active': { activeOrgId: 'o1', activeRole: 'ADMIN' },
      '/api/admin/organization-config': { qualificationActive: false, acceptationRisquesActive: false, registreRisquesActive: false, kriActive: false, profilsOperationnelsActive: false },
    }
    await rendre()
    expect(screen.getAllByText(fr.features.qualificationObligRequires)).toHaveLength(1)
  })
  it('ADMIN sans organisation active : motif « aucune organisation active »', async () => {
    reponses = { '/api/org/active': { activeOrgId: null, activeRole: null } }
    await rendre()
    expect(screen.getByText(fr.config.noActiveOrgDesc)).toBeTruthy()
    expect(screen.queryByText(fr.config.readOnlyDesc)).toBeNull()
  })
  it('rôle non administrateur dans l’organisation active : motif inchangé', async () => {
    reponses = { '/api/org/active': { activeOrgId: 'o1', activeRole: 'ANALYSTE' } }
    await rendre()
    expect(screen.getByText(fr.config.readOnlyDesc)).toBeTruthy()
  })
  it('échelle commune à l’instance (non modifiable) : lecture seule, délais d’échéance toujours réglables', async () => {
    reponses = { '/api/org/active': { activeOrgId: 'o1', activeRole: 'ADMIN' }, '/api/configuration': { modifiable: false } }
    await rendre()
    // Zone d'actions de l'en-tête (« Sauvegarder » est aussi le libellé, hors écran, de l'onglet Écosystème depuis le retrait des emojis).
    expect(document.querySelector('header [data-actions]')).toBeNull()
    expect(screen.getByText(fr.config.echelleCommuneDesc)).toBeTruthy()
    await act(async () => { screen.getByText(fr.config.tabMatrixFull).click() })
    const delais = screen.getByText(fr.actionDelais.title).parentElement!.querySelectorAll('input')
    expect(delais).toHaveLength(3)
    expect([...delais].some(i => i.matches(':disabled'))).toBe(false)
  })
})
