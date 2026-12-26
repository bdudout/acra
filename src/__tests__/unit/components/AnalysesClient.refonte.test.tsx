// Refonte 2026-12 (vues 04, 81) : mêmes actions qu'avant (keep), mêmes conditions d'affichage ; statuts et niveaux traduits ;
// menu d'export utilisable au clavier et au toucher ; filtres sur demande sur téléphone.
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
import { classerRisque } from '@/lib/risk-scale'
import AnalysesClient from '@/components/AnalysesClient'

const analyse = (o: Record<string, unknown> = {}) => ({
  id: 'a1', nom: 'Banque en ligne', statut: 'EN_COURS', approuveLe: null, organisation: 'StarBank', secteur: 'Banque', tags: ['prioritaire'], atelierCourant: 2, isSocle: false, socle: null,
  createdAt: '2026-10-01', updatedAt: '2026-10-02', _count: { sourcesRisque: 4, scenariosStrategiques: 3, risques: 5, mesures: 0 },
  riskSummary: { maxRisk: 12, pire: classerRisque({ score: 12 }), critiques: 1, reduire: 4, p1AFaire: 2 }, ...o,
})
const fetchMock = vi.fn()
const servir = (...analyses: unknown[]) => fetchMock.mockResolvedValue({ ok: true, json: async () => ({ analyses, pagination: { page: 1, taille: 50, total: analyses.length, pages: 1 }, synthese: { total: analyses.length, tags: ['prioritaire'], termineesSansApprobation: 0 } }) })
beforeEach(() => { routeur.push.mockReset(); routeur.replace.mockReset(); params.courant = new URLSearchParams(); localStorage.clear(); fetchMock.mockReset(); vi.stubGlobal('fetch', fetchMock) })
const carte = async (nom = 'Banque en ligne') => (await screen.findByText(nom)).closest('.card') as HTMLElement

describe('liste des analyses — actions conservées', () => {
  it('importer, flash, nouvelle analyse, recherche, statuts, tag, vues, pagination', async () => {
    servir(analyse()); render(<AnalysesClient canCreate />)
    await carte()
    expect(screen.getByRole('button', { name: fr.analyses.importMenu.trigger })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: fr.analyses.expressBtn })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: new RegExp(fr.dashboard.newAnalysis) })).toBeInTheDocument()
    expect(screen.getByRole('textbox', { name: fr.analyses.searchPh })).toBeInTheDocument()
    for (const f of [fr.analyses.filterAll, fr.analyses.filterActive, fr.analyses.filterSubmitted, fr.analyses.filterApproved]) expect(screen.getByRole('button', { name: f })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: fr.analyses.filterAll })).toHaveAttribute('aria-pressed', 'true')
    expect(screen.getByRole('combobox', { name: fr.analyses.tagFilterLabel })).toBeInTheDocument()
    expect(screen.getByRole('group', { name: fr.vueListe.label })).toBeInTheDocument()
    expect(screen.getByRole('navigation', { name: fr.pagination.navigation })).toBeInTheDocument()
  })
  it('sans droit de création : pas de « Nouvelle analyse », le reste inchangé', async () => {
    servir(analyse()); render(<AnalysesClient canCreate={false} />)
    await carte()
    expect(screen.queryByRole('button', { name: new RegExp(fr.dashboard.newAnalysis) })).toBeNull()
    expect(screen.getByRole('button', { name: fr.analyses.importMenu.trigger })).toBeInTheDocument()
  })
  it('exporter : les six formats, au clavier, sans ouvrir la fiche', async () => {
    servir(analyse()); render(<AnalysesClient />)
    const c = await carte()
    within(c).getByRole('button', { name: fr.analyses.exportBtn }).focus()
    await userEvent.keyboard('{Enter}')
    const formats = screen.getAllByRole('menuitem').map(e => [e.textContent, e.getAttribute('href'), e.hasAttribute('download')])
    expect(formats).toEqual([
      ['PDF', '/api/export/a1?format=pdf&lang=fr', true], ['Word', '/api/export/a1?format=docx&lang=fr', true], ['PowerPoint', '/api/export/a1?format=pptx&lang=fr', true],
      ['Excel', '/api/export/a1?format=xlsx', false], ['CSV', '/api/export/a1?format=csv', false], ['JSON', '/api/export/a1?format=json', false],
    ])
    expect(routeur.push).not.toHaveBeenCalled()
  })
  it('ouvrir, supprimer (avec confirmation), tag cliquable, liens de niveau et de mesures', async () => {
    servir(analyse()); render(<AnalysesClient />)
    const c = await carte()
    expect(within(c).getByRole('link', { name: fr.analyses.openBtn })).toHaveAttribute('href', '/analyses/a1')
    expect(within(c).getByRole('link', { name: '1 risque de niveau Critique' })).toHaveAttribute('href', '/risques?niveau=critique')
    expect(within(c).getByRole('link', { name: `4 ${fr.analyses.risks} ${fr.analyses.toReduce}` })).toHaveAttribute('href', '/risques')
    expect(within(c).getByRole('link', { name: `2 ${fr.analyses.p1ToDo}` })).toHaveAttribute('href', '/actions?priorite=1')
    await userEvent.click(within(c).getByRole('button', { name: 'prioritaire' }))
    expect(routeur.replace).toHaveBeenCalledWith('/analyses?tag=prioritaire', { scroll: false })
    await userEvent.click(within(c).getByRole('button', { name: fr.a11y.deleteAnalysis }))
    expect(await screen.findByRole('dialog')).toHaveTextContent(fr.deleteDialog.analyseTitre)
    expect(routeur.push).not.toHaveBeenCalled()
  })
})

describe('liste des analyses — libellés', () => {
  it('statut rejeté ou archivé : jamais le code brut', async () => {
    servir(analyse({ statut: 'REJETE' }), analyse({ id: 'a2', nom: 'Ancienne', statut: 'ARCHIVE' })); render(<AnalysesClient />)
    expect(within(await carte()).getByText(fr.statusLabels.REJETE)).toBeInTheDocument()
    expect(within(await carte('Ancienne')).getByText(fr.statusLabels.ARCHIVE)).toBeInTheDocument()
    expect(screen.queryByText(/REJETE|ARCHIVE/)).toBeNull()
  })
  it('niveau majeur / modéré et analyse socle : libellés traduits', async () => {
    servir(analyse({ isSocle: true, riskSummary: { maxRisk: 9, pire: classerRisque({ score: 9 }), critiques: 0, reduire: 0, p1AFaire: 0 } }), analyse({ id: 'a2', nom: 'Autre', riskSummary: { maxRisk: 5, pire: classerRisque({ score: 5 }), critiques: 0, reduire: 0, p1AFaire: 0 } }))
    render(<AnalysesClient />)
    const c = await carte()
    expect(within(c).getByRole('link', { name: 'Majeur (9)' })).toHaveAttribute('href', '/risques?niveau=eleve')
    expect(within(c).getByText(fr.a11y.baselineAnalysis)).toBeInTheDocument()
    expect(within(await carte('Autre')).getByRole('link', { name: 'Modéré (5)' })).toHaveAttribute('href', '/risques?niveau=modere')
  })
})

describe('liste des analyses — filtres sur téléphone', () => {
  it('« Filtres » annonce son état et le nombre de filtres actifs ; les filtres restent montés', async () => {
    params.courant = new URLSearchParams('filter=approuve&tag=prioritaire')
    servir(analyse()); render(<AnalysesClient />)
    await carte()
    const b = screen.getByRole('button', { name: `${fr.filtres.title} (2)` })
    expect(b).toHaveAttribute('aria-expanded', 'false')
    const panneau = document.getElementById(b.getAttribute('aria-controls')!)!
    expect(panneau).toHaveClass('max-sm:hidden')
    expect(within(panneau).getByRole('button', { name: fr.analyses.filterApproved })).toBeInTheDocument()
    await userEvent.click(b)
    expect(b).toHaveAttribute('aria-expanded', 'true')
    expect(panneau).not.toHaveClass('max-sm:hidden')
  })
})
