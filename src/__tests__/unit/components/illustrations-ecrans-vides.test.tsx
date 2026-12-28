/** Écrans vides : chaque liste vide porte son dessin (V13–V32), V12 dès qu'un filtre est posé ; dessins d'en-tête et schéma MCP. */
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import type { ReactElement } from 'react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { fr } from '@/lib/i18n/fr'
import { LOCALES, getT } from '@/lib/i18n'
import { totauxRisques } from '../../helpers/totaux-risques'

const etat = vi.hoisted(() => ({ url: '', locale: 'fr' }))
vi.mock('next/navigation', () => ({ useSearchParams: () => new URLSearchParams(etat.url), usePathname: () => '/x', useRouter: () => ({ replace: vi.fn(), push: vi.fn(), refresh: vi.fn() }) }))
vi.mock('@/lib/i18n/context', async () => {
  const { getT } = await import('@/lib/i18n')
  return { useTranslation: () => ({ t: getT(etat.locale as 'fr'), locale: etat.locale }) }
})
vi.mock('@/components/Navbar', () => ({ default: () => null }))
vi.mock('@/components/AdminNav', () => ({ default: () => null }))
vi.mock('@/components/NouvelleAnalyseMenu', () => ({ default: () => <button>Nouvelle analyse</button> }))

import ApiKeysManager from '@/components/ApiKeysManager'
import AppetenceHistorique from '@/components/AppetenceHistorique'
import Cartographie from '@/components/Cartographie'
import ConformiteHeatmap from '@/components/ConformiteHeatmap'
import HomologationsManager from '@/components/HomologationsManager'
import McpActivity from '@/components/McpActivity'
import McpProposalsQueue from '@/components/McpProposalsQueue'
import PilotageGrc from '@/components/PilotageGrc'
import ProcessusManager from '@/components/ProcessusManager'
import RasRadView from '@/components/RasRadView'
import ReferentielEntites from '@/components/ReferentielEntites'
import RegistreIaManager from '@/components/RegistreIaManager'
import RegistreTicManager from '@/components/RegistreTicManager'
import ReglementaireManager from '@/components/ReglementaireManager'
import RopaManager from '@/components/RopaManager'
import SuiviRegulateurManager from '@/components/SuiviRegulateurManager'
import TestsResilienceManager from '@/components/TestsResilienceManager'
import TierIdentityPanel from '@/components/TierIdentityPanel'
import WebhooksManager from '@/components/WebhooksManager'
import StrategiesListe from '@/components/strategie/StrategiesListe'
import McpPropositionsPage from '@/app/mcp-propositions/page'

const actions = { total: 0, faits: 0, enCours: 0, aFaire: 0, enRetard: 0, tauxAvancement: 0 }
const VIDE: Record<string, unknown> = {
  '/api/grc/rollup': { active: true, orgCount: 1, modules: { incidents: false, controles: false, audit: false, appetit: false, kri: false, reglementaire: false }, consolide: { risques: totauxRisques({ total: 0, eleve: 0, moyen: 0, faible: 0, nonCote: 0 }), actions }, parOrg: [] },
  '/api/registre-ia': { canManage: true, systemes: [], analyses: [], synthese: { total: 0, hautRisque: 0, revuesEnRetard: 0, aCompleter: 0 } },
  '/api/reglementaire/registre-tic': { arrangements: [], tiersOptions: [], synthese: { total: 0, critiques: 0, sousTraitances: 0, interentites: 0, horsUE: 0 }, completude: { incomplets: 0, parChamp: {} } },
  '/api/reglementaire/dora': { active: true, incidents: [], canAssess: true, synthese: { evalues: 0, majeurs: 0, significatifs: 0, mineurs: 0 }, ldc: { nbIncidents: 0, perteBruteTotale: 0, recuperationsTotales: 0, perteNetteTotale: 0 } },
  '/api/reglementaire/suivi-regulateur': { active: true, constats: [], synthese: null, prochaineEcheance: null },
  '/api/tests-resilience': { annee: 2026, annees: [2026], canWrite: true, tests: [], stats: { planifies: 0, realises: 0, tauxRealisation: 0, fonctionsCritiquesTestees: 0, nonIndependants: 0, constats: { total: 0, ouverts: 0, corriges: 0, ouvertsCritiques: 0 }, tlpt: { dernier: null, echeance: null, enRetard: false } } },
  '/api/tier-registry': { active: true, orgId: 'o1', tiers: [], unlinkedArrangements: [], proposals: [], isAdmin: false, canManage: false },
  '/api/referentiel-entites': { entites: [], organisations: [], peutModifier: false, sourceVerite: 'MANUEL' },
  '/api/appetence/historique': { canWrite: false, tendances: [] },
  '/api/mcp-activity': { instanceActive: true, orgActive: true, parJour: [], cles: [], totaux: {}, propositions: {}, urlMcp: '' },
}
let reponses: Record<string, unknown> = VIDE
beforeEach(() => {
  etat.url = ''; etat.locale = 'fr'; reponses = VIDE
  window.history.replaceState(null, '', '/x')
  vi.stubGlobal('fetch', vi.fn((u: string) => { const c = String(u).split('?')[0]; return Promise.resolve({ ok: c in reponses, json: async () => reponses[c] ?? {} }) }))
})

/** Identifiants des dessins, chacun présent en clair et en sombre, tous décoratifs. */
const dessins = (racine: ParentNode = document) => {
  const images = [...racine.querySelectorAll('img[data-illustration]')]
  for (const i of images) expect(i).toHaveAttribute('alt', '')
  return [...new Set(images.map(i => i.getAttribute('data-illustration')!))]
}

const CAS: [string, () => ReactElement, string][] = [
  ['V13', () => <StrategiesListe role="ADMIN" />, fr.strategie.ui.vide],
  ['V14', () => <RopaManager />, fr.ropa.empty],
  ['V15', () => <RegistreIaManager />, fr.registreIa.vide],
  ['V16', () => <HomologationsManager initial={[]} analyses={[]} membres={[]} userId="u" role="ADMIN" />, fr.homologation.empty],
  ['V17', () => <RegistreTicManager canManage />, fr.registreTic.empty],
  ['V18', () => <ProcessusManager canEdit />, fr.processus.empty],
  ['V19', () => <TierIdentityPanel />, fr.tierIdentity.empty],
  ['V20', () => <ConformiteHeatmap rows={[]} refs={[]} orgCol="Organisation" emptyLabel="Aucun suivi" />, 'Aucun suivi'],
  ['V21', () => <SuiviRegulateurManager />, fr.suiviRegulateur.empty],
  ['V22', () => <TestsResilienceManager />, fr.testsResilience.empty],
  ['V23', () => <ReglementaireManager canAssess />, fr.reglementaire.empty],
  ['V24', () => <McpProposalsQueue />, fr.mcpProposals.empty],
  ['V25', () => <ApiKeysManager />, fr.apiKeys.empty],
  ['V25', () => <McpActivity />, fr.mcpActivite.aucune],
  ['V26', () => <Cartographie canPublish={false} />, fr.cartographie.empty],
  ['V27', () => <AppetenceHistorique />, fr.appetence.historique.empty],
  ['V30', () => <ReferentielEntites />, fr.entites.referentiel.vide],
  ['V32', () => <WebhooksManager />, fr.webhooks.empty],
]

describe('liste vide : le dessin du module accompagne le texte', () => {
  it.each(CAS)('%s', async (id, ecran, texte) => {
    render(ecran())
    expect(await screen.findByText(texte)).toBeInTheDocument()
    expect(dessins()).toEqual([id])
  })
})

describe('filtre sans résultat : V12', () => {
  it('propositions MCP : filtre de statut', async () => {
    render(<McpProposalsQueue />)
    await screen.findByText(fr.mcpProposals.empty)
    fireEvent.change(screen.getByLabelText(fr.mcpProposals.filtreStatut), { target: { value: 'REJETEE' } })
    await waitFor(() => expect(dessins()).toEqual(['V12']))
  })

  it('suivi du régulateur : recherche sans résultat', async () => {
    reponses = { ...VIDE, '/api/reglementaire/suivi-regulateur': { active: true, synthese: null, prochaineEcheance: null, constats: [{ id: 'c1', reference: 'R1', intitule: 'Constat', statut: 'OUVERT', criticite: 2, echeance: null }] } }
    render(<SuiviRegulateurManager />)
    fireEvent.change(await screen.findByRole('searchbox'), { target: { value: 'zzz' } })
    expect(await screen.findByText(fr.suiviRegulateur.filtres.noMatch)).toBeInTheDocument()
    expect(dessins()).toEqual(['V12'])
  })

  it('cartographie : filtres posés par l’URL', async () => {
    etat.url = 'statut=CLOS'
    render(<Cartographie canPublish={false} />)
    await screen.findByText(fr.cartographie.empty)
    expect(dessins()).toEqual(['V12'])
  })

  it.each([['', 'V26'], ['statut=OUVERT', 'V12']])('pilotage (« %s ») → %s', async (u, id) => {
    etat.url = u
    render(<PilotageGrc />)
    const cellule = (await screen.findByText(fr.pilotage.empty)).closest('td')!
    expect(dessins(cellule)).toEqual([id])
  })
})

describe('dessins d’en-tête : masqués sur téléphone', () => {
  it('pilotage : B1 avec les boutons d’origine', async () => {
    render(<PilotageGrc canCreateAnalyse />)
    const zone = (await screen.findByRole('button', { name: 'Nouvelle analyse' })).closest('[data-actions]') as HTMLElement
    expect(within(zone).getByRole('button', { name: fr.nav.exporter })).toBeInTheDocument()
    expect(dessins(zone)).toEqual(['B1'])
    zone.querySelectorAll('img').forEach(i => expect(i).toHaveClass('max-sm:hidden!'))
  })

  it('appétence : B3', () => {
    render(<RasRadView data={{ global: 'GRIS', modules: { registre: false, maturite: false, kri: false }, appetit: null, maturite: [], kri: null }} />)
    expect(dessins(document.querySelector('[data-actions]')!)).toEqual(['B3'])
  })
})

describe('schéma MCP', () => {
  it.each(LOCALES)('trois étapes lisibles, dessin décoratif (%s)', async l => {
    etat.locale = l
    render(<McpPropositionsPage />)
    const m = getT(l).mcpProposals
    const etapes = within(screen.getByRole('list', { name: m.etapesTitre })).getAllByRole('listitem')
    expect(etapes.map(e => e.textContent)).toEqual([m.etapeProposer, m.etapeAttendre, m.etapeAccepter])
    expect(dessins()).toContain('X1')
    await screen.findByText(m.empty)
  })
})
