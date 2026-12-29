/** Illustrations : fichiers présents pour chaque écran, version sombre, chargement à l'entrée à l'écran, liste vide ou filtrée. */
import { act, render, renderHook, screen } from '@testing-library/react'
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import Illustration, { type IllustrationId } from '@/components/ui/Illustration'
import { LANDING_ILLUSTRATIONS } from '@/components/landing/icones'
import { LANDING_FAMILLES, LANDING_METHODES_ILLUSTRATIONS } from '@/lib/landing-modules'
import IllustrationAuDefilement from '@/components/landing/IllustrationAuDefilement'
import AuthCadre from '@/components/AuthCadre'
import { useListePaginee } from '@/lib/use-liste-paginee'

let url = ''
vi.mock('next/navigation', () => ({ useSearchParams: () => new URLSearchParams(url), usePathname: () => '/x', useRouter: () => ({ replace: vi.fn() }) }))
afterEach(() => vi.unstubAllGlobals())

describe('Illustration', () => {
  it('suit le thème et reste décorative', () => {
    const { container } = render(<Illustration id="V1" />)
    const [clair, sombre] = [...container.querySelectorAll('img')]
    expect(clair).toHaveAttribute('src', '/illustrations/V1.svg')
    expect(clair).toHaveClass('dark:hidden')
    expect(sombre).toHaveAttribute('src', '/illustrations/V1-sombre.svg')
    expect(sombre).toHaveClass('hidden', 'dark:block')
    expect(screen.queryByRole('img')).toBeNull()
  })

  it('a ses deux fichiers pour chaque identifiant utilisé dans le code', () => {
    const lire = (d: string): string[] => readdirSync(d, { withFileTypes: true }).flatMap(e => e.name === '__tests__' ? [] : e.isDirectory() ? lire(join(d, e.name)) : e.name.endsWith('.tsx') ? [readFileSync(join(d, e.name), 'utf8')] : [])
    const appels = lire('src').flatMap(s => s.match(/<Illustration id=[^>]*>/g) ?? [])
    const ids = new Set(appels.flatMap(a => a.match(/\b[ABCETVX]\d+/g) ?? []))
    expect(ids.size).toBeGreaterThan(40)
    for (const id of ids) for (const f of [id, `${id}-sombre`]) expect(existsSync(`public/illustrations/${f}.svg`), f).toBe(true)
  })
})

it('dessins du site public : fichiers présents, un dessin différent par module, méthode et famille', () => {
  const clairs: IllustrationId[] = [...Object.values(LANDING_ILLUSTRATIONS), ...Object.values(LANDING_METHODES_ILLUSTRATIONS), ...LANDING_FAMILLES.map(f => f.illustration)]
  expect(new Set(clairs).size).toBe(18 + 4 + 8)
  const deuxThemes: IllustrationId[] = ['I1', 'P1', 'P2', 'P3', 'S1', 'S2']
  for (const f of [...clairs, ...deuxThemes, ...deuxThemes.map(x => `${x}-sombre`)]) expect(existsSync(`public/illustrations/${f}.svg`), f).toBe(true)
})

describe('Illustration de l’accueil', () => {
  it('ne charge l’image qu’à son entrée à l’écran', () => {
    vi.useFakeTimers()
    let voir: (e: { isIntersecting: boolean }[]) => void = () => {}
    vi.stubGlobal('IntersectionObserver', class { constructor(f: typeof voir) { voir = f } observe() {} disconnect() {} })
    const { container } = render(<IllustrationAuDefilement nom="A2-sombre" largeur={96} hauteur={72} delai={360} />)
    const image = () => container.querySelector('span > img')
    expect(image()).toBeNull()
    act(() => { voir([{ isIntersecting: true }]); vi.advanceTimersByTime(300) })
    expect(image()).toBeNull()
    act(() => { vi.advanceTimersByTime(100) })
    expect(image()).toHaveAttribute('src', '/illustrations/A2-sombre.svg')
    vi.useRealTimers()
  })

  it('suit le thème si demandé, avec une taille donnée par les classes', () => {
    vi.stubGlobal('IntersectionObserver', class { constructor(private voir: (e: { isIntersecting: boolean }[]) => void) {} observe() { this.voir([{ isIntersecting: true }]) } disconnect() {} })
    vi.useFakeTimers()
    const { container } = render(<IllustrationAuDefilement nom="S1" deuxThemes className="aspect-16/7 w-full" />)
    act(() => { vi.advanceTimersByTime(1) })
    const cadre = container.querySelector('[data-illustration="S1"]')!
    expect(cadre).toHaveAttribute('aria-hidden', 'true')
    expect(cadre).toHaveClass('aspect-16/7', 'w-full')
    expect(cadre).not.toHaveAttribute('style')
    expect([...container.querySelectorAll('span > img')].map(i => [i.getAttribute('src'), i.getAttribute('alt'), i.className])).toEqual([
      ['/illustrations/S1.svg', '', 'size-full block dark:hidden'], ['/illustrations/S1-sombre.svg', '', 'size-full hidden dark:block']])
    vi.useRealTimers()
  })
})

it('cadre de connexion : illustration masquée sur petit écran, formulaire toujours présent', () => {
  render(<AuthCadre><form aria-label="connexion" /></AuthCadre>)
  expect(screen.getByRole('form', { name: 'connexion' })).toBeInTheDocument()
  expect(document.querySelector('img[src="/illustrations/C1.svg"]')?.parentElement).toHaveClass('hidden', 'lg:block')
})

describe('liste paginée : vide ou filtrée', () => {
  beforeEach(() => { global.fetch = vi.fn(() => new Promise(() => {})) as unknown as typeof fetch })
  it.each([['', false], ['page=2&tri=nom&ordre=asc', false], ['q=', false], ['q=mail', true], ['statut=OUVERT', true]])('%s → %s', (u, attendu) => {
    url = u
    expect(renderHook(() => useListePaginee('/api/x')).result.current.filtree).toBe(attendu)
  })
})
