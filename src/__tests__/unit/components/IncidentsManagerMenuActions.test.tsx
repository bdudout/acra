// Recette 2026-12-16 — K1 : le menu « Actions » d'une ligne sort du conteneur défilant (portail, position fixe) et reste
// utilisable au clavier ; K2 : la qualification renvoie les régimes ajoutés à la main.
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import IncidentsManager from '@/components/IncidentsManager'

vi.mock('@/lib/i18n/context', async () => {
  const { fr } = await import('@/lib/i18n/fr')
  return { useTranslation: () => ({ t: fr, locale: 'fr' }) }
})
const nav = vi.hoisted(() => ({ params: new URLSearchParams(), replace: vi.fn() }))
vi.mock('next/navigation', () => ({ useSearchParams: () => nav.params, useRouter: () => ({ replace: nav.replace }), usePathname: () => '/incidents' }))
vi.mock('@/components/AutocompleteInput', () => ({ default: () => <input /> }))

const incident = {
  id: 'i1', intitule: 'Fuite de données clients', description: null, dateSurvenance: '2026-12-01T00:00:00.000Z', dateDetection: null,
  taxonomieCode: null, processusId: null, processusNom: null, entite: null, impactEstime: null, montantBrut: null, recuperations: null, perteNette: null, delaiDetection: null,
  riskItemId: null, riskItemIntitule: null, risques: [], statut: 'DECLARE', createdAt: '2026-12-01T09:00:00.000Z',
  attributs: { significatif: true, regimes: ['RGPD_33'] },
  l1: { horloges: [], nbEnRetard: 0, totaux: { net: 0 }, seuils: { collectee: false, grandePerte: false } },
}
const fetchMock = vi.fn()
const ok = (b: unknown) => Promise.resolve({ ok: true, status: 200, json: async () => b } as Response)
beforeEach(() => {
  fetchMock.mockReset()
  fetchMock.mockImplementation((url: string, init?: RequestInit) => {
    if (url.startsWith('/api/incidents?') && !url.includes('vue=') && !init?.method) return ok({ incidents: [incident], active: true })
    if (url === '/api/taxonomie') return ok({ taxonomie: [] })
    if (url === '/api/processus') return ok({ processus: [] })
    if (url === '/api/risk-items?vue=options') return ok({ risks: [] })
    return ok({ ok: true })
  })
  vi.stubGlobal('fetch', fetchMock)
})

async function ouvrirMenu() {
  render(<IncidentsManager canQualify />)
  const ligne = (await screen.findByText('Fuite de données clients')).closest('tr')!
  const bouton = within(ligne).getByRole('button', { name: 'Actions' })
  expect(bouton.getAttribute('aria-expanded')).toBe('false')
  fireEvent.click(bouton)
  return { bouton, menu: await screen.findByRole('menu') }
}

describe('IncidentsManager — menu « Actions » (K1)', () => {
  it('le menu est rendu hors du conteneur défilant, en position fixe, avec toutes ses actions', async () => {
    const { bouton, menu } = await ouvrirMenu()
    expect(bouton.getAttribute('aria-expanded')).toBe('true')
    expect(menu.closest('.overflow-x-auto')).toBeNull()
    expect(menu.closest('table')).toBeNull()
    expect(menu.style.position).toBe('fixed')
    const items = within(menu).getAllByRole('menuitem').map(b => b.textContent)
    expect(items).toEqual(['Qualifier', 'Associer des risques', 'Créer le risque', 'Déclaration', 'Supprimer'])
    // Le focus va sur la première action.
    expect(document.activeElement).toBe(within(menu).getByRole('menuitem', { name: 'Qualifier' }))
  })
  it('Échap ferme le menu et rend le focus au bouton', async () => {
    const { bouton, menu } = await ouvrirMenu()
    fireEvent.keyDown(menu, { key: 'Escape' })
    expect(screen.queryByRole('menu')).toBeNull()
    expect(document.activeElement).toBe(bouton)
  })
  it('les flèches parcourent les actions', async () => {
    const { menu } = await ouvrirMenu()
    fireEvent.keyDown(menu, { key: 'ArrowDown' })
    expect(document.activeElement).toBe(within(menu).getByRole('menuitem', { name: 'Associer des risques' }))
    fireEvent.keyDown(menu, { key: 'ArrowUp' })
    fireEvent.keyDown(menu, { key: 'ArrowUp' })
    expect(document.activeElement).toBe(within(menu).getByRole('menuitem', { name: 'Supprimer' }))
  })
  it('un clic à l’extérieur ferme le menu ; « Déclaration » ouvre la modale', async () => {
    const { bouton } = await ouvrirMenu()
    fireEvent.mouseDown(document.body)
    expect(screen.queryByRole('menu')).toBeNull()
    fireEvent.click(bouton)
    fireEvent.click(within(await screen.findByRole('menu')).getByRole('menuitem', { name: 'Déclaration' }))
    expect(screen.queryByRole('menu')).toBeNull()
    expect(await screen.findByText('Déclaration réglementaire')).toBeTruthy()
  })
})

// Rejeu 2026-12-16 (B-K1, KO 1-a et 1-b) : un navigateur refuse le focus d'un élément masqué (`visibility: hidden`),
// ce que jsdom ne fait pas. On reproduit ce refus pour attraper le focus donné avant le positionnement du menu.
describe('IncidentsManager — menu « Actions », clavier dès la 1ʳᵉ ouverture (rejeu B-K1)', () => {
  const focusOrigine = HTMLElement.prototype.focus
  beforeEach(() => {
    HTMLElement.prototype.focus = function (this: HTMLElement, opts?: FocusOptions) {
      const masque = (el: HTMLElement | null): boolean => (el ? el.style.visibility === 'hidden' || masque(el.parentElement) : false)
      if (masque(this)) return
      focusOrigine.call(this, opts)
    }
  })
  afterEach(() => { HTMLElement.prototype.focus = focusOrigine })

  it('1ʳᵉ ouverture : focus sur la 1ʳᵉ action, ↓/↑/Début/Fin déplacent le focus, Échap le rend au bouton', async () => {
    const { bouton, menu } = await ouvrirMenu()
    const item = (name: string) => within(menu).getByRole('menuitem', { name })
    await waitFor(() => expect(document.activeElement).toBe(item('Qualifier')))
    fireEvent.keyDown(menu, { key: 'ArrowDown' })
    expect(document.activeElement).toBe(item('Associer des risques'))
    fireEvent.keyDown(menu, { key: 'ArrowUp' })
    expect(document.activeElement).toBe(item('Qualifier'))
    fireEvent.keyDown(menu, { key: 'End' })
    expect(document.activeElement).toBe(item('Supprimer'))
    fireEvent.keyDown(menu, { key: 'Home' })
    expect(document.activeElement).toBe(item('Qualifier'))
    fireEvent.keyDown(menu, { key: 'Escape' })
    expect(screen.queryByRole('menu')).toBeNull()
    expect(document.activeElement).toBe(bouton)
  })

  it('« Déclaration » puis Échap dans la modale : le focus revient sur le bouton « Actions » de la ligne', async () => {
    const { bouton, menu } = await ouvrirMenu()
    fireEvent.click(within(menu).getByRole('menuitem', { name: 'Déclaration' }))
    const dialogue = await screen.findByRole('dialog')
    await waitFor(() => expect(dialogue.contains(document.activeElement)).toBe(true))
    fireEvent.keyDown(document, { key: 'Escape' })
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    expect(document.activeElement).toBe(bouton)
  })
})

describe('IncidentsManager — qualification (K2)', () => {
  it('la qualification renvoie les régimes ajoutés à la main', async () => {
    const { menu } = await ouvrirMenu()
    fireEvent.click(within(menu).getByRole('menuitem', { name: 'Qualifier' }))
    fireEvent.click(await screen.findByRole('button', { name: 'Enregistrer' }))
    await waitFor(() => expect(fetchMock.mock.calls.some(c => c[0] === '/api/incidents/i1' && c[1]?.method === 'PATCH')).toBe(true))
    const body = JSON.parse(fetchMock.mock.calls.find(c => c[0] === '/api/incidents/i1' && c[1]?.method === 'PATCH')![1].body)
    expect(body.attributs).toEqual({ significatif: true, donneesPersonnelles: false, contractuel: false, regimes: ['RGPD_33'] })
  })
})
