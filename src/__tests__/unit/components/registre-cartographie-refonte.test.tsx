// Refonte visuelle, vues 13 / 84 (registre) et 14 / 92 (cartographie) : ce qui a bougé, et chaque action conservée avec ses droits.
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import RegistreRisques from '@/components/RegistreRisques'
import Cartographie from '@/components/Cartographie'
import { fr } from '@/lib/i18n/fr'

vi.mock('@/lib/i18n/context', async () => {
  const { fr } = await import('@/lib/i18n/fr')
  return { useTranslation: () => ({ t: fr, locale: 'fr' }) }
})
vi.mock('next/navigation', () => ({ useSearchParams: () => new URLSearchParams(), useRouter: () => ({ replace: vi.fn(), refresh: vi.fn() }), usePathname: () => '/registre' }))

const risque = (o: Record<string, unknown> = {}) => ({
  id: 'r1', intitule: 'Fraude au virement', taxonomieCode: null, familleRisqueTic: null, processusId: null, processusNom: 'Paiements',
  entite: 'DSI', proprietaire: null, statut: 'EVALUE', provenance: 'INCIDENT',
  graviteInherente: 4, vraisemblanceInherente: 3, graviteResiduelle: 4, vraisemblanceResiduelle: 2, niveauInherent: 12, niveauResiduel: 8,
  actionsSummary: { total: 1, faits: 0, enCours: 0, aFaire: 1, enRetard: 1, tauxAvancement: 0 }, calibration: null, controleEfficacite: null, ...o,
})
const proposition = {
  cle: 'C:a1', type: 'CONTRAT_SANS_SORTIE', famille: 'TIERS_TIC', processusId: null, params: {}, gravite: 4, vraisemblance: 2,
  origine: { type: 'CONTRAT_TIC', id: 'a1', libelle: 'CT-01', lien: '/registre-tic' }, intitule: 'Sans stratégie de sortie', description: 'Description',
}
let risques: unknown[] = []
let total = 0
let appetit: unknown = null
const fetchMock = vi.fn()
const ok = (b: unknown) => Promise.resolve({ ok: true, status: 200, json: async () => b } as Response)
beforeEach(() => {
  risques = [risque()]; total = 1; appetit = null; window.location.hash = ''
  Element.prototype.scrollIntoView = vi.fn()
  fetchMock.mockReset()
  fetchMock.mockImplementation((url: string) => {
    if (url === '/api/risk-items/propositions-tic') return ok({ propositions: [proposition], peutTraiter: true })
    if (url === '/api/risk-items/publish') return ok({ analyses: [{ id: 'a1', nom: 'Analyse au nom complet', organisation: null, risquesCount: 2, dejaPublies: 0 }] })
    if (url.startsWith('/api/risk-items/r1')) return ok({ actions: [], services: [] })
    if (url.startsWith('/api/risk-items')) return ok({
      active: true, risks: risques, pagination: { page: 1, taille: 50, total, pages: 1 },
      synthese: { total, entiteFrequente: null, valeurs: { category: [], process: [], statut: ['EVALUE'] } },
    })
    if (url === '/api/taxonomie') return ok({ taxonomie: [] })
    if (url === '/api/processus') return ok({ processus: [] })
    if (url === '/api/appetit') return ok(appetit)
    return ok({})
  })
  vi.stubGlobal('fetch', fetchMock)
  vi.stubGlobal('confirm', () => true)
})
const boutonPropositions = () => screen.findByRole('button', { name: fr.propositionsTic.titre })
const suit = (a: Element, b: Element) => !!(a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING)

describe('Registre des risques (13, 84)', () => {
  it('le registre précède les propositions, repliées quand il n’est pas vide ; le lien du haut les ouvre', async () => {
    render(<RegistreRisques canEdit peutVoirPropositionsTic />)
    const section = await boutonPropositions()
    expect(section).toHaveAttribute('aria-expanded', 'false')
    expect(suit(screen.getByRole('table'), section)).toBe(true)
    fireEvent.click(await screen.findByRole('link', { name: '1 risque(s) proposé(s)' }))
    await waitFor(() => expect(section).toHaveAttribute('aria-expanded', 'true'))
    expect(screen.getByRole('button', { name: /^Valider — / })).toBeVisible()
    expect(screen.getByRole('button', { name: /^Écarter — / })).toBeVisible()
  })
  it('registre vide : les propositions restent dépliées', async () => {
    risques = []; total = 0
    render(<RegistreRisques canEdit peutVoirPropositionsTic />)
    expect(await boutonPropositions()).toHaveAttribute('aria-expanded', 'true')
  })
  it('l’ancre #propositions-tic ouvre la section', async () => {
    window.location.hash = '#propositions-tic'
    render(<RegistreRisques canEdit peutVoirPropositionsTic />)
    const section = await boutonPropositions()
    await waitFor(() => expect(section).toHaveAttribute('aria-expanded', 'true'))
  })
  it('keep, avec le droit : vues, déclarer, suggestions, recherche, tris, plan, modifier, supprimer, pagination', async () => {
    render(<RegistreRisques canEdit />)
    await screen.findByText('Fraude au virement')
    for (const nom of [fr.nav.vueListe, fr.nav.cartographie]) expect(screen.getByRole('link', { name: nom })).toBeInTheDocument()
    for (const nom of [fr.registre.newBtn, fr.sectorSuggestions.title, fr.registre.edit]) expect(screen.getByRole('button', { name: nom })).toBeInTheDocument()
    expect(screen.getByRole('searchbox')).toBeInTheDocument()
    expect(screen.getAllByRole('button', { name: /^Trier et filtrer : / })).toHaveLength(7)
    expect(screen.getByRole('navigation', { name: /pagination/i })).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Plus d’actions — Fraude au virement' }))
    fireEvent.click(screen.getByRole('menuitem', { name: fr.registre.delete }))
    await waitFor(() => expect(fetchMock.mock.calls.some(c => c[0] === '/api/risk-items/r1' && c[1]?.method === 'DELETE')).toBe(true))
    const plan = screen.getByRole('button', { name: /0% · 0\/1/ })
    expect(plan).toHaveAttribute('aria-expanded', 'false')
    fireEvent.click(plan)
    expect(await screen.findByText(fr.riskActions.title)).toBeInTheDocument()
  })
  it('sans le droit : ni déclarer, ni suggestions, ni modifier, ni menu de ligne, ni propositions', async () => {
    render(<RegistreRisques canEdit={false} peutVoirPropositionsTic />)
    await screen.findByText('Fraude au virement')
    for (const nom of [fr.registre.newBtn, fr.sectorSuggestions.title, fr.registre.edit, /^Plus d’actions — /]) expect(screen.queryByRole('button', { name: nom })).toBeNull()
    expect(fetchMock.mock.calls.some(c => c[0] === '/api/risk-items/propositions-tic')).toBe(false)
  })
  it('niveau écrit à côté de la note, origine traduite, tri accessible sur téléphone', async () => {
    render(<RegistreRisques canEdit />)
    const ligne = (await screen.findByText('Fraude au virement')).closest('tr')!
    expect(within(ligne).getByText('12 · Critique')).toBeInTheDocument()
    expect(within(ligne).getByText(fr.filtres.origins.INCIDENT)).toBeInTheDocument()
    expect(within(ligne).queryByText('INCIDENT')).toBeNull()
    const tri = screen.getByRole('button', { name: fr.table.menu })
    expect(tri).toHaveAttribute('aria-expanded', 'false')
    fireEvent.click(tri)
    expect(tri).toHaveAttribute('aria-expanded', 'true')
  })
})

describe('Cartographie (14, 92)', () => {
  const monter = async (canPublish = true) => {
    render(<Cartographie canPublish={canPublish} />)
    return screen.findByRole('table', { name: fr.cartographie.heatmapTitle })
  }
  it('axes en toutes lettres, niveau écrit dans la case renseignée, case vide neutre, rien de cliquable', async () => {
    const matrice = await monter()
    expect(within(matrice).getAllByRole('columnheader').length).toBeGreaterThanOrEqual(4)
    expect(within(matrice).getByRole('rowheader', { name: /4.*Critique/ })).toBeInTheDocument()
    const remplie = within(matrice).getAllByRole('cell').filter(c => c.textContent)
    expect(remplie).toHaveLength(1)
    expect(remplie[0]).toHaveTextContent(/1.*Majeur/)
    const vides = within(matrice).getAllByRole('cell').filter(c => !c.textContent)
    expect(vides.every(c => c.style.backgroundColor === '')).toBe(true)
    expect(within(matrice).queryByRole('button')).toBeNull()
    expect(within(matrice).queryByRole('link')).toBeNull()
  })
  it('contour d’appétence conservé et expliqué ; seuil modifiable selon canEdit', async () => {
    appetit = { active: true, appetit: { seuilGlobal: 6, parCategorie: {} }, canEdit: false, seuilMin: 1, seuilMax: 25 }
    const matrice = await monter()
    const hors = within(matrice).getAllByRole('cell').filter(c => c.hasAttribute('data-hors-appetit'))
    expect(hors.map(c => c.title).some(x => x.includes(fr.cartographie.appetitHorsTile))).toBe(true)
    fireEvent.click(screen.getByRole('button', { name: fr.cartographie.appetitTitle }))
    expect(screen.getByLabelText(fr.cartographie.appetitSeuilGlobal)).toBeDisabled()
    expect(screen.queryByRole('button', { name: fr.cartographie.appetitSave })).toBeNull()
  })
  it('keep : mode, filtres, exports, compteurs, ventilation, processus de cartographie sous la matrice, publier', async () => {
    const matrice = await monter()
    expect(screen.getByRole('button', { name: fr.cartographie.residual })).toHaveAttribute('aria-pressed', 'true')
    expect(screen.getByRole('button', { name: fr.cartographie.inherent })).toHaveAttribute('aria-pressed', 'false')
    for (const nom of ['CSV', 'Excel', 'PDF', ...Object.values(fr.cartographie.dim), fr.cartographie.publishBtn]) expect(screen.getByRole('button', { name: nom })).toBeInTheDocument()
    expect(screen.getAllByRole('combobox')).toHaveLength(7)
    for (const l of ['Critique', 'Majeur', 'Modéré', 'Mineur', fr.cartographie.nonCotes]) expect(screen.getAllByText(l).some(e => e.nextElementSibling?.textContent?.match(/^\d+$/))).toBe(true)
    const lien = screen.getByRole('link', { name: fr.processusCarto.linkLabel })
    expect(lien).toHaveAttribute('href', '/cartographie/processus')
    expect(suit(matrice, lien)).toBe(true)
  })
  it('sans le droit : pas de publication', async () => {
    await monter(false)
    expect(screen.queryByText(fr.cartographie.publishTitle)).toBeNull()
    expect(fetchMock.mock.calls.some(c => c[0] === '/api/risk-items/publish')).toBe(false)
  })
})
