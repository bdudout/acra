// Fusion VISUELLE « Approuvée » / « Terminée » (2026-12-18) : un seul badge « Approuvée » pour APPROUVE et
// TERMINE approuvée (mention discrète « clôturée » pour la seconde), filtre « Approuvées » à la place de
// « Terminées », et filtre « Terminées sans approbation » proposé seulement s'il en existe.
import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { fr } from '@/lib/i18n/fr'

vi.mock('@/lib/i18n/context', async () => {
  const { fr } = await import('@/lib/i18n/fr')
  return { useTranslation: () => ({ t: fr, locale: 'fr' }) }
})
const routeur = vi.hoisted(() => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }))
const params = vi.hoisted(() => ({ courant: new URLSearchParams() }))
vi.mock('next/navigation', () => ({ useRouter: () => routeur, useSearchParams: () => params.courant, usePathname: () => '/analyses' }))
import AnalysesClient from '@/components/AnalysesClient'

const analyse = (id: string, statut: string, approuveLe: string | null = null) => ({
  id, nom: `Analyse ${id}`, statut, approuveLe, organisation: null, secteur: null, tags: [], atelierCourant: 5,
  createdAt: '2026-10-01', updatedAt: '2026-10-02', _count: { sourcesRisque: 0, scenariosStrategiques: 0, risques: 0, mesures: 0 },
  riskSummary: { maxRisk: 0, critiques: 0, reduire: 0, p1AFaire: 0 },
})
function liste(analyses: unknown[], termineesSansApprobation = 0) {
  return { ok: true, json: async () => ({ analyses, pagination: { page: 1, taille: 50, total: analyses.length, pages: 1 }, synthese: { total: analyses.length, tags: [], termineesSansApprobation } }) }
}
const fetchMock = vi.fn()
beforeEach(() => { routeur.replace.mockReset(); params.courant = new URLSearchParams(); localStorage.clear(); fetchMock.mockReset(); vi.stubGlobal('fetch', fetchMock) })

const carte = async (nom: string) => (await screen.findByText(nom)).closest('.card') as HTMLElement

describe('AnalysesClient — badge de statut fusionné', () => {
  it('APPROUVE et TERMINE approuvée : même badge « Approuvée » ; mention « clôturée » pour la TERMINE seulement', async () => {
    fetchMock.mockResolvedValue(liste([analyse('A', 'APPROUVE', '2026-12-01'), analyse('B', 'TERMINE', '2026-12-02')]))
    render(<AnalysesClient />)
    const a = await carte('Analyse A')
    const b = await carte('Analyse B')
    expect(within(a).getByText(fr.statut.APPROUVE)).toBeInTheDocument()
    expect(within(b).getByText(fr.statut.APPROUVE)).toBeInTheDocument()
    expect(within(b).queryByText(fr.analyses.doneStatus)).toBeNull()
    expect(within(b).getByText(fr.analyses.closedNote)).toBeInTheDocument()
    expect(within(a).queryByText(fr.analyses.closedNote)).toBeNull()
  })
  it('analyse approuvée : pas de « Atelier n/5 » trompeur, barre à 100 % (rejeu 17)', async () => {
    fetchMock.mockResolvedValue(liste([{ ...analyse('A', 'APPROUVE', '2026-12-01'), atelierCourant: 1 }, { ...analyse('B', 'EN_COURS'), atelierCourant: 2 }]))
    render(<AnalysesClient />)
    const a = await carte('Analyse A')
    const b = await carte('Analyse B')
    expect(within(a).queryByText(/\/5/)).toBeNull()
    expect((a.querySelector('.bg-ebios-500') as HTMLElement).style.width).toBe('100%')
    expect(within(b).getByText(/2\/5/)).toBeInTheDocument()
  })

  it('TERMINE jamais approuvée (ancienne fin d’atelier) : garde « Terminée »', async () => {
    fetchMock.mockResolvedValue(liste([analyse('C', 'TERMINE')], 1))
    render(<AnalysesClient />)
    const c = await carte('Analyse C')
    expect(within(c).getByText(fr.analyses.doneStatus)).toBeInTheDocument()
    expect(within(c).queryByText(fr.statut.APPROUVE)).toBeNull()
  })
  it('vue liste : libellé « Approuvée » pour une TERMINE approuvée', async () => {
    localStorage.setItem('acra-vue-analyses', 'liste')
    fetchMock.mockResolvedValue(liste([analyse('B', 'TERMINE', '2026-12-02')]))
    render(<AnalysesClient />)
    const ligne = (await screen.findByText('Analyse B')).closest('tr') as HTMLElement
    expect(within(ligne).getByText(fr.statusLabels.APPROUVE)).toBeInTheDocument()
  })
})

describe('AnalysesClient — filtres', () => {
  it('« Approuvées » remplace « Terminées » et filtre sur `approuve`', async () => {
    fetchMock.mockResolvedValue(liste([analyse('A', 'APPROUVE', '2026-12-01')]))
    render(<AnalysesClient />)
    await screen.findByText('Analyse A')
    expect(screen.queryByRole('button', { name: 'Terminées' })).toBeNull()
    await userEvent.click(screen.getByRole('button', { name: fr.analyses.filterApproved }))
    expect(routeur.replace).toHaveBeenCalledWith('/analyses?filter=approuve', { scroll: false })
  })
  it('« Terminées sans approbation » : absent sans TERMINE jamais approuvée, proposé sinon (filtre `termine`)', async () => {
    fetchMock.mockResolvedValue(liste([analyse('A', 'APPROUVE', '2026-12-01')], 0))
    const { unmount } = render(<AnalysesClient />)
    await screen.findByText('Analyse A')
    expect(screen.queryByRole('button', { name: fr.analyses.filterDoneUnapproved })).toBeNull()
    unmount()
    fetchMock.mockResolvedValue(liste([analyse('C', 'TERMINE')], 1))
    render(<AnalysesClient />)
    await screen.findByText('Analyse C')
    await userEvent.click(screen.getByRole('button', { name: fr.analyses.filterDoneUnapproved }))
    expect(routeur.replace).toHaveBeenCalledWith('/analyses?filter=termine', { scroll: false })
  })
  it('lien profond `?filter=termine` : le bouton reste affiché et actif même sans compteur', async () => {
    params.courant = new URLSearchParams('filter=termine')
    fetchMock.mockResolvedValue(liste([], 0))
    render(<AnalysesClient />)
    expect(await screen.findByRole('button', { name: fr.analyses.filterDoneUnapproved })).toBeInTheDocument()
  })
})
