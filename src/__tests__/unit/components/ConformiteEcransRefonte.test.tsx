// Refonte 2026-12 (vues 22, 67, 25) : mêmes actions qu'avant (keep), mêmes conditions d'affichage ; trois taux sur une
// échelle commune ; liste des contrôles sans défilement imbriqué ; évaluations de maturité repliées par domaine sans rien perdre.
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { fr } from '@/lib/i18n/fr'

vi.mock('@/lib/i18n/context', async () => {
  const { fr } = await import('@/lib/i18n/fr')
  return { useTranslation: () => ({ t: fr, locale: 'fr' }) }
})
const push = vi.fn()
vi.mock('next/navigation', () => ({ useSearchParams: () => new URLSearchParams(), useRouter: () => ({ push, refresh: vi.fn() }), usePathname: () => '/conformite/socle' }))
import ConformiteGauges from '@/components/ConformiteGauges'
import ConformiteTrendTabs from '@/components/ConformiteTrendTabs'
import ConformiteTrendChart from '@/components/ConformiteTrendChart'
import ConformiteHeatmap from '@/components/ConformiteHeatmap'
import ConformiteGrid from '@/components/ConformiteGrid'
import OrgConformiteEditor from '@/components/OrgConformiteEditor'
import MaturityDashboard from '@/components/MaturityDashboard'
import { maturityStats, MATURITY_LEVELS } from '@/lib/maturity'

const g = fr.conformiteGlobal
const ok = (b: unknown) => Promise.resolve({ ok: true, status: 200, json: async () => b } as Response)
const fetchMock = vi.fn()
beforeEach(() => { push.mockReset(); fetchMock.mockReset(); fetchMock.mockImplementation(() => ok({})); vi.stubGlobal('fetch', fetchMock); window.location.hash = '' })

describe('22 — conformité', () => {
  const labels = {
    actuelle: g.gaugeActuelle, actuelleHint: g.gaugeActuelleHint, avecDerog: g.gaugeDerog, avecDerogHint: g.gaugeDerogHint, cible: g.gaugeCible, cibleHint: g.gaugeCibleHint,
    legendConforme: g.legendConforme, legendDeroge: g.legendDeroge, legendAccept: g.legendAccept, legendPlan: g.legendPlan, legendPartiel: g.legendPartiel2, legendReste: g.legendReste,
  }
  it('trois taux calculés comme avant, sur une même échelle, avec définition et légende', () => {
    render(<ConformiteGauges conforme={50} pertinents={100} couvDerog={5} couvAccept={3} couvPlan={20} partiel={10} labels={labels} />)
    const taux = [[g.gaugeActuelle, 50], [g.gaugeDerog, 58], [g.gaugeCible, 75]] as const
    for (const [nom, n] of taux) expect(screen.getByRole('img', { name: `${nom} ${n}%` })).toBeInTheDocument()
    for (const texte of [g.gaugeActuelleHint, g.gaugeDerogHint, g.gaugeCibleHint, g.legendConforme, g.legendPlan, g.legendDeroge, g.legendAccept, g.legendPartiel2, g.legendReste]) expect(screen.getByText(texte)).toBeInTheDocument()
    // Largeurs proportionnelles aux parts : la barre « Actuelle » montre 50 % de conformes puis 10 % de partiels.
    const parts = [...screen.getByRole('img', { name: `${g.gaugeActuelle} 50%` }).children].map(e => (e as HTMLElement).style.width)
    expect(parts).toEqual(['50%', '10%'])
  })
  it('sans contrôle pertinent : 0 %, aucune barre', () => {
    render(<ConformiteGauges conforme={0} pertinents={0} couvDerog={0} couvAccept={0} couvPlan={0} partiel={0} labels={labels} />)
    expect(screen.getByRole('img', { name: `${g.gaugeActuelle} 0%` }).children).toHaveLength(0)
  })
  const gran = { month: 'Mois', quarter: 'Trimestre', semester: 'Semestre', hint: 'aide' }
  const points = [{ date: '2025-02-01', taux: 20 }, { date: '2026-06-01', taux: 40 }] as never
  it('onglets de référentiel et périodes : choix annoncé', () => {
    render(<ConformiteTrendTabs locale="fr" title="Tendance" granLabels={gran} series={[{ key: 'g', label: 'Global', points }, { key: 'd', label: 'DORA', points }]} />)
    expect(screen.getByRole('button', { name: 'Global' })).toHaveAttribute('aria-pressed', 'true')
    fireEvent.click(screen.getByRole('button', { name: 'DORA' }))
    expect(screen.getByRole('button', { name: 'DORA' })).toHaveAttribute('aria-pressed', 'true')
    fireEvent.click(screen.getByRole('button', { name: 'Trimestre' }))
    expect(screen.getByRole('button', { name: 'Trimestre' })).toHaveAttribute('aria-pressed', 'true')
  })
  it('déplier une année passée au clavier', () => {
    render(<ConformiteTrendChart locale="fr" granLabels={gran} now={new Date(2026, 6, 1)} points={[{ id: 'a', label: null, createdAt: '2025-02-01', taux: 20 }, { id: 'b', label: null, createdAt: '2026-06-01', taux: 40 }]} />)
    const annee = screen.getByRole('button', { name: /2025/ })
    expect(annee).toHaveAttribute('aria-expanded', 'false')
    fireEvent.keyDown(annee, { key: 'Enter' })
    expect(screen.getByRole('button', { name: /2025/ })).toHaveAttribute('aria-expanded', 'true')
  })
  const carte = { rows: [{ orgId: 'o1', nom: 'StarBank', depth: 0, cells: { ISO: { taux: 68, orgCount: 1, evalues: 93, total: 93 } } }], refs: [{ id: 'ISO', nom: 'ISO/IEC 27001' }], orgCol: 'Organisation', emptyLabel: 'vide', hrefFor: () => '/csv', pdfHrefFor: () => '/pdf', pptxHrefFor: () => '/pptx' }
  it('case : ouvre le socle ; exports nommés par format, référentiel et organisation', () => {
    render(<ConformiteHeatmap {...carte} viewHrefFor={() => '/conformite/socle?ref=ISO'} exportAria="SoA {ref} de {org} ({format})" />)
    expect(screen.getByRole('link', { name: /68%/ })).toHaveAttribute('href', '/conformite/socle?ref=ISO')
    for (const [f, h] of [['CSV', '/csv'], ['PDF', '/pdf'], ['PPTX', '/pptx']]) expect(screen.getByRole('link', { name: `SoA ISO/IEC 27001 de StarBank (${f})` })).toHaveAttribute('href', h)
  })
  it('vide : invitation seulement avec le droit de gérer', () => {
    const { rerender } = render(<ConformiteHeatmap {...carte} rows={[]} emptyCta="Ajouter un socle" />)
    expect(screen.queryByRole('link')).toBeNull()
    rerender(<ConformiteHeatmap {...carte} rows={[]} emptyCta="Ajouter un socle" emptyHref="/conformite/socle" />)
    expect(screen.getByRole('link', { name: /Ajouter un socle/ })).toHaveAttribute('href', '/conformite/socle')
  })
})

describe('67 — socle', () => {
  const c = fr.conformiteSocle
  const controles = [{ ref: '5.1', nom: 'Politiques de sécurité de l’information' }, { ref: '5.3', nom: 'Séparation des tâches' }]
  const servir = (entries: unknown[], o: { analyses?: unknown[]; suivis?: unknown[]; traitements?: unknown[] } = {}) => fetchMock.mockImplementation((url: string) => {
    if (url.includes('/conformite/import')) return ok({ analyses: o.analyses ?? [] })
    if (url.includes('/conformite/suivis')) return ok({ suivis: o.suivis ?? [] })
    if (url.includes('/conformite/traitements')) return ok({ traitements: o.traitements ?? [] })
    if (url.includes('/referentiels/exigences')) return ok({ exigences: controles })
    if (url.includes('/conformite?')) return ok({ entries, current: null, snapshots: [] })
    return ok({})
  })
  const props = { orgId: 'o1', orgNom: 'StarBank', referentiels: [{ code: 'ISO27001', nom: 'ISO/IEC 27001 (2022)' }], initialRef: 'ISO27001' }
  const plan = { id: 't1', type: 'PLAN_ACTION', intitule: 'Formaliser', refs: ['5.3'], statut: 'EN_COURS', responsable: 'RSSI', echeance: null, niveauRisqueMaintenu: false, niveauRisque: null }

  it('actions conservées : référentiel, figer, périmètres, compteurs, recherche, quatre états, commentaire, traitements, historique', async () => {
    servir([{ ref: '5.3', statut: 'non_conforme', commentaire: 'À formaliser' }], { suivis: [{ entite: 'Paris', nom: 'Paris', taux: 40 }], traitements: [plan] })
    render(<OrgConformiteEditor {...props} multiSuivi avant={<a href="/conformite">Retour</a>} note={<p>Note d’aide</p>} />)
    await screen.findByText('Séparation des tâches')
    expect(screen.getByRole('heading', { level: 1, name: c.title })).toBeInTheDocument()
    expect(screen.getByRole('combobox', { name: c.referentiel })).toHaveDisplayValue('ISO/IEC 27001 (2022)')
    expect(screen.getByRole('button', { name: c.snapshot })).toBeEnabled()
    expect(screen.getByRole('combobox', { name: c.suiviLabel })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: c.suiviAdd })).toBeInTheDocument()
    expect(screen.getByText('1/2')).toBeInTheDocument()
    expect(screen.getByRole('textbox', { name: fr.conformite.searchPh })).toBeInTheDocument()
    const ligne = within(document.getElementById('ctrl-5.3')!)
    for (const s of ['conforme', 'partiel', 'non_conforme', 'na'] as const) expect(ligne.getByRole('button', { name: fr.conformite.statuts[s] })).toHaveAttribute('aria-pressed', String(s === 'non_conforme'))
    expect(ligne.getByDisplayValue('À formaliser')).toBeInTheDocument()
    for (const tr of ['plan_action', 'derogation'] as const) expect(ligne.getByRole('button', { name: (fr.conformite.traitements as Record<string, string>)[tr] })).toBeInTheDocument()
    expect(await screen.findByRole('button', { name: fr.conformite.registreTitre })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: new RegExp(fr.dashboard.conformiteHistoryToggle) })).toBeInTheDocument()
    // L'aide vient après le titre, jamais avant.
    expect(screen.getByRole('heading', { level: 1 }).compareDocumentPosition(screen.getByText('Note d’aide')) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
  })
  it('« Arrêter le suivi » : à part de « Figer », même condition (au moins un contrôle évalué) et même confirmation', async () => {
    servir([{ ref: '5.1', statut: 'conforme' }])
    const conf = vi.spyOn(window, 'confirm').mockReturnValue(true)
    render(<OrgConformiteEditor {...props} />)
    fireEvent.click(await screen.findByRole('button', { name: fr.nav.plusActions }))
    fireEvent.click(screen.getByRole('menuitem', { name: c.stopBtn }))
    expect(conf).toHaveBeenCalled()
    await waitFor(() => expect(fetchMock.mock.calls.some(x => x[1]?.method === 'DELETE')).toBe(true))
    conf.mockRestore()
  })
  it('suivi vide : pas d’arrêt possible, figer inactif, reprise d’une analyse proposée', async () => {
    servir([], { analyses: [{ id: 'a1', nom: 'Banque', count: 12 }] })
    render(<OrgConformiteEditor {...props} />)
    expect(await screen.findByRole('button', { name: c.importBtn })).toBeDisabled()
    expect(screen.queryByRole('button', { name: fr.nav.plusActions })).toBeNull()
    expect(screen.getByRole('button', { name: c.snapshot })).toBeDisabled()
  })
  it('référentiel imposé par l’adresse : pas de sélecteur', async () => {
    servir([])
    render(<OrgConformiteEditor {...props} lockRef />)
    await screen.findByText('Séparation des tâches')
    expect(screen.queryByRole('combobox', { name: c.referentiel })).toBeNull()
    expect(screen.getByText('ISO/IEC 27001 (2022)')).toBeInTheDocument()
  })
  it('recherche sans résultat : ne casse pas quand les contrôles n’ont pas de description', async () => {
    servir([])
    render(<OrgConformiteEditor {...props} />)
    await screen.findByText('Séparation des tâches')
    fireEvent.change(screen.getByRole('textbox', { name: fr.conformite.searchPh }), { target: { value: 'tâches' } })
    expect(screen.queryByText(/Politiques de sécurité/)).toBeNull()
    expect(screen.getByText('Séparation des tâches')).toBeInTheDocument()
  })
  it('grille : défilement interne gardé par défaut (atelier 1), retiré en pleine hauteur', () => {
    const p = { controles: controles as never, entries: [], onChange: vi.fn() }
    const { container, rerender } = render(<ConformiteGrid {...p} />)
    expect(container.querySelector('.overflow-y-auto')).not.toBeNull()
    rerender(<ConformiteGrid {...p} pleineHauteur />)
    expect(container.querySelector('.overflow-y-auto')).toBeNull()
  })
})

describe('25 — maturité', () => {
  const m = fr.maturite
  const items = [
    { ref: 'A1', nom: 'Gouvernance', description: 'Desc A1', categorie: 'A' },
    { ref: 'A2', nom: 'Gestion des risques', description: 'Desc A2', categorie: 'A' },
    { ref: 'B1', nom: 'Protection', description: 'Desc B1', categorie: 'B' },
  ]
  const scale = MATURITY_LEVELS.map(n => ({ niveau: n, libelle: `Niv${n}`, definition: `Déf ${n}` }))
  const rendre = (canManage = true, referentiel = 'NIST_CSF') => {
    const maturites = { A1: { actuel: 1, responsable: 'RSSI', commentaire: 'Preuve A1', updatedAt: '2026-10-01T10:00:00.000Z' }, A2: { actuel: 3 }, B1: { actuel: 2, cible: 4 } }
    return render(<MaturityDashboard canManage={canManage} scale={scale} referentiels={[{ code: referentiel, nom: referentiel }]}
      profile={{ referentiel, conformiteId: 'c1', items, categories: { A: 'Domaine A', B: 'Domaine B' }, maturites, maturiteCible: 3, conformite: { A1: 'partiel' }, actions: { A1: { total: 2, open: 1, overdue: 1 } }, updatedAt: null, stats: maturityStats(items, maturites, 3) }} />)
  }
  const domaine = (nom: string) => screen.getByRole('button', { name: nom })

  it('domaines repliés avec l’écart visible ; toutes les exigences restent montées et complètes', () => {
    rendre()
    expect(domaine('Domaine A')).toHaveAttribute('aria-expanded', 'false')
    expect(domaine('Domaine B')).toHaveAttribute('aria-expanded', 'false')
    const section = domaine('Domaine A').closest('section')!
    expect(section.querySelector('div')!.textContent).toMatch(/2 → 3/)
    fireEvent.click(domaine('Domaine A'))
    const a1 = within(document.getElementById('mat-A1')!)
    for (const x of ['A1', 'Gouvernance', 'Desc A1', fr.conformite.statuts.partiel, '▼ 1 → 3', m.linkedActions.replace('{open}', '1').replace('{overdue}', '1')]) expect(a1.getByText(x)).toBeInTheDocument()
    expect(a1.getByText(new RegExp(m.lastChange))).toHaveTextContent('01/10/2026')
    for (const champ of [m.current, m.target, m.owner, m.justification]) { expect(a1.getByLabelText(`A1 ${champ}`)).toBeEnabled(); expect(a1.getByText(champ)).toBeInTheDocument() }
    expect(a1.getByRole('button', { name: m.createAction })).toBeInTheDocument()
    for (const i of items) expect(document.getElementById(`mat-${i.ref}`)).not.toBeNull()
  })
  it('saisie conservée au repli, puis enregistrée', async () => {
    rendre()
    fireEvent.click(domaine('Domaine B'))
    fireEvent.change(screen.getByLabelText(`B1 ${m.justification}`), { target: { value: 'Audit 2026' } })
    fireEvent.click(domaine('Domaine B')); fireEvent.click(domaine('Domaine B'))
    expect(screen.getByLabelText(`B1 ${m.justification}`)).toHaveValue('Audit 2026')
    expect(screen.getByText(m.unsaved)).toBeInTheDocument()
    fireEvent.click(domaine('Domaine B'))
    fireEvent.click(screen.getByRole('button', { name: m.save }))
    await waitFor(() => expect(fetchMock).toHaveBeenCalled())
    expect(JSON.parse(fetchMock.mock.calls[0][1].body).maturites).toEqual({ B1: { actuel: 2, cible: 4, commentaire: 'Audit 2026' } })
  })
  it('suivre un écart ouvre son domaine', () => {
    rendre()
    const ecarts = within(screen.getByRole('list', { name: m.topGaps }))
    act(() => { fireEvent.click(ecarts.getByRole('link', { name: /B1/ })) })
    expect(domaine('Domaine B')).toHaveAttribute('aria-expanded', 'true')
    expect(domaine('Domaine A')).toHaveAttribute('aria-expanded', 'false')
  })
  it('« Créer une action » depuis les écarts : la réponse s’affiche sur place, même domaine replié', async () => {
    fetchMock.mockImplementation(() => ok({ id: 'x' }))
    rendre()
    const ecarts = within(screen.getByRole('list', { name: m.topGaps }))
    fireEvent.click(ecarts.getAllByRole('button', { name: m.createAction })[0])
    expect(await ecarts.findByText(m.actionCreated)).toBeVisible()
  })
  it('haut de page : guide, référentiel, cible, échelle, export, note d’appétence, indicateurs, mention officielle', () => {
    rendre(true, 'NCSC_CAF')
    for (const x of [m.rasRad, m.cafTargetNote]) expect(screen.getByText(x, { exact: false })).toBeInTheDocument()
    for (const x of [m.stats.averageCurrent, m.stats.averageTarget, m.stats.belowTarget, m.stats.assessed, m.stats.lastReview]) expect(screen.getByText(x)).toBeInTheDocument()
    expect(screen.getByRole('link', { name: m.scaleLink })).toHaveAttribute('href', '/configuration#maturite-echelle')
    expect(screen.getByRole('link', { name: m.exportCsv })).toBeInTheDocument()
    expect(screen.getByRole('combobox', { name: m.globalTarget })).toBeEnabled()
    expect(screen.getByText(new RegExp(m.disclaimer.slice(0, 20)))).toHaveTextContent(m.officialText)
  })
  it('lecture seule : aucune écriture possible, contenu lisible', () => {
    rendre(false)
    fireEvent.click(domaine('Domaine A'))
    expect(screen.queryByRole('button', { name: m.createAction })).toBeNull()
    expect(screen.queryByRole('button', { name: m.save })).toBeNull()
    expect(screen.getByText('RSSI — Preuve A1')).toBeInTheDocument()
    expect(screen.getByText(m.readOnly)).toBeInTheDocument()
    expect(screen.getByRole('combobox', { name: m.globalTarget })).toBeDisabled()
  })
})
