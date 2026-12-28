// Lot « simplicité nouveaux utilisateurs » (audit UX 2026-12-15) :
// C5 : « Mes actions » sans aucune action attribuée → message dédié, KPI et filtres masqués ;
// C6 : file MCP vide → message juste selon le statut, filtres réduits au seul statut tant que la file est vide.
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import PlansActionsView from '@/components/PlansActionsView'
import McpProposalsQueue from '@/components/McpProposalsQueue'
import { fr } from '@/lib/i18n/fr'

const params = vi.hoisted(() => ({ q: '' }))
vi.mock('@/lib/i18n/context', async () => {
  const { fr } = await import('@/lib/i18n/fr')
  return { useTranslation: () => ({ t: fr, locale: 'fr' }) }
})
vi.mock('next/navigation', () => ({ useSearchParams: () => new URLSearchParams(params.q), useRouter: () => ({ replace: vi.fn(), refresh: vi.fn(), push: vi.fn() }), usePathname: () => '/actions' }))
vi.mock('next/link', () => ({ default: ({ children }: { children: React.ReactNode }) => <a>{children}</a> }))

const vide = { items: [], pagination: { page: 1, taille: 50, total: 0, pages: 1 }, synthese: { total: 0, faits: 0, enCours: 0, aFaire: 0, enRetard: 0, tauxAvancement: 0, orphelines: 0 }, valeurs: { origine: [], porteur: [], priorite: [], statut: [] }, axes: [] }
const json = (b: unknown) => Promise.resolve({ ok: true, status: 200, json: async () => b } as Response)

describe('Mes actions vide (C5)', () => {
  beforeEach(() => { vi.stubGlobal('fetch', vi.fn((url: string) => json(url.startsWith('/api/actions') ? vide : {}))) })

  it('?mine=1 sans action attribuée : message dédié, ni KPI ni filtres', async () => {
    params.q = 'mine=1'
    render(<PlansActionsView />)
    expect(await screen.findByText(fr.plansActions.mesActions.aucuneAttribuee)).toBeTruthy()
    expect(screen.queryByText(fr.plansActions.empty)).toBeNull()
    expect(screen.queryByText(fr.plansActions.kpiTotal)).toBeNull()
    expect(screen.queryByText(fr.plansActions.filterOrigine)).toBeNull()
    // La bascule Toutes / Mes actions reste disponible.
    expect(screen.getByRole('button', { name: fr.plansActions.mesActions.toutes })).toBeTruthy()
  })
  it('vue « Toutes » sans aucune action : message générique, pas de filtres', async () => {
    params.q = ''
    render(<PlansActionsView />)
    expect(await screen.findByText(fr.plansActions.aucuneAction)).toBeTruthy()
    expect(screen.queryByText(fr.plansActions.filterOrigine)).toBeNull()
  })
})

describe('Plan d’action : premier affichage stable', () => {
  it('n’affiche ni compteurs ni filtres avant la réponse, puis l’illustration si le plan est vide', async () => {
    params.q = ''
    let repondre: (r: Response) => void = () => {}
    vi.stubGlobal('fetch', vi.fn((url: string) => url.startsWith('/api/actions') ? new Promise<Response>(r => { repondre = r }) : json({})))
    const { container } = render(<PlansActionsView />)
    expect(screen.getByText(fr.pagination.chargement)).toBeTruthy()
    expect(screen.queryByText(fr.plansActions.kpiTotal)).toBeNull()
    expect(screen.queryByText(fr.plansActions.filterOrigine)).toBeNull()
    repondre(await json(vide))
    expect(await screen.findByText(fr.plansActions.aucuneAction)).toBeTruthy()
    expect(screen.queryByText(fr.pagination.chargement)).toBeNull()
    expect(container.querySelector('[data-illustration="V7"]')).not.toBeNull()
  })
})

describe('File MCP vide (C6)', () => {
  let reponse: unknown[] = []
  beforeEach(() => { reponse = []; vi.stubGlobal('fetch', vi.fn(() => json({ proposals: reponse }))) })

  it('file vide par défaut : « en attente » est explicite, seul le filtre de statut reste', async () => {
    render(<McpProposalsQueue />)
    expect(await screen.findByText(fr.mcpProposals.empty)).toBeTruthy()
    const statut = screen.getByLabelText(fr.mcpProposals.filtreStatut) as HTMLSelectElement
    expect(statut.options[statut.selectedIndex].textContent).toBe(fr.mcpProposals.statutEnAttente)
    expect([...statut.options].map(o => o.textContent)).not.toContain(fr.mcpProposals.tous)
    expect(screen.queryByLabelText(fr.mcpProposals.filtreNature)).toBeNull()
    expect(screen.queryByLabelText(fr.mcpProposals.filtreType)).toBeNull()
  })
  it('premier chargement : seul le statut s’affiche, les autres filtres n’apparaissent qu’avec des propositions', async () => {
    vi.stubGlobal('fetch', vi.fn(() => new Promise<Response>(() => {})))
    render(<McpProposalsQueue />)
    expect(screen.getByLabelText(fr.mcpProposals.filtreStatut)).toBeTruthy()
    expect(screen.queryByLabelText(fr.mcpProposals.filtreNature)).toBeNull()
  })
  it('statut « Acceptée » sans résultat : le message nomme ce statut, pas « en attente »', async () => {
    render(<McpProposalsQueue />)
    await screen.findByText(fr.mcpProposals.empty)
    fireEvent.change(screen.getByLabelText(fr.mcpProposals.filtreStatut), { target: { value: 'ACCEPTEE' } })
    await waitFor(() => expect(screen.getByText(fr.mcpProposals.emptyStatut.replace('{statut}', fr.mcpProposals.statutAcceptee))).toBeTruthy())
    expect(screen.queryByText(fr.mcpProposals.empty)).toBeNull()
  })
})
