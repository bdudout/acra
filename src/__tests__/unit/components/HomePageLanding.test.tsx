/**
 * HomePageLanding.test.tsx — page de présentation publique (landing).
 *
 * Verrouille : les textes viennent de l'i18n (jamais de français en dur pour un visiteur EN/DE/ES/IT),
 * le catalogue reflète les modules réels, l'aperçu est annoncé comme illustratif, et les avertissements
 * de démonstration restent visibles.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, within } from '@testing-library/react'
import HomePage from '@/app/page'
import { fr, getT, LOCALES, type Locale } from '@/lib/i18n'
import { LANDING_GROUPES, LANDING_MODULES } from '@/lib/landing-modules'

const session = vi.hoisted(() => ({ status: 'unauthenticated' }))
const push = vi.hoisted(() => vi.fn())
vi.mock('next-auth/react', () => ({ useSession: () => ({ data: null, status: session.status }) }))
vi.mock('next/navigation', () => ({ useRouter: () => ({ push }) }))

let locale: Locale = 'fr'
vi.mock('@/lib/i18n/context', () => ({
  useTranslation: () => ({ locale, setLocale: vi.fn(), t: getT(locale) }),
}))

const repondreDemo = (demo: boolean) => {
  global.fetch = vi.fn(() =>
    Promise.resolve({ ok: true, json: () => Promise.resolve({ demo }) } as Response),
  ) as unknown as typeof fetch
}

beforeEach(() => {
  locale = 'fr'
  session.status = 'unauthenticated'
  push.mockClear()
  repondreDemo(false)
})

describe('Landing — hero et navigation', () => {
  it('annonce la plateforme GRC et propose les deux actions', () => {
    render(<HomePage />)
    const h1 = screen.getAllByRole('heading', { level: 1 })
    expect(h1).toHaveLength(1)
    expect(h1[0]).toHaveTextContent('Pilotez vos risques. Maîtrisez votre cyber.')
    expect(screen.getAllByRole('link', { name: fr.landing.startFree })[0]).toHaveAttribute('href', '/auth/register')
    expect(screen.getByRole('link', { name: fr.landing.explore })).toHaveAttribute('href', '#modules')
  })

  it('garde connexion, inscription et langue dans l’en-tête, nommées même en icône', () => {
    render(<HomePage />)
    const entete = within(screen.getByTestId('landing-header'))
    expect(entete.getByRole('link', { name: fr.landing.connect })).toHaveAttribute('href', '/auth/signin')
    expect(entete.getByRole('link', { name: fr.auth.register.submit })).toHaveAttribute('href', '/auth/register')
    expect(entete.getByRole('button')).toBeInTheDocument()
    expect(screen.getByTestId('landing-actions')).toHaveClass('shrink-0')
  })

  it('toutes les ancres mènent à une section existante', () => {
    const { container } = render(<HomePage />)
    const ancres = [...container.querySelectorAll('a[href^="#"]')].map(a => a.getAttribute('href')!)
    expect(ancres.length).toBeGreaterThanOrEqual(4)
    for (const a of ancres) expect(container.querySelector(a), a).not.toBeNull()
  })

  it('ne crée aucun lien vers une page réservée aux utilisateurs connectés', () => {
    const { container } = render(<HomePage />)
    const internes = [...container.querySelectorAll('a[href^="/"]')].map(a => a.getAttribute('href'))
    expect([...new Set(internes)].sort()).toEqual(['/auth/register', '/auth/signin', '/deployer'])
  })

  it('redirige un utilisateur connecté vers le tableau de bord', () => {
    session.status = 'authenticated'
    render(<HomePage />)
    expect(push).toHaveBeenCalledWith('/dashboard')
  })
})

describe('Landing — thème', () => {
  it('reste claire avec des couleurs explicites, même si le visiteur est en mode sombre', () => {
    render(<HomePage />)
    expect(screen.getByTestId('landing-shell')).toHaveClass('landing', 'bg-acra-fond', 'text-acra-encre')
    // Classes surchargées par « .dark … !important » dans globals.css : elles donneraient du sombre sur sombre.
    const html = screen.getByTestId('landing-shell').innerHTML
    expect(html).not.toMatch(/class="[^"]*(?<![\w:-])(bg-white|bg-gray-\d+|text-gray-\d+|bg-ebios-(50|100|200)|text-ebios-\d+)(?![\w/-])/)
  })
})

describe('Landing — catalogue des modules', () => {
  it('montre chaque module réel dans son groupe et signale ceux à activer', () => {
    render(<HomePage />)
    for (const g of LANDING_GROUPES) {
      const groupe = within(screen.getByRole('region', { name: fr.landing.modules.groupes[g] }))
      const attendus = LANDING_MODULES.filter(m => m.groupe === g)
      expect(groupe.getAllByRole('heading', { level: 4 }).map(h => h.textContent)).toEqual(attendus.map(m => fr.landing.modules.items[m.id].nom))
      expect(groupe.queryAllByText(fr.landing.modules.aActiver)).toHaveLength(attendus.filter(m => m.aActiver).length)
    }
  })
})

describe('Landing — aperçu', () => {
  it('est légendé comme illustratif, décrit en texte, sans élément focalisable', () => {
    render(<HomePage />)
    const figure = screen.getByRole('figure')
    expect(figure).toHaveTextContent(fr.landing.apercu.legende)
    expect(within(figure).getByText(fr.landing.apercu.description)).toBeInTheDocument()
    expect(figure.querySelectorAll('a, button, input, [tabindex]')).toHaveLength(0)
    // Aucune capture d'écran : la seule image admise est le logo, déjà chargé par l'en-tête.
    for (const img of figure.querySelectorAll('img')) expect(img.getAttribute('src')).toContain('logo-mark.png')
  })
})

describe('Landing — démonstration', () => {
  it('place les quatre avertissements après le bouton principal et avant le catalogue', async () => {
    repondreDemo(true)
    render(<HomePage />)
    const notice = await screen.findByTestId('demo-notice')
    for (const r of [fr.demo.homeTitle, fr.demo.homeRule1, fr.demo.homeRule2, fr.demo.homeRule3, fr.demo.homeRule4]) {
      expect(notice).toHaveTextContent(r)
    }
    const bouton = screen.getAllByRole('link', { name: fr.landing.startFree })[0]
    const catalogue = screen.getByRole('heading', { name: fr.landing.modules.title })
    expect(bouton.compareDocumentPosition(notice) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    expect(notice.compareDocumentPosition(catalogue) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
  })

  it('n’affiche pas ces avertissements sur une installation auto-hébergée', async () => {
    render(<HomePage />)
    await vi.waitFor(() => expect(global.fetch).toHaveBeenCalledWith('/api/demo/status'))
    expect(screen.queryByTestId('demo-notice')).not.toBeInTheDocument()
  })
})

describe('Landing — méthodes, usages, installation, FAQ', () => {
  it('présente les 5 ateliers EBIOS RM et cite la version des autres méthodes', () => {
    render(<HomePage />)
    const ateliers = within(screen.getByTestId('landing-workshops'))
    expect(ateliers.getAllByRole('listitem')).toHaveLength(5)
    for (const a of fr.ateliersMeta) expect(ateliers.getByText(a.titre)).toBeInTheDocument()
    const methodes = screen.getByTestId('landing-methodes')
    for (const v of ['ISO/IEC 27005:2022', 'NIST SP 800-30 Rev. 1', 'ISO 31000:2018']) expect(methodes).toHaveTextContent(v)
  })

  it('réserve le drapeau français à la version française', () => {
    const { unmount } = render(<HomePage />)
    expect(screen.getByTestId('fr-method-flag')).toBeInTheDocument()
    expect(screen.getByTestId('method-badge')).toHaveTextContent('EBIOS Risk Manager')
    unmount()
    locale = 'en'
    render(<HomePage />)
    expect(screen.queryByTestId('fr-method-flag')).not.toBeInTheDocument()
  })

  it('annonce les cas d’usage comme illustratifs et garde les mentions de bas de page', () => {
    render(<HomePage />)
    expect(screen.getByText(fr.landing.usages.subtitle)).toBeInTheDocument()
    for (const u of fr.landing.usages.items) expect(screen.getByText(u.titre)).toBeInTheDocument()
    expect(screen.getByText(fr.landing.footerDisclaim)).toBeInTheDocument()
    expect(screen.getByRole('link', { name: fr.landing.footerGuideLink })).toHaveAttribute('href', expect.stringContaining('cyber.gouv.fr'))
    expect(screen.getByRole('link', { name: fr.landing.deploiement.cta })).toHaveAttribute('href', '/deployer')
  })

  it.each(LOCALES)('rend titres et FAQ depuis l’i18n (%s)', l => {
    locale = l
    render(<HomePage />)
    const t = getT(l)
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent(`${t.landing.heroLine1} ${t.landing.heroLine2}`)
    for (const titre of [t.landing.modules.title, t.landing.methodes.title, t.landing.usages.title, t.landing.deploiement.title, t.landing.faq.title]) {
      expect(screen.getByRole('heading', { level: 2, name: titre })).toBeInTheDocument()
    }
    for (const item of t.landing.faq.items) expect(screen.getByText(item.q)).toBeInTheDocument()
  })
})
