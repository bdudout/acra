// Refonte 2026-12 (vues 23, 24, 26, 28, 29) : actions conservées avec les mêmes droits, types traduits, commandes nommées.
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { fr } from '@/lib/i18n/fr'

vi.mock('@/lib/i18n/context', async () => {
  const { fr } = await import('@/lib/i18n/fr')
  return { useTranslation: () => ({ t: fr, locale: 'fr' }) }
})
const nav = vi.hoisted(() => ({ params: new URLSearchParams(), replace: vi.fn() }))
vi.mock('next/navigation', () => ({ useSearchParams: () => nav.params, useRouter: () => ({ replace: nav.replace, push: vi.fn(), refresh: vi.fn() }), usePathname: () => '/actions' }))
import ReferentielsManager from '@/components/ReferentielsManager'
import DocumentsManager from '@/components/DocumentsManager'
import PlansActionsView from '@/components/PlansActionsView'
import KriManager from '@/components/KriManager'
import RasRadView, { type RasRadData } from '@/components/RasRadView'
import AppetenceHistorique from '@/components/AppetenceHistorique'

const ok = (b: unknown) => Promise.resolve({ ok: true, status: 200, json: async () => b } as Response)
const fetchMock = vi.fn()
beforeEach(() => { nav.params = new URLSearchParams(); nav.replace.mockReset(); fetchMock.mockReset(); vi.stubGlobal('fetch', fetchMock) })
const appel = (methode: string) => fetchMock.mock.calls.find(c => c[1]?.method === methode)

describe('23 — référentiels', () => {
  const r = fr.referentiels
  const livre = { code: 'RGPD', nom: 'RGPD', type: 'REGLEMENTATION', domaine: 'PROTECTION_DONNEES', version: 'UE 2016/679', source: 'BUILTIN', actif: true, nbExigences: 8 }
  const propre = { id: 'x1', code: 'PSSI-STAR', nom: 'Politique de sécurité', type: 'PSSI', domaine: 'SECURITE_SI', version: '1.0', source: 'CUSTOM', actif: false, nbExigences: 21 }
  const servir = (...l: unknown[]) => fetchMock.mockImplementation((u: string) => (u === '/api/referentiels' ? ok({ referentiels: l }) : ok({ active: false })))
  const ligne = async (nom: string) => within((await screen.findByText(nom, { selector: 'td *' })).closest('tr')!)

  it('type traduit, version et nombre d’exigences conservés, couverture et désactivation nommées', async () => {
    servir(livre, propre); render(<ReferentielsManager canManage />)
    const l = await ligne('RGPD')
    expect(screen.queryByText('REGLEMENTATION')).toBeNull()
    expect(l.getByText(r.typeOpt.REGLEMENTAIRE)).toBeInTheDocument()
    expect(l.getByText('UE 2016/679')).toBeInTheDocument(); expect(l.getByText('8')).toBeInTheDocument()
    expect(l.getByText(r.domaines.PROTECTION_DONNEES)).toBeInTheDocument()
    expect(l.getByRole('button', { name: r.couverture })).toBeInTheDocument()
    fireEvent.click(l.getByRole('button', { name: r.desactiver }))
    await waitFor(() => expect(JSON.parse(appel('PATCH')![1].body)).toEqual({ code: 'RGPD', actif: false }))
  })
  it('référentiel propre : couverture, modifier, activer, supprimer avec confirmation ; créer', async () => {
    servir(livre, propre); render(<ReferentielsManager canManage />)
    const l = await ligne('Politique de sécurité')
    expect(l.getByText(r.inactif)).toBeInTheDocument()
    expect(l.getByRole('button', { name: r.couverture })).toBeInTheDocument()
    expect(l.getByRole('button', { name: fr.edit })).toBeInTheDocument()
    fireEvent.click(l.getByRole('button', { name: fr.nav.plusActionsDe.replace('{nom}', 'Politique de sécurité') }))
    expect(screen.getByRole('menuitem', { name: r.activer })).toBeInTheDocument()
    fireEvent.click(screen.getByRole('menuitem', { name: fr.delete }))
    expect(await screen.findByText(r.deleteConfirm)).toBeInTheDocument()
    expect(appel('DELETE')).toBeUndefined()
    expect(screen.getByRole('button', { name: r.add })).toBeInTheDocument()
    expect(screen.getByRole('combobox', { name: r.champ.domaine })).toBeInTheDocument()
  })
  it('sans droit : consultation et couverture seulement', async () => {
    servir(livre, propre); render(<ReferentielsManager canManage={false} />)
    await ligne('RGPD')
    expect(screen.getAllByRole('button', { name: r.couverture })).toHaveLength(2)
    for (const nom of [r.add, r.desactiver, r.activer, fr.edit, r.initialiserPolitique, /Plus d’actions/]) expect(screen.queryByRole('button', { name: nom })).toBeNull()
    expect(screen.getByText(r.readOnly)).toBeInTheDocument()
  })
  it('sans politique : initialisation proposée à qui gère', async () => {
    servir(livre); render(<ReferentielsManager canManage />)
    fireEvent.click(await screen.findByRole('button', { name: r.initialiserPolitique }))
    await waitFor(() => expect(appel('POST')![0]).toBe('/api/referentiels/politique-defaut'))
  })
})

describe('24 — documents', () => {
  const d = fr.documents
  const doc = { id: 'd1', titre: 'Charte', type: 'POLITIQUE', portee: 'ORG', referentielCode: null, risqueId: null, version: '3.1', description: null, dateDocument: null, dateRevue: '2027-03-01', fichierNom: 'charte.txt', mime: 'text/plain', taille: 2048, createdAt: '2026-01-01' }
  beforeEach(() => { fetchMock.mockImplementation((u: string) => (u.startsWith('/api/documents') ? ok({ documents: [doc], pagination: { page: 1, taille: 50, total: 1, pages: 1 }, synthese: { total: 1, titresModeles: [] } }) : ok({}))) })
  it('recherche, filtres, modèles, dépôt, téléchargement, suppression, revue et taille', async () => {
    render(<DocumentsManager canManage />)
    const l = within((await screen.findByText('Charte')).closest('tr')!)
    expect(l.getByRole('link', { name: `${d.download} — Charte` })).toHaveAttribute('href', '/api/documents/d1/download')
    expect(l.getByText('01/03/2027')).toBeInTheDocument()
    expect(l.getByText(/^2\sko$/i)).toBeInTheDocument()
    for (const n of [fr.search, d.champ.type, d.champ.portee]) expect(screen.getByLabelText(n)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: d.add })).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: d.templates.title }))
    expect(screen.getAllByRole('button', { name: d.templates.insert }).length).toBeGreaterThan(0)
    fireEvent.click(l.getByRole('button', { name: `${fr.delete} — Charte` }))
    expect(await screen.findByText(d.deleteConfirm)).toBeInTheDocument()
  })
  it('sans droit : téléchargement seul', async () => {
    render(<DocumentsManager canManage={false} />)
    await screen.findByText('Charte')
    expect(screen.getByRole('link', { name: `${d.download} — Charte` })).toBeInTheDocument()
    for (const n of [d.add, d.templates.title, `${fr.delete} — Charte`]) expect(screen.queryByRole('button', { name: n })).toBeNull()
  })
})

describe('26 — plans d’action', () => {
  const a = fr.plansActions
  const action = { id: '1', source: 'MESURE', origine: 'risque', sourceId: 's1', entiteId: null, titre: 'MFA pour tous', description: null, porteur: 'RSSI', entite: null, echeance: '2020-01-01T00:00:00.000Z', statut: 'A_FAIRE', priorite: 'CRITIQUE', lien: '/x', riskItemId: null }
  const axe = { strategieId: 's', strategieTitre: 'Cyber', strategieStatut: 'BROUILLON', axeId: 'ax', axeTitre: 'Protéger' }
  const servir = (o: Record<string, unknown> = {}) => fetchMock.mockImplementation((u: string) => (u.startsWith('/api/actions') ? ok({ items: [action], pagination: { page: 1, taille: 50, total: 1, pages: 1 }, synthese: { total: 1, enRetard: 1, tauxAvancement: 0, orphelines: 0 }, ...o }) : ok({})))
  it('vues, sept filtres, recherche, tris, date et retard ensemble, modifier', async () => {
    servir({ rattachement: { possible: true, axes: [axe] } }); render(<PlansActionsView orgId="o1" />)
    const table = within(await screen.findByTestId('actions-desktop-table'))
    await table.findByText('MFA pour tous')
    expect(screen.getByRole('button', { name: a.mesActions.toutes })).toHaveAttribute('aria-pressed', 'true')
    fireEvent.click(screen.getByRole('button', { name: a.mesActions.miennes }))
    expect(nav.replace).toHaveBeenLastCalledWith('/actions?mine=1', { scroll: false })
    for (const n of [a.filterOrigine, a.filterCategorie, a.filterAxe, a.filterPriorite, a.filterStatut, a.filterEcheance]) expect(screen.getByRole('combobox', { name: n })).toBeInTheDocument()
    expect(screen.getByRole('textbox', { name: a.filterPorteur })).toBeInTheDocument()
    expect(screen.getByRole('searchbox', { name: a.searchPh })).toBeInTheDocument()
    expect(table.getAllByRole('columnheader').filter(h => h.hasAttribute('aria-sort'))).toHaveLength(6)
    const cellule = table.getByText('01/01/2020').closest('td')!
    expect(cellule).toHaveTextContent(/j de retard/)
    expect(table.getByRole('link', { name: a.open })).toHaveAttribute('href', '/x')
    expect(table.getByRole('button', { name: a.rattacher.bouton })).toBeInTheDocument()
  })
  it('« En retard » n’emprunte pas les couleurs de criticité ; rattachement absent sans droit', async () => {
    servir(); render(<PlansActionsView orgId="o1" />)
    const table = within(await screen.findByTestId('actions-desktop-table'))
    const statut = await table.findByText(a.statuts.EN_RETARD)
    expect(statut.className).not.toMatch(/(red|orange|amber|yellow)-/)
    expect(table.queryByRole('button', { name: a.rattacher.bouton })).toBeNull()
  })
  it('téléphone : filtres dépliables, état annoncé', async () => {
    servir(); render(<PlansActionsView orgId="o1" />)
    const b = await screen.findByRole('button', { name: fr.filtres.title })
    expect(b).toHaveAttribute('aria-expanded', 'false')
    fireEvent.click(b)
    expect(b).toHaveAttribute('aria-expanded', 'true')
  })
})

describe('28 — indicateurs de risque', () => {
  const k = fr.kri
  const kri = { id: 'k1', intitule: 'Correctifs hors délai', description: null, unite: 'nb', sens: 'HAUSSE', seuilAlerte: 5, seuilCritique: 10, frequence: 'MENSUEL', responsable: 'DSI', taxonomieCode: null, riskItemId: 'r', riskIntitule: 'Rançongiciel', actif: true, derniereValeur: 12, derniereMesureLe: null, statut: 'CRITIQUE', tendance: 'DEGRADATION' }
  beforeEach(() => { fetchMock.mockImplementation((u: string) => {
    if (u === '/api/kri') return ok({ kris: [kri], synthese: { total: 1, normal: 0, alerte: 0, critique: 1, inconnu: 0, enAlerte: 1 } })
    if (u === '/api/kri/k1') return ok({ mesures: [{ id: 'm1', valeur: 12, dateMesure: '2026-10-01', commentaire: 'Relevé' }] })
    return ok({})
  }) })
  it('statut, valeur, tendance écrite, risque lié, historique, mesure, modifier, supprimer, créer', async () => {
    render(<KriManager canDefine canMeasure />)
    const titre = await screen.findByRole('button', { name: /^Correctifs hors délai/ })
    expect(titre).toHaveTextContent('Rançongiciel')
    expect(screen.getByText(k.tendanceLabels.DEGRADATION)).toBeInTheDocument()
    expect(screen.getByText('12 nb')).toBeInTheDocument()
    expect(titre).toHaveAttribute('aria-expanded', 'false')
    fireEvent.click(titre)
    expect(await screen.findByText('Relevé', { exact: false })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: k.addMesure })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: `${fr.delete} — Correctifs hors délai` })).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: `${k.edit} — Correctifs hors délai` }))
    for (const n of [k.intitulePlaceholder, k.unitePlaceholder, k.sens, k.frequence, k.seuilAlerte, k.seuilCritique, k.responsablePlaceholder, 'Catégorie', 'Risque lié']) expect(screen.getByLabelText(n)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: k.newBtn })).toBeInTheDocument()
  })
  it('droits : ni définition ni mesure sans les droits correspondants', async () => {
    render(<KriManager canDefine={false} canMeasure={false} />)
    fireEvent.click(await screen.findByRole('button', { name: /^Correctifs hors délai/ }))
    await screen.findByText('Relevé', { exact: false })
    for (const n of [k.newBtn, k.addMesure, /Modifier/, /Supprimer/]) expect(screen.queryByRole('button', { name: n })).toBeNull()
  })
})

describe('29 — appétence', () => {
  const p = fr.appetence
  const base: RasRadData = { global: 'ROUGE', modules: { registre: true, maturite: false, kri: false }, appetit: { seuilGlobal: 6, categories: [], synthese: { total: 1, evalues: 1, horsAppetit: 0, dansAppetit: 1, sansSeuil: 0 }, tauxConformite: 100, depassements: [], voyant: 'VERT' }, maturite: [], kri: null }
  it('situation d’abord : état global dans le tableau de bord, avant la déclaration ; sorties réunies', () => {
    render(<RasRadView data={base} />)
    const rad = screen.getByRole('region', { name: p.radTitle }), ras = screen.getByRole('region', { name: p.rasTitle })
    expect(within(rad).getByText(p.voyants.ROUGE)).toBeInTheDocument()
    expect(rad.compareDocumentPosition(ras) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    expect(within(ras).getByRole('link', { name: p.editAppetit })).toHaveAttribute('href', '/cartographie')
    fireEvent.click(screen.getByRole('button', { name: fr.nav.exporter }))
    expect(screen.getByRole('menuitem', { name: p.exportRasRad })).toHaveAttribute('href', '/api/appetence/export')
    expect(screen.getByRole('menuitem', { name: p.exportRas })).toHaveAttribute('href', '/api/appetit/ras')
  })
  it('registre inactif : ni export RAS ni modification de l’appétit', () => {
    render(<RasRadView data={{ ...base, modules: { ...base.modules, registre: false }, appetit: null }} />)
    fireEvent.click(screen.getByRole('button', { name: fr.nav.exporter }))
    expect(screen.queryByRole('menuitem', { name: p.exportRas })).toBeNull()
    expect(screen.queryByRole('link', { name: p.editAppetit })).toBeNull()
  })
  it('historique : figer absent sans droit d’écriture', async () => {
    fetchMock.mockImplementation(() => ok({ canWrite: false, tendances: [] }))
    render(<AppetenceHistorique />)
    expect(await screen.findByText(p.historique.empty)).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: p.historique.capture })).toBeNull()
  })
})
