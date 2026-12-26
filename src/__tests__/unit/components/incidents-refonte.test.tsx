// Refonte visuelle — vues 19, 20, 75 et 76 : les actions déplacées dans un menu ou un volet restent toutes là, avec
// EXACTEMENT les mêmes conditions de droit ; une saisie en cours ne se perd pas sur un Échap.
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import IncidentsManager from '@/components/IncidentsManager'
import DeclarationModal from '@/components/DeclarationModal'
import { resolveIncidentsConfig } from '@/lib/incidents-config'
import { fr } from '@/lib/i18n/fr'

vi.mock('@/lib/i18n/context', async () => {
  const { fr } = await import('@/lib/i18n/fr')
  return { useTranslation: () => ({ t: fr, locale: 'fr' }) }
})
vi.mock('next/navigation', () => ({ useSearchParams: () => new URLSearchParams(), useRouter: () => ({ replace: vi.fn() }), usePathname: () => '/incidents' }))
vi.mock('@/components/AutocompleteInput', () => ({ default: () => <input /> }))

const n = fr.incidents
const cfg = resolveIncidentsConfig({ regimes: [], seuilGrandePerte: 5000 })
const phase = (code: string, statut: string) => ({ code, labelKey: `notifRegimes.NIS2.phases.${code}`, echeance: '2026-10-06T07:00:00.000Z', statut: statut as 'EN_RETARD', soumisLe: null, tardive: false })
const horloges = [{ regime: 'NIS2', labelKey: 'notifRegimes.NIS2.label', phases: [phase('ALERTE_PRECOCE', 'EN_RETARD')] }]
const dora = (classe: string) => ({ classe, synthese: { applicable: classe === 'MAJEUR', enRetard: 1, soumises: 0, prochaineEcheance: null }, echeances: ['INITIALE', 'INTERMEDIAIRE', 'FINALE'].map((p, i) => ({ phase: p, echeance: '2026-10-05T11:00:00.000Z', statut: i === 0 ? 'EN_RETARD' : 'A_FAIRE', soumiseLe: null })) })
const incident = {
  id: 'i1', intitule: 'Messagerie indisponible', description: null, dateSurvenance: '2026-10-05T00:00:00.000Z', dateDetection: null, taxonomieCode: null, processusId: null, processusNom: null,
  entite: null, entiteId: null, impactEstime: null, montantBrut: null, recuperations: null, perteNette: 1234567, delaiDetection: 0, riskItemId: null, riskItemIntitule: null, risques: [] as { id: string; intitule: string }[],
  statut: 'QUALIFIE', createdAt: '2026-10-05T09:00:00.000Z', leconsApprises: 'Tester la bascule', doraReporting: dora('MAJEUR'),
  pertes: [{ type: 'PERTE_DIRECTE', montant: 55000, devise: 'EUR', statut: 'ESTIME' }], recuperationsLignes: [],
  l1: { nbEnRetard: 1, totaux: { net: 0 }, seuils: { collectee: false, grandePerte: false }, horloges },
}
let lignes = [incident]
const fetchMock = vi.fn()
const ok = (b: unknown) => Promise.resolve({ ok: true, status: 200, json: async () => b } as Response)
beforeEach(() => {
  lignes = [incident]
  fetchMock.mockReset()
  fetchMock.mockImplementation((url: string, init?: RequestInit) => {
    if (url.startsWith('/api/incidents?') && !url.includes('vue=')) return ok({ active: true, incidents: lignes, config: cfg, synthese: { total: lignes.length, aQualifier: 0, perteNetteTotale: 0, entiteFrequente: '', valeurs: { category: [], process: [], risque: [], statut: [] } } })
    if (url.startsWith('/api/risk-items')) return ok({ risks: [{ id: 'r1', intitule: 'Panne' }] })
    if (url === '/api/incidents/i1' && init?.method === 'PATCH') return ok({ ok: true })
    return ok({ ok: true, importes: 1, lignes: 1, erreurs: [] })
  })
  vi.stubGlobal('fetch', fetchMock)
})
const menu = async (nom: string) => { fireEvent.click(await screen.findByRole('button', { name: nom })); return (await screen.findAllByRole('menuitem')).map(x => x.textContent ?? '') }

describe('19 — barre d’actions', () => {
  it('Déclarer est le premier bouton ; les trois exports sont dans « Exporter »', async () => {
    render(<IncidentsManager canQualify canConfigure />)
    const declarer = await screen.findByRole('button', { name: n.declareBtn })
    await screen.findByText(incident.intitule)
    expect(within(declarer.parentElement!).getAllByRole('button')[0]).toBe(declarer)
    const entrees = await menu(fr.nav.exporter)
    expect(entrees).toHaveLength(3)
    expect(entrees[0]).toContain(fr.filtres.csv); expect(entrees[1]).toContain(fr.filtres.xlsx); expect(entrees[2]).toContain(n.doraExportIts)
  })
  it('import, rapprochement et configuration : « Plus d’actions », chacun avec son droit', async () => {
    const { unmount } = render(<IncidentsManager canQualify canConfigure />)
    await screen.findByText(incident.intitule)
    expect(await menu(fr.nav.plusActions)).toEqual([expect.stringContaining(n.l1b.importBtn), expect.stringContaining(n.l1b.rapproBtn), expect.stringContaining(n.configBtn)])
    unmount()
    const seconde = render(<IncidentsManager canQualify />)
    await screen.findByText(incident.intitule)
    expect(await menu(fr.nav.plusActions)).toHaveLength(2)
    seconde.unmount()
    render(<IncidentsManager canQualify={false} />)
    await screen.findByText(incident.intitule)
    // Sans droit de qualifier ni de configurer : ni menu, ni champ de fichier, ni menu de ligne ; déclarer et exporter restent.
    expect(screen.queryByRole('button', { name: fr.nav.plusActions })).toBeNull()
    expect(document.querySelector('input[type="file"]')).toBeNull()
    expect(screen.queryByRole('button', { name: n.actionsMenu })).toBeNull()
    expect(screen.getByRole('button', { name: n.declareBtn })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: fr.nav.exporter })).toBeInTheDocument()
  })
  it('« Importer » dans le menu ouvre le choix du fichier, puis envoie son contenu', async () => {
    render(<IncidentsManager canQualify />)
    await screen.findByText(incident.intitule)
    const champ = screen.getByLabelText(n.l1b.importBtn) as HTMLInputElement
    const clic = vi.spyOn(champ, 'click')
    await menu(fr.nav.plusActions)
    fireEvent.click(screen.getByRole('menuitem', { name: new RegExp('^' + n.l1b.importBtn.replace(/[\\()]/g, '\\$&')) }))
    expect(clic).toHaveBeenCalled()
    fireEvent.change(champ, { target: { files: [{ text: async () => 'a;b' }] } })
    await waitFor(() => expect(fetchMock.mock.calls.some(c => c[0] === '/api/incidents/import')).toBe(true))
  })
  it('les obligations applicables sont nommées dans la ligne, le retard a un libellé', async () => {
    render(<IncidentsManager canQualify />)
    const ligne = (await screen.findByText(incident.intitule)).closest('tr')!
    expect(within(ligne).getByText('NIS2')).toBeInTheDocument()
    expect(within(ligne).getAllByText(/en retard/)).toHaveLength(2)
    expect(ligne.textContent!.replace(/\s/g, ' ')).toContain('1 234 567 €')
  })
  it('l’échec d’une action de ligne est annoncé (il restait invisible hors panneau)', async () => {
    fetchMock.mockImplementation((url: string) => url.endsWith('/promote')
      ? Promise.resolve({ ok: false, status: 409, json: async () => ({ error: 'registre_inactif' }) } as Response)
      : url.startsWith('/api/incidents?') ? ok({ active: true, incidents: lignes, config: cfg }) : ok({}))
    render(<IncidentsManager canQualify />)
    fireEvent.click(await screen.findByRole('button', { name: n.actionsMenu }))
    fireEvent.click(await screen.findByRole('menuitem', { name: n.promote }))
    expect(await screen.findByRole('alert')).toHaveTextContent(n.errors.registre_inactif)
  })
})

describe('76 — menu d’une ligne', () => {
  it('« Supprimer » en toutes lettres, en dernier, après un séparateur ; « Créer le risque » seulement sans risque lié', async () => {
    const { unmount } = render(<IncidentsManager canQualify />)
    expect(await menu(n.actionsMenu)).toEqual([n.qualify, n.associer, n.promote, n.decl.button, 'Supprimer'])
    expect(screen.getByRole('menuitem', { name: 'Supprimer' }).previousElementSibling?.tagName).toBe('HR')
    unmount()
    lignes = [{ ...incident, risques: [{ id: 'r1', intitule: 'Panne' }] }]
    render(<IncidentsManager canQualify />)
    expect(await menu(n.actionsMenu)).toEqual([n.qualify, n.associer, n.decl.button, 'Supprimer'])
  })
})

describe('20 — volet de qualification', () => {
  const ouvrir = async () => {
    render(<IncidentsManager canQualify />)
    const bouton = await screen.findByRole('button', { name: n.actionsMenu })
    fireEvent.click(bouton)
    fireEvent.click(await screen.findByRole('menuitem', { name: n.qualify }))
    return { bouton, volet: await screen.findByRole('dialog') }
  }
  it('le volet porte tous les blocs : catégorie, risques, type, obligations, analyse, pertes, règlement, statut', async () => {
    const { volet } = await ouvrir()
    const v = within(volet)
    expect(v.getByRole('heading', { name: new RegExp(incident.intitule) })).toBeInTheDocument()
    for (const nom of [n.colCategory, n.rechercherRisque, n.typeEvenement, n.attrSignificatif, n.attrDonnees, n.attrContractuel, n.quasiIncident, n.l1b.causeRacine, n.l1b.lecons, n.dateReglement, n.colStatut]) expect(v.getByLabelText(nom), nom).toBeInTheDocument()
    for (const nom of [n.l1b.chronoAdd, n.l1b.impactAdd, n.l1b.allocAdd, n.addPerte, n.addRecup, n.save, n.cancel]) expect(v.getByRole('button', { name: nom }), nom).toBeInTheDocument()
    // Montant saisi (55000) relu dans le format de la langue.
    expect(volet.textContent!.replace(/\s/g, ' ')).toContain('55 000 €')
  })
  it('sans saisie, Échap ferme et rend le focus au bouton « Actions »', async () => {
    const { bouton } = await ouvrir()
    fireEvent.keyDown(document, { key: 'Escape' })
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    expect(bouton).toHaveFocus()
  })
  it('avec une saisie, Échap demande confirmation ; la saisie est gardée si l’on reste', async () => {
    const { volet } = await ouvrir()
    fireEvent.change(within(volet).getByLabelText(n.l1b.causeDetail), { target: { value: 'Certificat expiré' } })
    fireEvent.keyDown(document, { key: 'Escape' })
    const confirmation = await screen.findByRole('dialog', { name: fr.tierIdentity.quitterTitre })
    fireEvent.click(within(confirmation).getByRole('button', { name: 'Annuler' }))
    expect(screen.getByLabelText(n.l1b.causeDetail)).toHaveValue('Certificat expiré')
    fireEvent.keyDown(document, { key: 'Escape' })
    fireEvent.click(await screen.findByRole('button', { name: fr.tierIdentity.quitterOk }))
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
  })
})

describe('75 — déclaration', () => {
  const rendre = (classe: string, canQualify: boolean) => render(<DeclarationModal incident={{ id: 'i1', intitule: incident.intitule, dora: dora(classe), horloges }} available={[]} canQualify={canQualify} onClose={() => {}} onChanged={() => {}} />)
  it('incident majeur : trois phases, chacune avec dépôt, date, compléter, JSON et Excel', () => {
    rendre('MAJEUR', true)
    const zone = within(screen.getByRole('region', { name: n.decl.dora }))
    expect(zone.getAllByRole('checkbox')).toHaveLength(3)
    expect(zone.getAllByLabelText(new RegExp(n.decl.formalisedOn))).toHaveLength(3)
    expect(zone.getAllByRole('button', { name: n.decl.complete })).toHaveLength(3)
    expect(zone.getAllByRole('link', { name: new RegExp(n.decl.exportJson) })).toHaveLength(3)
    expect(zone.getAllByRole('link', { name: new RegExp(n.decl.exportXlsx) })).toHaveLength(3)
  })
  it('le retard et son échéance précèdent les commandes de la phase', () => {
    rendre('MAJEUR', true)
    const li = screen.getByText(n.decl.stages.INITIAL).closest('li')!
    const retard = within(li).getByText(n.doraStatuts.EN_RETARD)
    expect(within(li).getByText(new RegExp(n.decl.deadline))).toBeInTheDocument()
    expect(retard.compareDocumentPosition(within(li).getByRole('checkbox')) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
  })
  it('NIS2 : les échéances précèdent le long formulaire de contenu', () => {
    rendre('MAJEUR', true)
    const zone = within(screen.getByRole('region', { name: /NIS2/ }))
    expect(zone.getByText('En retard').compareDocumentPosition(zone.getByRole('button', { name: n.decl.nis2.save })) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
  })
  it('incident non majeur : pas de dépôt DORA, mais compléter et exporter restent ; sans droit : aucune commande', () => {
    const { unmount } = rendre('MINEUR', true)
    const zone = within(screen.getByRole('region', { name: n.decl.dora }))
    expect(zone.queryAllByRole('checkbox')).toHaveLength(0)
    expect(zone.getAllByRole('button', { name: n.decl.complete })).toHaveLength(3)
    unmount()
    rendre('MAJEUR', false)
    expect(screen.queryAllByRole('checkbox')).toHaveLength(0)
    expect(document.querySelectorAll('a[download]')).toHaveLength(0) // seules les sources officielles restent en lien
    expect(screen.queryByRole('button', { name: n.decl.complete })).toBeNull()
  })
})
