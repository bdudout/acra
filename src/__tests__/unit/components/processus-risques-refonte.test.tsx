// Refonte visuelle, vues 12 (risques des analyses), 15 (processus) et 69 (processus de cartographie).
import { classerRisque } from '@/lib/risk-scale'
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import ProcessusManager from '@/components/ProcessusManager'
import ProcessusCartoView from '@/components/ProcessusCartoView'
import RisquesClient, { type RisqueRow } from '@/components/RisquesClient'
import { fr } from '@/lib/i18n/fr'
import { en } from '@/lib/i18n/en'
import { de } from '@/lib/i18n/de'
import { es } from '@/lib/i18n/es'
import { it as italien } from '@/lib/i18n/it'

vi.mock('@/lib/i18n/context', async () => {
  const { fr } = await import('@/lib/i18n/fr')
  return { useTranslation: () => ({ t: fr, locale: 'fr' }) }
})
vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: vi.fn() }) }))

const p = fr.processus
const processus = (id: string, nom: string, o: Record<string, unknown> = {}) => ({
  id, nom, parentId: null, description: null, proprietaire: 'Direction Paiements', criticite: 4, criticiteDora: 'CRITIQUE',
  rtoMinutes: 120, rpoMinutes: 15, toleranceImpactMinutes: 240, ordre: 0, actif: true, statutQualite: 'BROUILLON', ...o,
})
let liste: unknown[] = []
const fetchMock = vi.fn()
beforeEach(() => {
  liste = [processus('p1', 'Paiements'), processus('p2', 'Virements', { parentId: 'p1' })]
  fetchMock.mockReset()
  fetchMock.mockImplementation(() => Promise.resolve({ ok: true, status: 200, json: async () => ({ processus: liste }) }))
  vi.stubGlobal('fetch', fetchMock)
  vi.stubGlobal('confirm', () => true)
})

describe('Processus (15)', () => {
  it('administrateur : liste d’abord, formulaire à la demande avec libellés visibles, saisie envoyée', async () => {
    render(<ProcessusManager canEdit />)
    await screen.findByText('Paiements')
    expect(screen.queryByLabelText(p.labels.nom)).toBeNull()
    for (const nom of [fr.sectorSuggestions.title, fr.processusImport.title]) expect(screen.getByRole('button', { name: nom })).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: p.addTitle }))
    const nom = screen.getByLabelText(p.labels.nom)
    expect(document.activeElement).toBe(nom)
    for (const l of [p.labels.parent, p.labels.proprietaire, p.labels.criticite, new RegExp(`^${p.criticiteDoraLabel.slice(0, 18)}`), /^RTO/, /^RPO/, /^Tolérance/]) expect(screen.getByLabelText(l)).toBeInTheDocument()
    fireEvent.change(nom, { target: { value: 'Octroi de crédit' } })
    fireEvent.change(screen.getByLabelText(/^RTO/), { target: { value: '2' } })
    fireEvent.click(screen.getByRole('button', { name: p.add }))
    await waitFor(() => expect(fetchMock.mock.calls.some(c => c[1]?.method === 'POST')).toBe(true))
    const [url, init] = fetchMock.mock.calls.find(c => c[1]?.method === 'POST')!
    expect(url).toBe('/api/processus')
    expect(JSON.parse(init.body)).toMatchObject({ nom: 'Octroi de crédit', rtoMinutes: 120, parentId: null })
    // Ajouts successifs : le formulaire reste ouvert et vidé.
    await waitFor(() => expect(screen.getByLabelText(p.labels.nom)).toHaveValue(''))
  })
  it('modifier pré-remplit et ferme après enregistrement ; supprimer est dans le menu de ligne', async () => {
    render(<ProcessusManager canEdit />)
    const ligne = (await screen.findByText('Virements')).closest('tr')!
    fireEvent.click(within(ligne).getByRole('button', { name: p.edit }))
    expect(screen.getByLabelText(p.labels.nom)).toHaveValue('Virements')
    expect(screen.getByLabelText(p.labels.parent)).toHaveValue('p1')
    fireEvent.click(screen.getByRole('button', { name: p.save }))
    await waitFor(() => expect(screen.queryByLabelText(p.labels.nom)).toBeNull())
    expect(fetchMock.mock.calls.some(c => c[0] === '/api/processus/p2' && c[1]?.method === 'PATCH')).toBe(true)
    fireEvent.click(screen.getByRole('button', { name: 'Plus d’actions — Virements' }))
    fireEvent.click(screen.getByRole('menuitem', { name: p.delete }))
    await waitFor(() => expect(fetchMock.mock.calls.some(c => c[0] === '/api/processus/p2' && c[1]?.method === 'DELETE')).toBe(true))
  })
  it('erreur de saisie annoncée ; liste vide : formulaire déjà ouvert', async () => {
    liste = []
    render(<ProcessusManager canEdit />)
    await screen.findByLabelText(p.labels.nom)
    fireEvent.click(screen.getByRole('button', { name: p.add }))
    expect(screen.getByRole('alert')).toHaveTextContent(p.errors.nom_requis)
  })
  it('non-administrateur : données visibles, aucune action d’édition', async () => {
    render(<ProcessusManager canEdit={false} />)
    const ligne = (await screen.findByText('Paiements')).closest('tr')!
    for (const x of ['FCI · Critique', '2 h', '15 min', '4 h', 'Direction Paiements']) expect(within(ligne).getByText(x)).toBeInTheDocument()
    for (const nom of [p.addTitle, p.edit, fr.processusImport.title, fr.sectorSuggestions.title, /^Plus d’actions — /]) expect(screen.queryByRole('button', { name: nom })).toBeNull()
  })
})

describe('Risques des analyses (12)', () => {
  const ligne = (o: Partial<RisqueRow> = {}): RisqueRow => ({
    analyseId: 'a1', analyseNom: 'Banque en ligne', analyseOrg: 'StarBank', methode: 'EBIOS_RM', entite: null, risqueId: 'r1', nom: 'Rançongiciel', description: 'Description entière',
    gravite: 4, vraisemblance: 3, niveauRisque: 12, strategie: 'REDUIRE', niveauResiduel: 6, niveau: classerRisque({ score: 12 }), niveauApres: classerRisque({ score: 6 }), mesuresCount: 3, ...o,
  })
  const r = fr.risques
  const props = { total: 2, colAnalyse: r.colAnalyse, colRisque: r.colRisque, colScore: r.colScore, colStrategie: r.colStrategie, colResiduel: r.colResiduel, colMesures: r.colMesures, goToAtelier: r.goToAtelier, noRisks: r.noRisks, searchPh: r.searchPh, countShown: r.countShown, countShownFor: r.countShownFor }
  it('stratégie en texte sans icône, niveaux brut et résiduel écrits, lien Traiter, six tris', () => {
    render(<RisquesClient risques={[ligne()]} {...props} />)
    const strategie = screen.getByText('Réduire')
    expect(strategie.closest('td')!.querySelector('svg')).toBeNull()
    expect(screen.getByText('12 · Critique')).toBeInTheDocument()
    expect(screen.getByText('6 · Modéré')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: r.goToAtelier })).toHaveAttribute('href', expect.stringContaining('/analyses/a1'))
    expect(screen.getAllByRole('button', { name: /^Trier et filtrer : / })).toHaveLength(6)
    expect(screen.getByRole('button', { name: fr.table.menu })).toHaveAttribute('aria-expanded', 'false')
  })
  it('recherche et tri filtrent la même liste, compteur à jour', () => {
    render(<RisquesClient risques={[ligne(), ligne({ risqueId: 'r2', nom: 'Fraude', niveauRisque: 4 })]} {...props} />)
    fireEvent.click(screen.getByRole('button', { name: /^Score/ }))
    expect(within(screen.getAllByRole('row')[1]).getByText('Fraude')).toBeInTheDocument()
    fireEvent.change(screen.getByRole('searchbox'), { target: { value: 'Ranç' } })
    expect(screen.queryByText('Fraude')).toBeNull()
    expect(screen.getByText(/1 risque\(s\) affiché\(s\)/)).toBeInTheDocument()
  })
  it('filtres de niveau : plus d’emoji dans les cinq langues', () => {
    for (const t of [fr, en, de, es, italien]) for (const c of Object.values(t.niveauxRisque)) expect(c).not.toMatch(/\p{Extended_Pictographic}/u)
  })
})

describe('Processus de cartographie (69)', () => {
  it('statut, étapes titrées ; en modification, chaque champ a un libellé visible', () => {
    const etapes = (['identification', 'evaluation', 'traitement', 'suivi', 'communication'] as const).map(key => ({ key, titre: `Étape ${key}`, description: 'Texte' }))
    render(<ProcessusCartoView processus={{ periodicite: 'ANNUELLE', etapes }} faits={{ derniereMaj: null, prochaineRevue: null, statut: 'A_JOUR', nbRisques: 2 }} canEdit />)
    expect(screen.getAllByRole('heading', { level: 2 })).toHaveLength(5)
    fireEvent.click(screen.getByRole('button', { name: fr.processusCarto.edit }))
    for (const l of [fr.processusCarto.titreEtape, fr.processusCarto.descriptionEtape, fr.processusCarto.responsable, fr.processusCarto.frequence]) expect(screen.getAllByText(l)).toHaveLength(5)
    for (const nom of [fr.processusCarto.save, fr.processusCarto.cancel, fr.processusCarto.reset]) expect(screen.getByRole('button', { name: nom })).toBeInTheDocument()
  })
})
