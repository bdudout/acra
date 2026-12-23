// @vitest-environment jsdom
// Politique de confidentialité : sur une instance de démo, la durée de conservation décrit la purge réelle.
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, render, screen, waitFor } from '@testing-library/react'
import * as i18n from '@/lib/i18n'

const etat = vi.hoisted(() => ({ locale: 'fr' as 'fr' | 'en' | 'de' | 'es' | 'it' }))
vi.mock('@/lib/i18n/context', () => ({ useTranslation: () => ({ t: i18n[etat.locale], locale: etat.locale }) }))
import PrivacyPage from '@/app/legal/privacy/page'

const statut = (corps: unknown) => vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify(corps), { status: 200 })))
afterEach(() => { cleanup(); vi.unstubAllGlobals() })

describe('Politique de confidentialité — conservation', () => {
  it.each(i18n.LOCALES)('démo (%s) : délais lus de la configuration', async locale => {
    etat.locale = locale
    statut({ demo: true, purge: { inactivityDays: 12, hardCapDays: 45, warningDays: 5, unverifiedHours: 24 } })
    render(<PrivacyPage />)
    const bloc = await screen.findByTestId('privacy-demo-retention')
    for (const n of ['12', '45', '5', '24']) expect(bloc.textContent).toMatch(new RegExp(`\\b${n}\\b`))
    expect(bloc.textContent).not.toMatch(/\{n\}/)
    expect(screen.queryByText(/conservées jusqu'à suppression explicite/)).toBeNull()
  })
  it('hors démo : texte habituel, sans purge', async () => {
    etat.locale = 'fr'
    statut({ demo: false })
    render(<PrivacyPage />)
    await waitFor(() => expect(fetch).toHaveBeenCalledWith('/api/demo/status'))
    expect(screen.queryByTestId('privacy-demo-retention')).toBeNull()
    expect(screen.getByText(/conservées jusqu'à suppression explicite/)).toBeInTheDocument()
  })
})
