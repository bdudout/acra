// @vitest-environment jsdom
// Audit UX du 2026-12-23 : étape active visible, exemple dès le tableau de bord vide, priorité en clair,
// erreur de création sous le champ, catégorie déduite non affichée.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { fr } from '@/lib/i18n/fr'

const m = vi.hoisted(() => ({ push: vi.fn(), demo: true, analyses: [] as unknown[] }))
vi.mock('@/lib/i18n/context', async () => {
  const { fr } = await import('@/lib/i18n/fr')
  return { useTranslation: () => ({ t: fr, locale: 'fr' }) }
})
vi.mock('next/navigation', () => ({
  redirect: vi.fn(), usePathname: () => '/', useSearchParams: () => new URLSearchParams(),
  useRouter: () => ({ push: m.push, replace: vi.fn(), refresh: vi.fn(), back: vi.fn() }),
}))
vi.mock('next-auth', () => ({ getServerSession: vi.fn(async () => ({ user: { id: 'u1', role: 'ANALYSTE', name: 'Ana' } })) }))
vi.mock('@/lib/auth', () => ({ authOptions: {} }))
vi.mock('@/lib/configuration-server', () => import('../../helpers/echelles-livrees'))
vi.mock('@/lib/prisma', () => ({ prisma: { analyse: { findMany: vi.fn(async () => m.analyses) }, conformite: { findMany: vi.fn(async () => []) } } }))
vi.mock('@/components/Navbar', () => ({ default: () => null }))
vi.mock('@/components/ATraiterClient', () => ({ default: () => null }))
vi.mock('@/components/EbiosGuide', () => ({ default: () => null }))
vi.mock('@/lib/org-context.server', () => ({ getAnalyseScope: vi.fn(async () => ({ activeOrgId: 'o1', role: 'ADMIN', scope: { visibleOrgIds: ['o1'] } })) }))
vi.mock('@/lib/org-config.server', () => ({ getOrgConfig: vi.fn(async () => ({})) }))
vi.mock('@/lib/conformite-lecture.server', () => ({ orgIdsDonneesConformiteLisibles: vi.fn(async () => []), rolesEffectifsParOrg: vi.fn(async () => new Map()) }))
vi.mock('@/lib/demo-server', () => ({ isDemoInstance: vi.fn(async () => m.demo) }))
vi.mock('@/lib/i18n', async (orig) => {
  const { fr } = await import('@/lib/i18n/fr')
  return { ...(await orig<typeof import('@/lib/i18n')>()), getServerT: async () => fr, getServerLocale: async () => 'fr' }
})

import WorkshopProgress from '@/components/WorkshopProgress'
import GlobalSearch from '@/components/GlobalSearch'
import Atelier5 from '@/components/workshops/Atelier5'
import NewAnalysePage from '@/app/analyses/new/page'
import DashboardPage from '@/app/dashboard/page'
import { qualificationEnTete } from '@/lib/qualification'

const reponse = (data: unknown, status = 200) => new Response(JSON.stringify(data), { status, headers: { 'content-type': 'application/json' } })
beforeEach(() => { m.push.mockReset(); m.demo = true; m.analyses = []; vi.stubGlobal('fetch', vi.fn(async () => reponse({}))) })
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals() })

describe('n° 1 — barre des ateliers', () => {
  it('l’étape active garde sa largeur, les autres se resserrent : aucun défilement horizontal', () => {
    render(<WorkshopProgress analyseId="a1" current={5} completed={5} />)
    const etapes = screen.getAllByRole('listitem')
    expect(etapes[4]).toHaveClass('shrink-0')
    for (const e of etapes.slice(0, 4)) { expect(e).toHaveClass('min-w-0'); expect(e).not.toHaveClass('shrink-0') }
    expect(screen.getByRole('list')).not.toHaveClass('overflow-x-auto')
    expect(within(etapes[0]).getByRole('link').getAttribute('aria-label')).toContain(fr.ateliersMeta[0].titre)
  })
})

describe('n° 2 — tableau de bord sans analyse', () => {
  it('démo : « Charger un exemple » ouvre l’exemple en un clic, sans compteurs à zéro', async () => {
    vi.stubGlobal('fetch', vi.fn(async (url: string) => reponse(url === '/api/demo/load-example' ? { analyseId: 'ex1' } : {})))
    render(await DashboardPage())
    expect(screen.queryByText(fr.dashboard.kpi.total)).toBeNull()
    expect(screen.getByRole('link', { name: fr.dashboard.createFirst })).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: fr.demo.loadExample }))
    await waitFor(() => expect(m.push).toHaveBeenCalledWith('/analyses/ex1'))
  })
  it('échec du chargement : message affiché, bouton réutilisable', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => reponse({ error: 'forbidden' }, 403)))
    render(await DashboardPage())
    const bouton = screen.getByRole('button', { name: fr.demo.loadExample })
    fireEvent.click(bouton)
    expect(await screen.findByRole('alert')).toHaveTextContent(fr.apiErrors.forbidden)
    expect(bouton).toBeEnabled()
  })
  it('hors démo : pas d’exemple (la route le refuserait)', async () => {
    m.demo = false
    render(await DashboardPage())
    expect(screen.queryByRole('button', { name: fr.demo.loadExample })).toBeNull()
  })
})

describe('n° 3 — priorité d’une mesure', () => {
  it('atelier 5 : liste en clair au lieu du curseur', () => {
    render(<Atelier5 analyseId="an1" analyse={{ nom: 'A', secteur: '' }} initialTab="mesures"
      initialData={{ risques: [], mesures: [{ id: 'm1', nom: 'MFA', type: 'PREVENTIVE', priorite: 4, statut: 'A_FAIRE' }] }} />)
    expect(screen.queryByRole('slider')).toBeNull()
    const liste = screen.getByRole('combobox', { name: fr.a11y.measurePriority })
    expect(liste).toHaveDisplayValue(fr.workshop.a3.measPriorites.P4)
    fireEvent.change(liste, { target: { value: '1' } })
    expect(screen.getByRole('combobox', { name: fr.a11y.measurePriority })).toHaveDisplayValue(fr.workshop.a3.measPriorites.P1)
  })
  it('recherche : une P4 reste P4', async () => {
    vi.useFakeTimers()
    vi.stubGlobal('fetch', vi.fn(async () => ({ ok: true, json: async () => ({ analyses: [], risques: [], actions: [{ id: 'm1', nom: 'MFA', priorite: 4, statut: 'A_FAIRE', analyseId: 'a1', analyse: { nom: 'A' } }] }) })))
    render(<GlobalSearch />)
    fireEvent.change(screen.getByRole('combobox'), { target: { value: 'mfa' } })
    await act(async () => { await vi.advanceTimersByTimeAsync(300) })
    expect(screen.getByRole('option')).toHaveTextContent('P4')
  })
})

describe('n° 4 — questionnaire de qualification sur la fiche d’analyse', () => {
  const base = { active: true, modifiable: true, complete: false, obligatoire: false, atelierCourant: 1 }
  it('facultatif : déplié à l’atelier 1, replié ensuite ; obligatoire : toujours déplié tant qu’incomplet', () => {
    expect(qualificationEnTete(base)).toBe(true)
    expect(qualificationEnTete({ ...base, atelierCourant: 2 })).toBe(false)
    expect(qualificationEnTete({ ...base, atelierCourant: 5, obligatoire: true })).toBe(true)
    expect(qualificationEnTete({ ...base, complete: true })).toBe(false)
    expect(qualificationEnTete({ ...base, modifiable: false })).toBe(false)
  })
})

describe('n° 5 — refus de création', () => {
  it('sans pattern : message sous le champ, annoncé, et focus dans le bloc', async () => {
    const { container } = render(<NewAnalysePage />)
    fireEvent.change(screen.getByLabelText(new RegExp(fr.newAnalysis.name)), { target: { value: 'Test' } })
    fireEvent.change(screen.getByLabelText(new RegExp(`^${fr.newAnalysis.org}`)), { target: { value: 'Org' } })
    const secteur = container.querySelector<HTMLSelectElement>('#analyse-secteur')!
    fireEvent.change(secteur, { target: { value: secteur.options[1].value } })
    fireEvent.submit(container.querySelector('form')!)
    const alerte = await screen.findByRole('alert')
    expect(alerte).toHaveTextContent(fr.patternsArchi.required)
    const bloc = alerte.closest('fieldset')!
    expect(bloc).toContainElement(document.activeElement as HTMLElement)
    expect(bloc.getAttribute('aria-describedby')).toBe(alerte.id)
    fireEvent.click(container.querySelector('[data-pattern-code="SI_STANDARD"]')!)
    expect(screen.queryByRole('alert')).toBeNull()
  })
  it('sans organisation : le champ concerné reçoit le focus et porte l’erreur', async () => {
    const { container } = render(<NewAnalysePage />)
    fireEvent.change(screen.getByLabelText(new RegExp(fr.newAnalysis.name)), { target: { value: 'Test' } })
    fireEvent.submit(container.querySelector('form')!)
    expect(await screen.findByRole('alert')).toHaveTextContent(fr.newAnalysis.orgRequired)
    expect(document.activeElement).toBe(screen.getByLabelText(new RegExp(`^${fr.newAnalysis.org}`)))
  })
  it('refus du serveur : message affiché à côté du bouton, focus dessus', async () => {
    vi.stubGlobal('fetch', vi.fn(async (_url: string, init?: RequestInit) => init?.method === 'POST' ? reponse({ error: 'forbidden' }, 403) : reponse({})))
    const { container } = render(<NewAnalysePage />)
    fireEvent.change(screen.getByLabelText(new RegExp(fr.newAnalysis.name)), { target: { value: 'Test' } })
    fireEvent.change(screen.getByLabelText(new RegExp(`^${fr.newAnalysis.org}`)), { target: { value: 'Org' } })
    const secteur = container.querySelector<HTMLSelectElement>('#analyse-secteur')!
    fireEvent.change(secteur, { target: { value: secteur.options[1].value } })
    fireEvent.click(container.querySelector('[data-pattern-code="SI_STANDARD"]')!)
    fireEvent.submit(container.querySelector('form')!)
    const alerte = await screen.findByRole('alert')
    expect(alerte).toHaveTextContent(fr.apiErrors.forbidden)
    await waitFor(() => expect(document.activeElement).toBe(alerte))
  })
})
