// @vitest-environment jsdom
// FIN-KO-4 (E-K8, rejeu final 2026-12-16) : plus aucun champ sans nom accessible sur /configuration, /admin/audit et
// /auth/signin (critère : <label> associé, aria-label, aria-labelledby ou title ; le placeholder ne compte pas).
import { describe, it, expect, vi } from 'vitest'
import { render, screen, fireEvent, waitFor, act } from '@testing-library/react'
import { controlesSansNom } from '@/__tests__/helpers/controles-sans-nom'

vi.mock('@/lib/i18n/context', async () => {
  const { fr } = await import('@/lib/i18n/fr')
  return { useTranslation: () => ({ t: fr, locale: 'fr', setLocale: vi.fn() }) }
})
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }), useSearchParams: () => new URLSearchParams(), usePathname: () => '/configuration' }))
vi.mock('next-auth/react', () => ({ useSession: () => ({ data: { user: { id: 'u1', role: 'ADMIN', email: 'a@b.c' } }, status: 'authenticated' }), signIn: vi.fn(), signOut: vi.fn() }))
vi.mock('@/components/Navbar', () => ({ default: () => null }))
vi.mock('@/lib/branding-context', () => ({ useBranding: () => ({ nom: 'ACRA', baseline: '' }) }))

const reponses: Record<string, unknown> = {
  '/api/org/active': { activeRole: 'ADMIN' },
  '/api/admin/audit': { logs: [], total: 0, pages: 1, actions: ['LOGIN'] },
  // Toutes les options dépliées, pour que chaque champ conditionnel soit rendu.
  '/api/admin/organization-config': {
    conformiteActive: true, conformiteSnapshotMode: 'AUTO', qualificationActive: true, derogationsActive: true,
    acceptationRisquesActive: true, quatreYeuxNiveau: 'LIMITE', entitesMesures: ['DSI'],
  },
}
vi.stubGlobal('fetch', vi.fn(async (u: string) => {
  const url = String(u).split('?')[0]
  const corps = reponses[url] ?? {}
  return new Response(JSON.stringify(corps), { status: 200, headers: { 'content-type': 'application/json' } })
}))

describe('Champs sans nom accessible (FIN-KO-4)', () => {
  it('/auth/signin : 0', async () => {
    const { default: Page } = await import('@/app/auth/signin/page')
    const { container } = render(<Page />)
    await waitFor(() => expect(container.querySelector('input[type=email]')).toBeTruthy())
    expect(controlesSansNom(container)).toEqual([])
  })
  it('/admin/audit : 0', async () => {
    const { default: Page } = await import('@/app/admin/audit/page')
    const { container } = render(<Page />)
    await waitFor(() => expect(container.querySelector('select')).toBeTruthy())
    expect(controlesSansNom(container)).toEqual([])
  })
  it('/configuration (toutes sections, onglets d\'échelles, 4 et 5 niveaux) : 0', async () => {
    const { fr } = await import('@/lib/i18n/fr')
    const { default: Page } = await import('@/app/configuration/page')
    const { container } = render(<Page />)
    await act(async () => { await new Promise(r => setTimeout(r, 50)) })
    const sansNom = new Set<string>()
    let total = 0
    const relever = () => { const l = controlesSansNom(container); total = Math.max(total, container.querySelectorAll('input, select, textarea').length); l.forEach(c => sansNom.add(c)) }
    const ouvrirSection = (s: string) => { const a = container.querySelector(`a[href="/configuration?section=${s}"]`); if (a) fireEvent.click(a); return !!a }
    const cliquer = (texte: string) => {
      const b = screen.queryAllByRole('button').find(x => (x.textContent ?? '').trim() === texte)
      if (b) fireEvent.click(b)
      return !!b
    }
    relever()
    for (const n of [4, 5]) {
      const bouton = [...container.querySelectorAll('button[aria-pressed]')].find(b => b.textContent?.includes(n === 4 ? fr.config.level4label : fr.config.level5label))
      if (bouton) fireEvent.click(bouton)
      for (const onglet of [fr.config.tabGravityFull, fr.config.tabProbFull, fr.config.tabMatrixFull, fr.config.tabPreview]) { cliquer(onglet); relever() }
    }
    for (const section of ['modeles', 'listes', 'modules', 'secteurs', 'echelles']) {
      expect(ouvrirSection(section)).toBe(true)
      await act(async () => { await new Promise(r => setTimeout(r, 10)) })
      relever()
      if (section === 'modeles') {
        // Ouvre une catégorie d'exemples (éditeur de lignes) puis revient au damier.
        const carte = container.querySelector('button h4')?.closest('button')
        expect(carte).toBeTruthy()
        fireEvent.click(carte!)
        relever()
      }
    }
    expect(total).toBeGreaterThan(50) // la page a bien été rendue avec ses sections
    expect([...sansNom]).toEqual([])
  })
})
