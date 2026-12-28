/**
 * HomePageLanding.test.tsx — page de présentation publique (landing).
 *
 * Verrouille : les textes viennent de l'i18n (jamais de français en dur pour un visiteur EN/DE/ES/IT),
 * le catalogue reflète les modules réels, l'aperçu est annoncé comme illustratif, et les avertissements
 * de démonstration restent visibles.
 */
import { afterEach, describe, it, expect, vi, beforeEach } from 'vitest'
import { act, fireEvent, render, screen, within } from '@testing-library/react'
import HomePage from '@/app/page'
import { fr, getT, LOCALES, type Locale } from '@/lib/i18n'
import { LANDING_BOUCLE, LANDING_FAMILLES, LANDING_GROUPES, LANDING_MODULES, LANDING_ORDRE_DEMO } from '@/lib/landing-modules'

const session = vi.hoisted(() => ({ status: 'unauthenticated' }))
const push = vi.hoisted(() => vi.fn())
vi.mock('next-auth/react', () => ({ useSession: () => ({ data: null, status: session.status }) }))
vi.mock('next/navigation', () => ({ useRouter: () => ({ push }) }))

let locale: Locale = 'fr'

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
  Element.prototype.scrollIntoView = vi.fn()
  window.matchMedia = vi.fn(() => ({ matches: reduit, addEventListener: (_: string, f: typeof surChangement) => { surChangement = f }, removeEventListener: vi.fn() })) as unknown as typeof window.matchMedia
  vi.stubGlobal('IntersectionObserver', class { constructor(f: typeof surVisibilite) { surVisibilite = f } observe() {} disconnect() {} })
  repondreDemo(false)
})

describe('Landing — hero et navigation', () => {
  it('annonce la plateforme GRC et propose les deux actions', () => {
    render(<HomePage />)
    const h1 = screen.getAllByRole('heading', { level: 1 })
    expect(h1).toHaveLength(1)
    expect(h1[0]).toHaveTextContent('Risques, conformité, incidents. Un seul plan d’action.')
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
const scene = () => screen.getByTestId('demo-scene').dataset.scene
const enLecture = () => demo().queryByRole('button', { name: fr.landing.demo.pause }) !== null
const choix = () => demo().getByRole('combobox', { name: fr.landing.demo.choisir }) as HTMLSelectElement
const avancer = (s: number) => act(() => { vi.advanceTimersByTime(s * 1000) })

describe('Landing — démonstration des modules', () => {
  beforeEach(() => { vi.useFakeTimers() })
  afterEach(() => { vi.useRealTimers() })

  it('propose les 18 modules dès le premier écran et se dit fictive', () => {
    render(<HomePage />)
    expect(LANDING_ORDRE_DEMO).toHaveLength(18)
    expect(within(choix()).getAllByRole('option')).toHaveLength(18)
    expect(demo().getByText(fr.landing.demo.fictif)).toBeInTheDocument()
  })

  it('synchronise texte et film toutes les trois secondes, sans annonce vocale', () => {
    render(<HomePage />)
    LANDING_BOUCLE.forEach((id, i) => {
      expect(choix()).toHaveValue(id)
      expect(scene()).toBe(String(i))
      expect(demo().getByText(items[id].exemple)).toBeInTheDocument()
      avancer(3)
    })
    expect(choix()).toHaveValue(LANDING_BOUCLE[0])
    expect(screen.getByTestId('demo-texte')).toHaveAttribute('aria-live', 'off')
  })

  it('un choix arrête la boucle et reste affiché jusqu’à la relance', () => {
    render(<HomePage />)
    fireEvent.change(choix(), { target: { value: 'registreIa' } })
    expect(enLecture()).toBe(false)
    expect(scene()).toBe('0')
    expect(demo().getByText(items.registreIa.exemple)).toBeInTheDocument()
    act(() => surVisibilite?.([{ isIntersecting: false }]))
    act(() => surVisibilite?.([{ isIntersecting: true }]))
    expect(demo().getByText(items.registreIa.exemple)).toBeInTheDocument()
    fireEvent.click(demo().getByRole('button', { name: fr.landing.demo.lire }))
    expect(enLecture()).toBe(true)
    expect(choix()).toHaveValue('tiers')
  })

  it('pause, précédent, suivant et raccourcis', () => {
    render(<HomePage />)
    fireEvent.click(demo().getByRole('button', { name: fr.landing.demo.pause }))
    expect(enLecture()).toBe(false)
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
    act(() => surVisibilite?.([{ isIntersecting: false }]))
    avancer(10)
    expect(choix()).toHaveValue('tiers')
    act(() => surVisibilite?.([{ isIntersecting: true }]))
    avancer(3)
    expect(choix()).toHaveValue('analyses')
    fireEvent.click(demo().getByRole('button', { name: fr.landing.demo.pause }))
    avancer(10)
    expect(choix()).toHaveValue('analyses')
  })

  it('reste sur la première scène si le visiteur a demandé moins d’animations', () => {
    reduit = true
    render(<HomePage />)
    avancer(10)
    expect(enLecture()).toBe(false)
    expect(scene()).toBe('0')
    fireEvent.click(demo().getByRole('button', { name: fr.landing.demo.suivant }))
    expect(scene()).toBe('1')
  })

  it('se fige si les animations sont réduites en cours de lecture', () => {
    render(<HomePage />)
    act(() => surChangement?.({ matches: true }))
    expect(enLecture()).toBe(false)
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

  it('illustre chaque module et chaque méthode en version claire, à l’entrée du dessin à l’écran', () => {
    vi.useFakeTimers()
    const observes: { voir: (e: { isIntersecting: boolean }[]) => void; cible: Element }[] = []
    vi.stubGlobal('IntersectionObserver', class { constructor(private voir: (e: { isIntersecting: boolean }[]) => void) {} observe(cible: Element) { observes.push({ voir: this.voir, cible }) } disconnect() {} })
    const { container } = render(<HomePage />)
    const dessins = [...container.querySelectorAll('[data-illustration]')].filter(x => /^[MRN]\d/.test(x.getAttribute('data-illustration')!))
    const ids = dessins.map(x => x.getAttribute('data-illustration')!)
    expect(ids.filter(x => x.startsWith('M'))).toHaveLength(18)
    expect(ids.filter(x => x.startsWith('R'))).toEqual(['R1', 'R2', 'R3', 'R4'])
    expect(ids.filter(x => x.startsWith('N'))).toHaveLength(8)
    for (const x of dessins) expect(x.querySelector(':scope > img')).toBeNull()
    act(() => { observes.filter(o => dessins.includes(o.cible)).forEach(o => o.voir([{ isIntersecting: true }])) })
    avancer(1)
    expect(dessins.map(x => x.querySelector(':scope > img')?.getAttribute('src'))).toEqual(ids.map(id => `/illustrations/${id}.svg`))
    vi.useRealTimers()
  })

  it.each(LOCALES)('présente les référentiels livrés, NIS 2 en premier (%s)', l => {
    locale = l
    render(<HomePage />)
    const r = getT(l).landing.referentiels
    const bloc = within(screen.getByRole('region', { name: r.title }))
    expect(bloc.getAllByRole('heading', { level: 3 }).map(h => h.textContent)).toEqual(LANDING_FAMILLES.map(f => r.familles[f.id]))
    for (const nom of ['ISO/IEC 27001:2022', 'PCI-DSS v4.0.1', r.officiels.DORA, r.officiels.RECYF]) expect(bloc.getByText(nom)).toBeInTheDocument()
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
    for (const titre of [t.landing.plan.title, t.landing.modules.title, t.landing.methodes.title, t.landing.usages.title, t.landing.deploiement.title, t.landing.faq.title]) {
      expect(screen.getByRole('heading', { level: 2, name: titre })).toBeInTheDocument()
    }
    for (const item of t.landing.faq.items) expect(screen.getByText(item.q)).toBeInTheDocument()
  })

  it('montre trois demandes réunies dans une seule action', () => {
    render(<HomePage />)
    const plan = within(screen.getByTestId('landing-plan'))
    expect(plan.getByRole('heading', { level: 2 })).toHaveTextContent('Plus de constats, pas plus de plans.')
    for (const s of fr.landing.plan.sources) {
      expect(plan.getByText(s.constat)).toBeInTheDocument()
      expect(plan.getByText(s.ajustement)).toBeInTheDocument()
    }
    expect(plan.getAllByText(fr.landing.plan.action.titre)).toHaveLength(1)
  })
})
