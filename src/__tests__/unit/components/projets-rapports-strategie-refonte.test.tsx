// Refonte 2026-12, lot G (vues 30-34, 41-43) : actions conservées (keep) avec leurs droits, zones repliées toujours montées, libellés.
import { resumeRisquesResiduels } from '@/lib/acceptation-residuels'
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { readFileSync } from 'node:fs'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import ProjetsManager from '@/components/ProjetsManager'
import NouveauProjet360 from '@/components/NouveauProjet360'
import ProjetPresentation, { type ProjetVue } from '@/components/projet360/ProjetPresentation'
import AccessPanel from '@/components/AccessPanel'
import ResidualRisksPanel from '@/components/ResidualRisksPanel'
import StrategiesListe from '@/components/strategie/StrategiesListe'
import StrategieDetail from '@/components/strategie/StrategieDetail'
import RapportsManager from '@/components/RapportsManager'
import RapportView from '@/components/RapportView'
import DemandesValidation from '@/components/DemandesValidation'
import { fr } from '@/lib/i18n/fr'

vi.mock('@/lib/i18n/context', async () => {
  const { fr } = await import('@/lib/i18n/fr')
  return { useTranslation: () => ({ t: fr, locale: 'fr' }) }
})
vi.mock('@/lib/i18n/use-ebios-data', async () => {
  const { getEbiosData } = await import('@/lib/ebios-data-i18n')
  return { useEbiosData: () => ({ ...getEbiosData('fr'), SECTEURS_ACTIVITE: ['Santé', 'Autre'] }) }
})
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }), usePathname: () => '/', useSearchParams: () => new URLSearchParams() }))

const fetchMock = vi.fn()
const ok = (b: unknown) => ({ ok: true, status: 200, json: async () => b })
beforeEach(() => { localStorage.clear(); fetchMock.mockReset(); fetchMock.mockImplementation(async () => ok({})); vi.stubGlobal('fetch', fetchMock) })
const guide = () => screen.getByText(fr.exemples.guideTitle).closest('details')!

const projets = [{ id: 'p1', nom: 'Refonte portail', statut: 'EN_COURS', risques: 7, updatedAt: '2026-09-20T00:00:00.000Z' }]

describe('30 — projets', () => {
  it('titre et lancement dans l’en-tête, aide repliée, recherche, statut, vue et export visibles', () => {
    render(<ProjetsManager projets={projets} canCreate />)
    const entete = screen.getByRole('heading', { level: 1, name: fr.projets.title }).closest('header')!
    expect(within(entete).getByRole('link', { name: fr.projets.launch })).toHaveAttribute('href', '/projets/nouveau')
    expect(guide().open).toBe(false)
    expect(screen.getByLabelText(fr.projets.search)).toBeInTheDocument()
    expect(screen.getByLabelText(fr.projets.statutFilter)).toBeInTheDocument()
    expect(screen.getByRole('group', { name: fr.vueListe.label })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: fr.projets.exportPortefeuille })).toHaveAttribute('href', '/api/projets/portefeuille?format=xlsx&lang=fr')
    expect(screen.getByText(fr.projet360.associerCyber.bouton)).toBeInTheDocument()
  })
  it('sans droit de création : ni lancement ni association ; l’export reste', () => {
    render(<ProjetsManager projets={projets} canCreate={false} />)
    expect(screen.queryByRole('link', { name: fr.projets.launch })).toBeNull()
    expect(screen.queryByText(fr.projet360.associerCyber.bouton)).toBeNull()
    expect(screen.getByRole('link', { name: fr.projets.exportPortefeuille })).toBeInTheDocument()
  })
})

describe('32 — nouveau projet', () => {
  it('bouton inactif expliqué ; choix par famille repliés mais montés ; plafond explicite', () => {
    render(<NouveauProjet360 maxPatterns={12} />)
    const creer = screen.getByRole('button', { name: fr.projets.create })
    const motif = document.getElementById(creer.getAttribute('aria-describedby')!)!
    for (const champ of [fr.projets.nom, fr.newAnalysis.sector, fr.patternsArchi.title]) expect(motif).toHaveTextContent(champ)
    fireEvent.change(screen.getByLabelText(fr.projets.nom), { target: { value: 'Portail' } })
    expect(motif).not.toHaveTextContent(fr.projets.nom)
    expect(document.querySelectorAll('input[data-pattern-code]').length).toBeGreaterThan(20)
    expect(screen.getAllByRole('button', { expanded: false }).length).toBeGreaterThan(0)
    expect(screen.getByText('0 choix retenu(s), 12 au maximum')).toBeInTheDocument()
    fireEvent.change(screen.getByRole('combobox', { name: /secteur/i }), { target: { value: 'Santé' } })
    fireEvent.click(screen.getByRole('checkbox', { name: /SI standard/ }))
    expect(creer).toBeEnabled()
    expect(creer).not.toHaveAttribute('aria-describedby')
    expect(screen.getByRole('link', { name: fr.projets.cancel })).toHaveAttribute('href', '/projets')
  })
})

const acces = { analyseId: 'p1', statut: 'EN_COURS', ownerId: 'u', ownerName: 'Camille', ownerEmail: 'c@x.fr', currentUserId: 'u', currentUserRole: 'ANALYSTE' as const, canManage: true, canSubmit: true, canApprove: false }
const residuels = { analyseId: 'p1', statut: 'EN_ATTENTE', le: null, commentaire: null, canAct: true, locale: 'fr', statutAnalyse: 'EN_COURS', risquesHref: '/r', resume: resumeRisquesResiduels([{ niveauResiduel: 9 }]) }
const projet = {
  id: 'p1', nom: 'Migration', statut: 'EN_COURS', secteur: 'Banque / Finance', patterns: [], perimetre: null, objectifs: null, analyses: [],
  synthese: { total: 1, aTraiter: 1, acceptables: 0, paliers: [{ label: 'Critique', couleur: '#ef4444', brut: 1, actuel: 1, residuel: 0 }], principaux: [{ id: 'r1', nom: 'Fuite', niveau: 12, domaine: null, palier: { label: 'Critique', couleur: '#ef4444' } }] },
  matrice: [{ id: 'r1', nom: 'Fuite', domaine: 'CYBER', brut: { g: 4, v: 4 }, actuel: { g: 4, v: 3 }, residuel: { g: 2, v: 2 } }], scale: null,
  indicateurs: { plans: { total: 0, faits: 0, avancement: null, enRetard: 0, sansPorteur: 0, sansEcheance: 0 }, risquesATraiterSansPlan: 1, residuelsHorsAppetit: 0, miseEnService: null },
  miseEnService: null, meteo: { valeur: 'NUAGE', le: null },
} as unknown as ProjetVue

describe('31 — détail du projet', () => {
  it('météo sous la matrice, libellé entier affiché ; actions et validations présentes', async () => {
    render(<ProjetPresentation projet={projet} canEdit canCreateCyber validation={{ access: acces, residuels }} />)
    const l = fr.projet360.presentation
    const matrice = screen.getByRole('region', { name: l.matrice })
    const ind = screen.getByRole('region', { name: l.indicateurs })
    expect(matrice.compareDocumentPosition(ind) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    expect(within(ind).getByText(l.meteo.NUAGE, { selector: 'p' })).toBeInTheDocument()
    expect(within(ind).getByLabelText(l.meteoChoisir)).toHaveValue('NUAGE')
    expect(within(matrice).getAllByRole('tab')).toHaveLength(3)
    expect(screen.getByRole('link', { name: l.exportPptx })).toHaveAttribute('href', '/api/projets/p1/export?lang=fr')
    expect(screen.getByRole('link', { name: l.modifier })).toBeInTheDocument()
    expect(screen.getByText(fr.projet360.associerCyber.bouton)).toBeInTheDocument()
    const val = screen.getByRole('region', { name: l.validation })
    expect(within(val).getByRole('button', { name: fr.access.submitBtn })).toBeInTheDocument()
    // Collaborateurs repliés dans le projet, contenu monté.
    const repli = within(val).getByRole('button', { name: new RegExp(fr.access.collaboTitle) })
    expect(repli).toHaveAttribute('aria-expanded', 'false')
    expect(within(val).getByPlaceholderText(fr.access.inviteEmailPh)).not.toBeVisible()
    fireEvent.click(repli)
    expect(within(val).getByPlaceholderText(fr.access.inviteEmailPh)).toBeVisible()
    // Décision verrouillée : boutons neutres, motif relié.
    const accepter = within(val).getByRole('button', { name: fr.residualRisks.accept })
    expect(accepter).toBeDisabled()
    expect(accepter.className).not.toMatch(/bg-green/)
    expect(document.getElementById(accepter.getAttribute('aria-describedby')!)).toHaveTextContent(fr.residualRisks.blocked.ANALYSE_NON_SOUMISE)
    await screen.findByRole('region', { name: fr.projet360.plansPriorite.title })
  })
  it('lecture seule : ni modification, ni association, ni réglage de la météo', () => {
    render(<ProjetPresentation projet={projet} canEdit={false} canCreateCyber={false} />)
    const l = fr.projet360.presentation
    expect(screen.queryByRole('link', { name: l.modifier })).toBeNull()
    expect(screen.queryByText(fr.projet360.associerCyber.bouton)).toBeNull()
    expect(screen.queryByLabelText(l.meteoChoisir)).toBeNull()
    expect(screen.queryByLabelText(l.miseEnService)).toBeNull()
  })
  it('synthèse d’analyse inchangée : sans les nouvelles options, accès ouverts et boutons de couleur', () => {
    render(<><AccessPanel {...acces} /><ResidualRisksPanel {...residuels} /></>)
    expect(screen.getByPlaceholderText(fr.access.inviteEmailPh)).toBeVisible()
    expect(screen.getByRole('button', { name: fr.residualRisks.accept }).className).toMatch(/bg-green-700/)
    expect(screen.getByRole('button', { name: fr.residualRisks.refuse }).className).toMatch(/bg-red-600/)
  })
})

describe('33 / 34 — stratégies', () => {
  it('liste : période, version et statut côte à côte ; création selon le droit', async () => {
    fetchMock.mockImplementation(async () => ok({ strategies: [{ id: 's1', titre: 'Cyber 2027', type: 'CYBER', statut: 'VALIDEE', version: 2, periodeDebut: null, periodeFin: null, referenceInterne: null }] }))
    const { unmount } = render(<StrategiesListe role="RSSI" />)
    await screen.findByRole('link', { name: 'Cyber 2027' })
    const u = fr.strategie.ui
    expect(screen.getAllByRole('columnheader').map(c => c.textContent)).toEqual([u.colTitre, u.colType, u.colPeriode, u.colVersion, u.colStatut, u.colReference])
    expect(screen.getByRole('button', { name: u.nouvelle })).toBeInTheDocument()
    unmount()
    render(<StrategiesListe role="AUDITEUR" />)
    await screen.findByRole('link', { name: 'Cyber 2027' })
    expect(screen.queryByRole('button', { name: u.nouvelle })).toBeNull()
  })
  const detail = (statut: string) => fetchMock.mockImplementation(async (url: string) => url === '/api/strategies/s1' ? ok({ cadreFige: true, strategie: {
    id: 's1', titre: 'Cyber 2027', type: 'CYBER', statut, version: 1, description: null, periodeDebut: null, periodeFin: null, referenceInterne: null, identifiantsExternes: null,
    valideeLe: '2027-01-10T09:00:00.000Z', valideeParNom: 'Alice',
    axes: [{ id: 'a1', ordre: 0, titre: 'Protéger', description: null, objectifs: [{ id: 'o1', axeId: 'a1', titre: 'MFA', indicateur: null, cible: null, echeance: null, kriId: null }], rattachements: [{ id: 'r1', axeId: 'a1', sourceType: 'AUDIT', sourceId: 'c1', provenance: 'MANUEL' }] }],
  } }) : ok({}))
  it('détail validé : un seul encart d’état, boutons figés reliés au même motif, trois onglets, rattachements', async () => {
    detail('VALIDEE')
    render(<StrategieDetail id="s1" role="RSSI" />)
    const u = fr.strategie.ui
    fireEvent.click(await screen.findByRole('tab', { name: u.onglets.cadre }))
    const motif = await screen.findByText(u.cadreFigeInfo)
    expect(motif.parentElement!.textContent).toBe(`Version validée le 10/01/2027 par Alice.${u.cadreFigeInfo}`)
    for (const nom of [u.ajouterAxe, u.ajouterObjectif, 'Modifier Protéger', 'Supprimer Protéger', 'Modifier MFA', 'Supprimer MFA']) {
      const b = screen.getByRole('button', { name: nom })
      expect(b).toBeDisabled()
      expect(b).toHaveAttribute('aria-describedby', motif.id)
    }
    expect(screen.getAllByRole('tab').map(o => o.textContent)).toEqual([u.onglets.cadre, u.onglets.feuilleRoute, u.onglets.historique])
    for (const nom of [u.nouvelleVersion, u.archiver, u.modifierIdentifiants]) expect(screen.getByRole('button', { name: nom })).toBeEnabled()
    expect(screen.getByRole('button', { name: /^Retirer/ })).toBeEnabled()
  })
})

describe('41 — rapports', () => {
  const ligne = (code: string, axe: string) => ({ code, axe, nature: 'RAPPORT', destinataires: ['RSSI'], frequence: 'MENSUEL', derniereEdition: null, prochaineEcheance: null, editionCode: code, arretable: true })
  const editions = Array.from({ length: 8 }, (_, i) => ({ id: `e${i}`, code: 'R-INC-1', statut: 'BROUILLON', periodeDebut: '2026-09-01T00:00:00.000Z', periodeFin: '2026-09-30T00:00:00.000Z', createdAt: '2026-10-01T09:00:00.000Z' }))
  const api = (canWrite: boolean) => fetchMock.mockImplementation(async () => ok({ editions, disponibles: [{ code: 'R-INC-1' }], canWrite, isAdmin: false, livrableDora: true, catalogue: { STRATEGIQUE: [ligne('R-INC-1', 'STRATEGIQUE')], OPERATIONNEL: [], REGLEMENTAIRE: [ligne('R-INC-2', 'REGLEMENTAIRE')] } }))
  it('mêmes largeurs de colonnes pour chaque axe ; éditions avant le catalogue, les plus récentes d’abord visibles', async () => {
    api(true)
    render(<RapportsManager />)
    const catalogue = await screen.findByRole('region', { name: fr.rapports.catalogueVue.titre })
    const grilles = within(catalogue).getAllByRole('table').map(x => x.querySelector('colgroup')?.innerHTML)
    expect(grilles).toHaveLength(2)
    expect(grilles[0]).toBeTruthy()
    expect(grilles[0]).toBe(grilles[1])
    const eds = screen.getByRole('region', { name: fr.rapports.editionsTitre })
    expect(eds.compareDocumentPosition(catalogue) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    expect(within(eds).getAllByRole('link', { name: fr.rapports.actions.voir })).toHaveLength(6)
    fireEvent.click(within(eds).getByRole('button', { name: 'Afficher les 8 éditions' }))
    expect(within(eds).getAllByRole('link', { name: fr.rapports.actions.voir })).toHaveLength(8)
    expect(screen.getByRole('button', { name: fr.rapports.generer })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: fr.rapports.livrableDora.telecharger })).toBeInTheDocument()
    expect(guide().open).toBe(false)
  })
  it('sans droit d’écriture : ni génération ni arrêt', async () => {
    api(false)
    render(<RapportsManager />)
    await screen.findByText(fr.rapports.lecteur)
    expect(screen.queryByRole('button', { name: fr.rapports.generer })).toBeNull()
    expect(screen.queryByRole('button', { name: new RegExp(fr.rapports.catalogueVue.arreter) })).toBeNull()
  })
})

describe('42 — rapport', () => {
  const edition = (o = {}) => ({ id: 'e1', code: 'R-INC-1', statut: 'BROUILLON', periodeDebut: '2026-09-01T00:00:00.000Z', periodeFin: '2026-09-30T00:00:00.000Z', createdById: 'u1', canWrite: true, destinataires: [],
    contenu: { code: 'R-INC-1', periode: { debut: '2026-09-01', fin: '2026-09-30' }, genereLe: '2026-10-02T12:00:00.000Z', deviseReference: 'EUR', sections: [{ id: 'synthese', blocs: [{ type: 'kpis', items: [{ cle: 'total', valeur: 3 }] }] }] }, ...o })
  it('PDF et impression ont des verbes distincts ; anonymisation et sorties ensemble, hors impression, et reprises dans les liens', async () => {
    fetchMock.mockImplementation(async () => ok(edition()))
    render(<RapportView id="e1" />)
    const pdf = await screen.findByRole('link', { name: 'Télécharger le PDF' })
    const barre = pdf.closest('.print\\:hidden')!
    const masque = within(barre as HTMLElement).getByRole('checkbox', { name: fr.rapports.masquer })
    expect(within(barre as HTMLElement).getByRole('button', { name: 'Imprimer' })).toBeInTheDocument()
    fireEvent.click(masque)
    expect(pdf).toHaveAttribute('href', '/api/rapports/e1/export?format=pdf&lang=fr&masque=1')
    expect(screen.getByRole('link', { name: fr.rapports.actions.excel })).toHaveAttribute('href', '/api/rapports/e1/export?lang=fr&masque=1')
    for (const a of [fr.rapports.actions.relire, fr.rapports.actions.regenerer, fr.rapports.actions.supprimer]) expect(screen.getByRole('button', { name: a }).closest('.print\\:hidden')).toBeTruthy()
    expect(screen.getByRole('link', { name: fr.rapports.actions.retour }).closest('.print\\:hidden')).toBeTruthy()
    expect(screen.getByRole('region', { name: 'Synthèse' }).className).toMatch(/break-inside-avoid/)
  })
  it('relu : valider et renvoyer ; lecteur : aucune action de cycle, sorties conservées', async () => {
    fetchMock.mockImplementation(async () => ok(edition({ statut: 'RELU' })))
    const { unmount } = render(<RapportView id="e1" />)
    expect(await screen.findByRole('button', { name: fr.rapports.actions.valider })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: fr.rapports.actions.renvoyer })).toBeInTheDocument()
    unmount()
    fetchMock.mockImplementation(async () => ok(edition({ statut: 'RELU', canWrite: false })))
    render(<RapportView id="e1" />)
    expect(await screen.findByRole('link', { name: 'Télécharger le PDF' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: fr.rapports.actions.valider })).toBeNull()
  })
})

describe('43 — validations', () => {
  const base = { createdAt: '2026-11-03T08:00:00Z', commentaire: null, demandeur: 'Alice', type: 'SUPPRESSION_CONTRAT_TIC' }
  const demandes = [
    { ...base, id: 'd1', libelle: 'À trancher', statut: 'EN_ATTENTE', decideLe: null, motifDecision: null, valideur: null, peutDecider: true, peutAnnuler: false },
    { ...base, id: 'd2', libelle: 'Déjà vue', statut: 'REJETEE', decideLe: '2026-11-04T08:00:00Z', motifDecision: 'Contrat utilisé', valideur: 'Bob', peutDecider: false, peutAnnuler: false },
  ]
  it('demandes à traiter et décisions passées séparées ; motif de rejet conservé', async () => {
    fetchMock.mockImplementation(async (u: string) => ok({ demandes: u.includes('toutes') ? demandes : demandes.slice(0, 1) }))
    render(<DemandesValidation />)
    const attente = await screen.findByRole('region', { name: fr.doubleValidation.sectionAttente })
    expect(within(attente).getByRole('button', { name: fr.doubleValidation.approuver })).toBeEnabled()
    expect(within(attente).getByRole('button', { name: fr.doubleValidation.rejeter })).toBeDisabled()
    expect(screen.queryByRole('region', { name: fr.doubleValidation.sectionPassees })).toBeNull()
    fireEvent.click(screen.getByRole('checkbox', { name: fr.doubleValidation.historique }))
    const passees = await screen.findByRole('region', { name: fr.doubleValidation.sectionPassees })
    expect(within(passees).getByText(/Contrat utilisé/)).toBeInTheDocument()
    expect(within(passees).queryByRole('button')).toBeNull()
  })
  it('état vide expliqué', async () => {
    fetchMock.mockImplementation(async () => ok({ demandes: [] }))
    render(<DemandesValidation />)
    expect(await screen.findByText(fr.doubleValidation.aucune)).toBeInTheDocument()
    await waitFor(() => expect(screen.getByText(fr.doubleValidation.videAide)).toBeInTheDocument())
  })
})

it('pages du lot : cadre commun de 1180 px', () => {
  for (const p of ['projets/page', 'projets/[id]/page', 'projets/nouveau/page', 'strategie/page', 'strategie/[id]/page', 'rapports/page', 'rapports/[id]/page', 'validations/page']) {
    expect(readFileSync(`src/app/${p}.tsx`, 'utf8'), p).toMatch(/<main id="main-content" className="cadre py-8">/)
  }
})
