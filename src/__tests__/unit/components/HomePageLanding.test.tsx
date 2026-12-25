/**
 * HomePageLanding.test.tsx — page de présentation publique (landing).
 *
 * Verrouille : les textes viennent de l'i18n (jamais de français en dur pour un visiteur EN/DE/ES/IT),
 * le catalogue reflète les modules réels, l'aperçu est annoncé comme illustratif, et les avertissements
 * de démonstration restent visibles.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { act, fireEvent, render, screen, within } from '@testing-library/react'
import HomePage from '@/app/page'
import { fr, getT, LOCALES, type Locale } from '@/lib/i18n'
import { LANDING_BOUCLE, LANDING_GROUPES, LANDING_MODULES, LANDING_ORDRE_DEMO } from '@/lib/landing-modules'

const session = vi.hoisted(() => ({ status: 'unauthenticated' }))
const push = vi.hoisted(() => vi.fn())
vi.mock('next-auth/react', () => ({ useSession: () => ({ data: null, status: session.status }) }))
vi.mock('next/navigation', () => ({ useRouter: () => ({ push }) }))

let locale: Locale = 'fr'

// ─── Média simulé (jsdom ne lit pas de vidéo) ─────────────────────────────────
const lire = vi.fn(() => Promise.resolve())
const suspendre = vi.fn()
let reduit = false
let surChangement: ((e: { matches: boolean }) => void) | undefined
let surVisibilite: ((e: { isIntersecting: boolean }[]) => void) | undefined
const items = fr.landing.modules.items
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
  reduit = false
  lire.mockReset().mockImplementation(() => Promise.resolve())
  suspendre.mockReset()
  HTMLMediaElement.prototype.play = lire
  HTMLMediaElement.prototype.pause = suspendre
  Element.prototype.scrollIntoView = vi.fn()
  window.matchMedia = vi.fn(() => ({ matches: reduit, addEventListener: (_: string, f: typeof surChangement) => { surChangement = f }, removeEventListener: vi.fn() })) as unknown as typeof window.matchMedia
  vi.stubGlobal('IntersectionObserver', class { constructor(f: typeof surVisibilite) { surVisibilite = f } observe() {} disconnect() {} })
  Object.defineProperty(navigator, 'connection', { value: undefined, configurable: true })
  repondreDemo(false)
})

describe('Landing — hero et navigation', () => {
  it('annonce la plateforme GRC et propose les deux actions', () => {
    render(<HomePage />)
    const h1 = screen.getAllByRole('heading', { level: 1 })
    expect(h1).toHaveLength(1)
    expect(h1[0]).toHaveTextContent('Vos risques cyber. Vos priorités en clair.')
    expect(screen.getAllByRole('link', { name: fr.landing.startFree })[0]).toHaveAttribute('href', '/auth/register')
    expect(screen.getByRole('link', { name: fr.landing.explore })).toHaveAttribute('href', '#modules')
    expect(screen.getByRole('link', { name: fr.landing.voirAteliers })).toHaveAttribute('href', '#methodes')
  })

  it('s’affiche dès le rendu serveur, session encore inconnue', () => {
    session.status = 'loading'
    render(<HomePage />)
    expect(screen.getByRole('heading', { level: 1 })).toBeInTheDocument()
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
      for (const m of attendus) expect(groupe.getByText(items[m.id].desc)).toBeInTheDocument()
    }
  })

  it('filtre par groupe de six, puis montre tout', () => {
    render(<HomePage />)
    const filtres = within(screen.getByRole('group', { name: fr.landing.modules.filtrer }))
    for (const g of LANDING_GROUPES) {
      fireEvent.click(filtres.getByRole('button', { name: fr.landing.modules.groupes[g] }))
      expect(screen.getAllByRole('heading', { level: 4 })).toHaveLength(6)
    }
    fireEvent.click(filtres.getByRole('button', { name: fr.landing.modules.tout }))
    expect(screen.getAllByRole('heading', { level: 4 })).toHaveLength(18)
  })

  it('une carte ouvre son exemple dans la démonstration', () => {
    render(<HomePage />)
    fireEvent.click(screen.getByRole('button', { name: `${fr.landing.modules.voirExemple} : ${items.dora.nom}` }))
    expect(choix()).toHaveValue('dora')
    expect(choix()).toHaveFocus()
  })
})

const demo = () => within(screen.getByTestId('demo-modules'))
const video = () => screen.getByTestId('demo-modules').querySelector('video')
const image = () => screen.getByTestId('demo-modules').querySelector('img')
const choix = () => demo().getByRole('combobox', { name: fr.landing.demo.choisir }) as HTMLSelectElement
const avancer = (s: number) => { const v = video()!; Object.defineProperty(v, 'currentTime', { value: s, writable: true, configurable: true }); fireEvent.timeUpdate(v) }

describe('Landing — démonstration des modules', () => {
  it('propose les 18 modules dès le premier écran et se dit fictive', () => {
    render(<HomePage />)
    expect(LANDING_ORDRE_DEMO).toHaveLength(18)
    expect(within(choix()).getAllByRole('option')).toHaveLength(18)
    expect(demo().getByText(fr.landing.demo.fictif)).toBeInTheDocument()
  })

  it('synchronise texte et film toutes les trois secondes, sans annonce vocale', () => {
    render(<HomePage />)
    expect(lire).toHaveBeenCalled()
    LANDING_BOUCLE.forEach((id, i) => {
      avancer(i * 3 + 0.1)
      expect(choix()).toHaveValue(id)
      expect(demo().getByText(items[id].exemple)).toBeInTheDocument()
    })
    expect(screen.getByTestId('demo-texte')).toHaveAttribute('aria-live', 'off')
  })

  it('un choix arrête la boucle et reste affiché jusqu’à la relance', () => {
    render(<HomePage />)
    fireEvent.change(choix(), { target: { value: 'registreIa' } })
    expect(video()).toBeNull()
    expect(image()).toHaveAttribute('src', '/vitrine/0.svg')
    expect(demo().getByText(items.registreIa.exemple)).toBeInTheDocument()
    act(() => surVisibilite?.([{ isIntersecting: false }]))
    act(() => surVisibilite?.([{ isIntersecting: true }]))
    expect(demo().getByText(items.registreIa.exemple)).toBeInTheDocument()
    fireEvent.click(demo().getByRole('button', { name: fr.landing.demo.lire }))
    expect(video()).not.toBeNull()
    expect(choix()).toHaveValue('tiers')
  })

  it('pause, précédent, suivant et raccourcis', () => {
    render(<HomePage />)
    fireEvent.click(demo().getByRole('button', { name: fr.landing.demo.pause }))
    expect(video()).toBeNull()
    fireEvent.click(demo().getByRole('button', { name: fr.landing.demo.precedent }))
    expect(choix()).toHaveValue(LANDING_ORDRE_DEMO[17])
    fireEvent.click(demo().getByRole('button', { name: fr.landing.demo.suivant }))
    expect(choix()).toHaveValue('tiers')
    const raccourci = screen.getByRole('button', { name: fr.landing.demo.raccourcis[3] })
    fireEvent.click(raccourci)
    expect(choix()).toHaveValue('derogations')
    expect(raccourci).toHaveAttribute('aria-pressed', 'true')
  })

  it('suspend hors écran puis reprend, sans relancer une pause manuelle', () => {
    render(<HomePage />)
    suspendre.mockClear(); lire.mockClear()
    act(() => surVisibilite?.([{ isIntersecting: false }]))
    expect(suspendre).toHaveBeenCalled()
    act(() => surVisibilite?.([{ isIntersecting: true }]))
    expect(lire).toHaveBeenCalledTimes(1)
    fireEvent.click(demo().getByRole('button', { name: fr.landing.demo.pause }))
    act(() => surVisibilite?.([{ isIntersecting: true }]))
    expect(lire).toHaveBeenCalledTimes(1)
  })

  it.each(['animations réduites', 'économie de données'])('ne charge que l’image initiale : %s', cas => {
    if (cas === 'animations réduites') reduit = true
    else Object.defineProperty(navigator, 'connection', { value: { saveData: true }, configurable: true })
    render(<HomePage />)
    expect(video()).toBeNull()
    expect(image()).toHaveAttribute('src', '/vitrine/0.svg')
    expect(demo().getByText(items.tiers.desc)).toBeInTheDocument()
    fireEvent.click(demo().getByRole('button', { name: fr.landing.demo.suivant }))
    expect(image()).toHaveAttribute('src', '/vitrine/1.svg')
  })

  it('se fige si les animations sont réduites en cours de lecture', () => {
    render(<HomePage />)
    act(() => surChangement?.({ matches: true }))
    expect(video()).toBeNull()
  })

  it('garde image et texte si la lecture échoue', async () => {
    lire.mockImplementation(() => Promise.reject(new Error('NotSupportedError')))
    render(<HomePage />)
    await vi.waitFor(() => expect(video()).toBeNull())
    expect(image()).toHaveAttribute('src', '/vitrine/0.svg')
    expect(demo().getByText(items.tiers.exemple)).toBeInTheDocument()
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
    const bouton = screen.getByRole('link', { name: fr.landing.explore })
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
    for (const x of fr.landing.methodes.exemples) expect(ateliers.getByText(x)).toBeInTheDocument()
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
