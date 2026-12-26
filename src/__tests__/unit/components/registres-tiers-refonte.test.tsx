// Refonte des vues 16 (/tiers), 17 (/ecosysteme), 18 (/registre-tic), 39 (/rgpd) et 40 (/registre-ia) :
// chaque action conservée reste présente avec le droit, absente sans lui ; comportements déplacés (menu, repli, légende).
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import TiersClient from '@/components/TiersClient'
import EcosystemFullView, { type FullTier } from '@/components/EcosystemFullView'
import RegistreTicManager from '@/components/RegistreTicManager'
import RegistreIaManager from '@/components/RegistreIaManager'
import RopaManager from '@/components/RopaManager'
import type { ConsolidatedTier } from '@/lib/tiers'
import { fr } from '@/lib/i18n/fr'

vi.mock('@/lib/i18n/context', async () => {
  const { fr } = await import('@/lib/i18n/fr')
  return { useTranslation: () => ({ t: fr, locale: 'fr' }) }
})
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }), useSearchParams: () => new URLSearchParams() }))

const ok = (body: unknown) => Promise.resolve({ ok: true, status: 200, json: async () => body } as Response)
const avant = (a: Element, b: Element) => !!(a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING)
beforeEach(() => { localStorage.clear() })

describe('16 — services et acteurs tiers', () => {
  const tier = (nom: string, o: Partial<ConsolidatedTier> = {}) => ({
    key: nom.toLowerCase(), nom, type: 'PRESTATAIRE', occurrences: 1, exposition: 4, fiabilite: 9, menace: 0.44, zone: 'veille', critique: false,
    analyses: [{ analyseId: `a-${nom}`, analyseNom: `Analyse ${nom}`, menace: 0.44, zone: 'veille' }], ...o,
  }) as ConsolidatedTier
  const tiers = [tier('Microsoft'), tier('Microsoft Azure'), tier('Zed', { critique: true, menace: 4, zone: 'danger' })]

  it('keep : zones, critiques, recherche, tris, analyses liées, fusion et doublons ignorés', () => {
    render(<TiersClient tiers={tiers} canMerge />)
    for (const n of [/^Tous/, /^Danger/, /^Contrôle/, /^Veille/]) expect(screen.getByRole('button', { name: n })).toHaveAttribute('aria-pressed')
    expect(screen.getByRole('button', { name: /Critiques/ })).toBeInTheDocument()
    expect(screen.getByRole('textbox', { name: fr.tiers.searchPh })).toBeInTheDocument()
    const table = within(screen.getByTestId('tiers-desktop-table'))
    for (const col of [fr.tiers.colTiers, fr.tiers.colType, fr.tiers.colAnalyse, 'Menace', fr.tiers.colZone]) {
      expect(table.getByRole('button', { name: fr.table.menuFor.replace('{col}', col) })).toBeInTheDocument()
    }
    expect(table.getByRole('link', { name: 'Analyse Zed' })).toHaveAttribute('href', '/analyses/a-Zed/atelier/3')
    expect(screen.getByRole('button', { name: 'Fusionner' })).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Ignorer' }))
    fireEvent.click(screen.getByRole('button', { name: /ignoré\(s\)/ }))
    fireEvent.click(screen.getByRole('button', { name: 'Restaurer' }))
    expect(screen.getByRole('button', { name: 'Fusionner' })).toBeInTheDocument()
  })
  it('sans droit de fusion : suggestion visible, « Ignorer » disponible, pas de fusion', () => {
    render(<TiersClient tiers={tiers} canMerge={false} />)
    expect(screen.queryByRole('button', { name: 'Fusionner' })).toBeNull()
    expect(screen.getByRole('button', { name: 'Ignorer' })).toBeInTheDocument()
  })
  it('petit écran : le tri reste accessible', () => {
    render(<TiersClient tiers={tiers} />)
    fireEvent.change(screen.getByRole('combobox', { name: fr.tiers.trierPar }), { target: { value: 'menace:desc' } })
    expect(screen.getByTestId('tiers-mobile-list').textContent!.indexOf('Zed')).toBeLessThan(screen.getByTestId('tiers-mobile-list').textContent!.indexOf('Microsoft'))
  })
})

describe('17 — écosystème', () => {
  const T = (id: string, nom: string, o: Partial<FullTier> = {}): FullTier => ({ id, nom, type: 'PRESTATAIRE', exposition: 4, fiabilite: 4, orgId: 'o1', orgNom: 'Banque', ...o })
  const tiers = [
    T('s', 'Sous-traitant', { rang: 2 }), T('a', 'Hébergeur cloud critique', { exposition: 16, critique: true }),
    T('b', 'Éditeur du cœur bancaire', { nomCourt: 'Éditeur', type: 'FOURNISSEUR' }),
  ]
  it('keep : organisations, catégories, zoom, exports, aide, lien vers les tiers', () => {
    render(<EcosystemFullView tiers={tiers} orgs={[{ id: 'o1', nom: 'Banque', count: 3 }, { id: 'o2', nom: 'Filiale', count: 0 }]} />)
    const r = fr.workshop.a3.radar
    for (const n of [/Banque/, /Filiale/, /^Prestataire \(/, /^Fournisseur \(/, r.exportPng, r.exportSvg, r.zoomIn, r.zoomOut, r.zoomReset, r.helpToggle]) {
      expect(screen.getByRole('button', { name: n })).toBeInTheDocument()
    }
    expect(screen.getByRole('link', { name: r.manageTiers })).toHaveAttribute('href', '/tiers')
  })
  it('légende : chaque repère du radar est associé au nom complet, à la zone et au type', () => {
    render(<EcosystemFullView tiers={tiers} orgs={[]} />)
    const legende = within(screen.getByRole('region', { name: fr.ecosysteme.reperes }))
    // Mêmes repères que ceux dessinés, y compris quand les tiers de rang 2 sont affichés.
    fireEvent.click(screen.getByRole('checkbox'))
    for (const [repere, nom] of [['T1', 'Hébergeur cloud critique'], ['Éditeur', 'Éditeur du cœur bancaire'], ['T3', 'Sous-traitant']]) {
      const ligne = legende.getByText(nom).closest('li')!
      expect(within(ligne).getByText(repere)).toBeInTheDocument()
      expect(screen.getByRole('button', { name: new RegExp(`^${repere} — ${nom}`) })).toBeInTheDocument()
    }
    expect(legende.getByRole('heading', { name: /Danger/ })).toBeInTheDocument()
    expect(legende.getByRole('heading', { name: /Veille/ })).toBeInTheDocument()
  })
})

describe('18 — registre d’informations', () => {
  const contrat = { id: 'a1', reference: 'C-1', prestataireNom: 'ACME', identifiant: null, pays: null, typeService: 'CLOUD', fonctionSupportee: null, criticite: 'CRITIQUE', dateDebut: null, dateFin: '2027-09-29T00:00:00.000Z', paysDonnees: null, sousTraitance: true, champsManquants: ['pays', 'strategieSortie'], tierId: 't1', questionnaire: [], ecosysteme: null }
  const liste = { completude: { total: 1, complets: 0, incomplets: 1, taux: 0 }, synthese: { arrangements: 1, prestataires: 1, critiques: 1, sousTraitance: 1, concentrationTop: { prestataire: 'ACME top', part: 1 }, expirentBientot: 0 }, tiersOptions: [], arrangements: [contrat] }
  beforeEach(() => { vi.stubGlobal('fetch', vi.fn(() => ok(liste))) })

  it('keep avec droit : export, import, ajout, compteurs, qualification, modifier, supprimer', async () => {
    render(<RegistreTicManager canManage />)
    expect(await screen.findByRole('link', { name: fr.registreTic.export })).toHaveAttribute('href', '/api/reglementaire/registre-tic?format=csv')
    for (const n of [fr.ticImport.open, fr.registreTic.add, fr.registreTic.qualif.evaluer, 'Modifier — C-1', 'Supprimer — C-1']) expect(screen.getByRole('button', { name: n })).toBeInTheDocument()
    for (const k of ['arrangements', 'prestataires', 'critiques', 'concentration', 'expirent', 'completude'] as const) expect(screen.getAllByText(fr.registreTic.kpi[k]).length).toBeGreaterThan(0)
    expect(screen.getByText('ACME top')).toBeInTheDocument()
  })
  it('lecture seule : export et qualification seulement', async () => {
    render(<RegistreTicManager canManage={false} />)
    await screen.findByText('C-1')
    expect(screen.getByRole('link', { name: fr.registreTic.export })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Modifier|Supprimer|Ajouter|Importer/ })).toBeNull()
  })
  it('date entière et localisée, liens en toutes lettres, champs manquants traduits, statut « Hors écosystème » conservé', async () => {
    render(<RegistreTicManager canManage />)
    const ligne = within((await screen.findByText('C-1')).closest('tr')!)
    expect(ligne.getByText('29/09/2027')).toBeInTheDocument()
    expect(ligne.getByText(fr.registreTic.tierLinked)).toBeInTheDocument()
    expect(ligne.getByText(fr.registreTic.champ.sousTraitance)).toBeInTheDocument()
    expect(ligne.getByText(/Pays du prestataire, Stratégie de sortie/)).toBeInTheDocument()
    expect(ligne.getByText(fr.registreTic.qualif.ecoAbsent)).toBeInTheDocument()
  })
  it('modifier : le focus va au formulaire, puis revient au bouton à l’annulation', async () => {
    render(<RegistreTicManager canManage />)
    const bouton = await screen.findByRole('button', { name: 'Modifier — C-1' })
    bouton.focus(); fireEvent.click(bouton)
    expect(document.activeElement).toBe(screen.getAllByRole('textbox')[0])
    fireEvent.click(screen.getByRole('button', { name: fr.cancel }))
    expect(document.activeElement).toBe(bouton)
  })
})

describe('39 — registre des traitements', () => {
  const traitement = { id: 't1', nom: 'Scoring', finalite: 'F', baseLegale: 'contrat', categoriesPersonnes: ['A'], categoriesDonnees: ['B'], destinataires: ['C'], transfertHorsUE: false, dureeConservation: '1 an', mesuresSecurite: ['M'], aipdStatut: null, evaluation: { complet: true, champsManquants: [], pia: { requis: true, niveau: 'REQUISE', motifs: ['EVALUATION'] }, alerteAipd: 'A_LANCER' } }
  const saisie = { responsableNom: 'Banque SA', responsableAdresse: '', responsableContact: 'c@b.fr', representantNom: '', representantContact: '', dpoNom: '', dpoContact: '' }
  const servir = (manquants: string[]) => vi.stubGlobal('fetch', vi.fn((u: string) => ok(u === '/api/ropa/identite'
    ? { saisie, designes: [], effective: { manquants } } : { traitements: [traitement], synthese: { total: 1, complets: 1, piaRequis: 1, aipdALancer: 1 } })))

  it('keep : export, ajout, traitements types, compteurs, suivi de l’AIPD, modifier, supprimer', async () => {
    servir([]); render(<RopaManager />)
    expect(await screen.findByRole('link', { name: fr.ropa.exporter })).toHaveAttribute('href', '/api/ropa/export')
    for (const n of [fr.ropa.add, fr.ropa.catalogue.open, 'Modifier — Scoring', 'Suivre l’AIPD Scoring']) expect(screen.getByRole('button', { name: n })).toBeInTheDocument()
    for (const k of [fr.ropa.kTotal, fr.ropa.kComplets]) expect(screen.getByText(k)).toBeInTheDocument()
    const confirmer = vi.fn(() => false); vi.stubGlobal('confirm', confirmer)
    fireEvent.click(screen.getByRole('button', { name: 'Plus d’actions — Scoring' }))
    fireEvent.click(screen.getByRole('menuitem', { name: fr.ropa.delete }))
    expect(confirmer).toHaveBeenCalledWith(fr.ropa.deleteConfirm)
  })
  it('identité incomplète : visible avant le registre', async () => {
    servir(['responsableNom']); render(<RopaManager />)
    const champ = await screen.findByRole('textbox', { name: fr.ropa.identite.responsable })
    expect(avant(champ, await screen.findByRole('table'))).toBe(true)
    expect(screen.getByText(fr.ropa.identite.manque)).toBeInTheDocument()
  })
  it('identité complète : repliée après le registre, contenu conservé ; une seule lecture', async () => {
    servir([]); render(<RopaManager />)
    const bouton = await screen.findByRole('button', { name: fr.ropa.identite.titre })
    expect(bouton).toHaveAttribute('aria-expanded', 'false')
    expect(avant(await screen.findByRole('table'), bouton)).toBe(true)
    expect(vi.mocked(fetch).mock.calls.filter(c => c[0] === '/api/ropa/identite')).toHaveLength(1)
    fireEvent.click(bouton)
    expect(screen.getByRole('textbox', { name: fr.ropa.identite.responsable })).toHaveValue('Banque SA')
  })
  it('obligation et avancement de l’AIPD dans deux colonnes distinctes', async () => {
    servir([]); render(<RopaManager />)
    const ligne = within((await screen.findByText('Scoring')).closest('tr')!)
    expect(ligne.getByText('AIPD requise').closest('td')).not.toBe(ligne.getByText('AIPD à lancer').closest('td'))
  })
})

describe('40 — registre IA', () => {
  const systeme = { id: 's1', nom: 'Tri', finalite: '', fournisseur: null, donnees: [], categoriesParticulieres: false, typeDecision: 'AIDE', interventionHumaine: null, usage: 'AUTRE', controlesBiais: null, derniereRevue: '2026-06-07T00:00:00.000Z', analyseId: null, aipdReference: null, statut: 'EN_SERVICE', classe: 'A_QUALIFIER', revueEnRetard: false, manquants: [] }
  const servir = (canManage: boolean) => vi.stubGlobal('fetch', vi.fn(() => ok({ canManage, systemes: [systeme], analyses: [], synthese: { total: 1, hautRisque: 0, revuesEnRetard: 0, aCompleter: 0 } })))

  it('keep avec droit : avertissement, compteurs, import, ajout, modifier ; suppression dans le menu de la ligne', async () => {
    servir(true); render(<RegistreIaManager />)
    for (const n of [fr.registreIa.importer, fr.registreIa.ajouter, 'Modifier — Tri']) expect(await screen.findByRole('button', { name: n })).toBeInTheDocument()
    expect(screen.getByText(fr.registreIa.avertissement)).toBeInTheDocument()
    for (const k of Object.values(fr.registreIa.synthese)) expect(screen.getByText(k)).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Plus d’actions — Tri' }))
    expect(screen.getByRole('menuitem', { name: 'Supprimer' })).toBeInTheDocument()
  })
  it('lecture seule : aucune action d’écriture, même dans un menu ; avertissement conservé', async () => {
    servir(false); render(<RegistreIaManager />)
    await screen.findByText('Tri')
    await waitFor(() => expect(screen.queryAllByRole('button')).toHaveLength(0))
    expect(screen.getByText(fr.registreIa.avertissement)).toBeInTheDocument()
  })
})
