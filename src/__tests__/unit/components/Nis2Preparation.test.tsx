// Écran « Préparation NIS 2 » : statut, six étapes, une action principale, lecture seule, DORA, vue groupe.
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { fr } from '@/lib/i18n/fr'
import type { OrganisationGroupe, PreparationVue } from '@/lib/nis2-preparation.server'

const nav = vi.hoisted(() => ({ refresh: vi.fn() }))
vi.mock('@/lib/i18n/context', async () => { const { fr } = await import('@/lib/i18n/fr'); return { useTranslation: () => ({ t: fr, locale: 'fr' }) } })
vi.mock('next/navigation', () => ({ useRouter: () => nav }))
import Nis2Preparation from '@/components/Nis2Preparation'
import { NAV_MODULES_CHANGES } from '@/lib/nav-modules-cache'

const n = fr.nis2Prep
const etapes = (e: Record<string, string> = {}) => (['statut', 'enregistrement', 'direction', 'mesures', 'incidents', 'plan'] as const).map(id => ({ id, etat: e[id] ?? 'a_faire' })) as PreparationVue['etapes']
const vue = (o: Partial<PreparationVue> = {}): PreparationVue => ({
  orgId: 'o1', nom: 'Mairie A', statut: 'IMPORTANTE', statutConfirmeLe: '2026-12-20T10:00:00.000Z', reponses: null,
  saisie: { preEnregistreLe: null, contactNom: null, contactEmail: null, mesuresApprouveesLe: null, directionFormeeLe: null, contactAnssiVerifieLe: null, exerciceLe: null },
  financiere: false, horsStatut: null, suiviEntites: false, recyfObligatoire: false, etapes: etapes({ statut: 'fait' }), prochaine: 'enregistrement', avancement: { faites: 1, total: 6 },
  mesures: { evalues: 0, total: 15, taux: 0, facultatifs: { evalues: 0, total: 5 }, referentiel: 'RECYF', nom: 'ReCyF', nis2Couvertes: null },
  ecarts: { total: 0, sansAction: 0 }, incidentsActive: false, delaisNis2Suivis: false, reglementaireActive: false, conformiteOrganisation: true, exercice: null, ...o,
})
const INDETERMINEE = { statut: 'A_DETERMINER' as const, statutConfirmeLe: null, etapes: etapes(), prochaine: 'statut' as const, avancement: { faites: 0, total: 6 } }
const props = { active: true, peutGerer: true, estAdmin: true, referentiels: [{ code: 'RECYF', nom: 'ReCyF' }, { code: 'ISO27001', nom: 'ISO/IEC 27001' }], groupe: null }
const fetchMock = vi.fn()
const envoye = () => JSON.parse(String(fetchMock.mock.calls.at(-1)![1].body))
beforeEach(() => { fetchMock.mockReset().mockResolvedValue(new Response('{"ok":true}', { status: 200 })); vi.stubGlobal('fetch', fetchMock); nav.refresh.mockReset(); window.location.hash = '' })
afterEach(cleanup)
const ligne = (id: keyof typeof n.etapes) => screen.getByRole('button', { name: new RegExp(n.etapes[id].nom), expanded: undefined }).closest('section')!

describe('parcours', () => {
  it('statut en haut, six lignes, une seule action principale, mention discrète', () => {
    const { container } = render(<Nis2Preparation vue={vue()} {...props} />)
    expect(screen.getAllByText(n.statuts.IMPORTANTE).length).toBeGreaterThan(0)
    expect(container.querySelectorAll('button[aria-expanded]')).toHaveLength(6)
    expect(container.querySelectorAll('.btn-primary')).toHaveLength(1)
    const lien = screen.getByRole('link', { name: n.ui.prochaine.replace('{etape}', n.etapes.enregistrement.nom) })
    expect(lien).toHaveAttribute('href', '#nis2-enregistrement')
    expect(screen.getByText(n.ui.mention)).toBeInTheDocument()
    fireEvent.click(lien)
    expect(ligne('enregistrement').querySelector('button[aria-expanded]')).toHaveAttribute('aria-expanded', 'true')
  })
  it('étape suivante avec un écran existant : l’action principale y mène', () => {
    render(<Nis2Preparation vue={vue({ etapes: etapes({ statut: 'fait', enregistrement: 'fait', direction: 'fait' }), prochaine: 'mesures' })} {...props} />)
    expect(screen.getByRole('link', { name: n.ui.prochaine.replace('{etape}', n.etapes.mesures.nom) })).toHaveAttribute('href', '/conformite/socle?ref=RECYF')
  })
  it('tout est fait : plus d’action principale', () => {
    const { container } = render(<Nis2Preparation vue={vue({ prochaine: null, avancement: { faites: 6, total: 6 } })} {...props} />)
    expect(container.querySelector('.btn-primary')).toBeNull()
    expect(screen.getByText(n.ui.termine)).toBeInTheDocument()
  })
  it('non concernée : seulement le statut', () => {
    const { container } = render(<Nis2Preparation vue={vue({ statut: 'NON_CONCERNEE', etapes: [], prochaine: null, avancement: { faites: 0, total: 0 } })} {...props} />)
    expect(container.querySelectorAll('button[aria-expanded]')).toHaveLength(1)
    expect(screen.getByText(n.ui.nonConcernee)).toBeInTheDocument()
    expect(container.querySelectorAll('h1')).toHaveLength(1); expect(container.querySelectorAll('h2')).toHaveLength(1); expect(container.querySelector('h3')).toBeNull()
  })
})

describe('aide au statut', () => {
  it('pose les questions utiles, suggère avec motif et article, n’enregistre qu’à la confirmation', async () => {
    render(<Nis2Preparation vue={vue(INDETERMINEE)} {...props} />)
    expect(screen.queryByLabelText(n.ui.question_secteur)).toBeNull()
    fireEvent.change(screen.getByLabelText(n.ui.question_type), { target: { value: 'ENTREPRISE' } })
    fireEvent.change(screen.getByLabelText(n.ui.question_secteur), { target: { value: 'ENERGIE' } })
    fireEvent.change(screen.getByLabelText(n.ui.question_effectif), { target: { value: 'PLUS_250' } })
    expect(screen.queryByLabelText(n.ui.question_finances)).toBeNull()
    expect(screen.getByText(n.ui.aideTaille)).toBeInTheDocument()
    const menu = vi.fn(); window.addEventListener(NAV_MODULES_CHANGES, menu)
    const s = screen.getByRole('status', { name: '' })
    expect(s).toHaveTextContent(n.statuts.ESSENTIELLE); expect(s).toHaveTextContent('10, 1° et 2°'); expect(s).toHaveTextContent(n.motifs.grandeEntreprise); expect(s).toHaveTextContent(n.reserves.decret)
    expect(fetchMock).not.toHaveBeenCalled()
    expect(screen.getByLabelText(n.ui.retenu)).toHaveValue('ESSENTIELLE')
    fireEvent.change(screen.getByLabelText(n.ui.retenu), { target: { value: 'IMPORTANTE' } })
    fireEvent.click(screen.getByRole('button', { name: n.ui.confirmer }))
    await waitFor(() => expect(nav.refresh).toHaveBeenCalled())
    expect(fetchMock.mock.calls[0][0]).toBe('/api/organizations/o1/nis2')
    expect(envoye()).toEqual({ statut: 'IMPORTANTE', reponses: { type: 'ENTREPRISE', secteur: 'ENERGIE', effectif: 'PLUS_250' } })
    expect(menu).toHaveBeenCalledTimes(1) // le menu se met à jour sans rechargement
    window.removeEventListener(NAV_MODULES_CHANGES, menu)
  })
  it('changer de type oublie les réponses devenues inutiles', async () => {
    render(<Nis2Preparation vue={vue({ ...INDETERMINEE, reponses: { type: 'ENTREPRISE', secteur: 'ENERGIE', effectif: 'PLUS_250' } })} {...props} />)
    fireEvent.change(screen.getByLabelText(n.ui.question_type), { target: { value: 'COMMUNAUTE_COMMUNES' } })
    fireEvent.click(screen.getByRole('button', { name: n.ui.confirmer }))
    await waitFor(() => expect(envoye()).toEqual({ statut: 'IMPORTANTE', reponses: { type: 'COMMUNAUTE_COMMUNES' } }))
  })
})

describe('saisies', () => {
  it('enregistrement : seuls les champs modifiés partent ; un champ vidé est effacé ; rien de changé, rien d’envoyé', async () => {
    render(<Nis2Preparation vue={vue({ saisie: { ...vue().saisie, contactEmail: 'a@b.fr', contactNom: 'Sam' } })} {...props} />)
    const l = within(ligne('enregistrement'))
    fireEvent.change(l.getByLabelText(n.ui.preEnregistreLe), { target: { value: '2026-12-01' } })
    fireEvent.change(l.getByLabelText(n.ui.contactEmail), { target: { value: '' } })
    const bouton = l.getByRole('button', { name: n.ui.enregistrer, hidden: true })
    fireEvent.click(bouton)
    expect(bouton).not.toBeDisabled() // le focus reste sur le bouton pendant l’envoi
    await waitFor(() => expect(envoye()).toEqual({ preEnregistreLe: '2026-12-01', contactEmail: null }))
    fireEvent.click(within(ligne('direction')).getByRole('button', { name: n.ui.enregistrer, hidden: true }))
    expect(fetchMock).toHaveBeenCalledTimes(1)
    expect(await l.findByText(n.ui.enregistre)).toBeInTheDocument()
  })
  it('refus du serveur : message sur le champ, saisie conservée', async () => {
    fetchMock.mockResolvedValue(new Response(JSON.stringify({ error: 'invalid_body', fields: ['contactEmail'] }), { status: 400 }))
    render(<Nis2Preparation vue={vue()} {...props} />)
    const l = within(ligne('enregistrement'))
    fireEvent.change(l.getByLabelText(n.ui.contactEmail), { target: { value: 'a@b' } })
    fireEvent.click(l.getByRole('button', { name: n.ui.enregistrer, hidden: true }))
    expect(await l.findByText(n.ui.erreurEmail)).toBeInTheDocument()
    expect(l.getByLabelText(n.ui.contactEmail)).toHaveValue('a@b')
    expect(l.getByLabelText(n.ui.contactEmail)).toHaveAttribute('aria-invalid', 'true')
    expect(nav.refresh).not.toHaveBeenCalled()
  })
  it('exercice déjà tracé : repris, pas de double saisie', () => {
    render(<Nis2Preparation vue={vue({ exercice: { le: '2026-11-03', test: true } })} {...props} />)
    const l = within(ligne('incidents'))
    expect(l.queryByLabelText(n.ui.exerciceLe)).toBeNull()
    expect(ligne('incidents')).toHaveTextContent('03/11/2026')
  })
  it('autre référentiel (R4) ; administration : rappel de l’art. 18', async () => {
    render(<Nis2Preparation vue={vue({ recyfObligatoire: true })} {...props} />)
    const l = within(ligne('mesures'))
    expect(l.getByText(n.ui.recyfObligatoire)).toBeInTheDocument()
    expect(l.getByText(n.ui.facultatifs.replace('{n}', '0').replace('{total}', '5'))).toBeInTheDocument()
    fireEvent.change(l.getByLabelText(n.ui.referentielSuivi), { target: { value: 'ISO27001' } })
    expect(fetchMock).not.toHaveBeenCalled()
    fireEvent.click(l.getByRole('button', { name: n.ui.enregistrer, hidden: true }))
    await waitFor(() => expect(envoye()).toEqual({ referentiel: 'ISO27001' }))
  })
})

it('ReCyF désactivé dans l’organisation : l’action principale mène à l’explication, pas à un autre référentiel', () => {
  render(<Nis2Preparation vue={vue({ prochaine: 'mesures' })} {...props} referentiels={[{ code: 'ISO27001', nom: 'ISO/IEC 27001' }]} />)
  expect(screen.getByRole('link', { name: n.ui.prochaine.replace('{etape}', n.etapes.mesures.nom) })).toHaveAttribute('href', '#nis2-mesures')
  expect(screen.getByText(n.ui.referentielInactif.replace('{ref}', 'ReCyF'))).toBeInTheDocument()
})

describe('délais NIS 2 non suivis', () => {
  it('administrateur : message et lien vers la configuration des incidents', () => {
    render(<Nis2Preparation vue={vue({ incidentsActive: true })} {...props} />)
    expect(ligne('incidents')).toHaveTextContent(n.ui.delaisInactifs)
    expect(screen.getByRole('link', { name: n.ui.lienDelais, hidden: true })).toHaveAttribute('href', '/incidents#configuration-incidents')
    expect(ligne('incidents')).not.toHaveTextContent(n.ui.demanderAdmin)
  })
  it('autres rôles : demander à l’administrateur, sans lien', () => {
    render(<Nis2Preparation vue={vue({ incidentsActive: true })} {...props} estAdmin={false} />)
    expect(ligne('incidents')).toHaveTextContent(`${n.ui.delaisInactifs} ${n.ui.demanderAdmin}`)
    expect(screen.queryByRole('link', { name: n.ui.lienDelais, hidden: true })).toBeNull()
  })
  it('délais suivis, ou module désactivé : pas de message', () => {
    const { rerender } = render(<Nis2Preparation vue={vue({ incidentsActive: true, delaisNis2Suivis: true })} {...props} />)
    expect(ligne('incidents')).not.toHaveTextContent(n.ui.delaisInactifs)
    rerender(<Nis2Preparation vue={vue()} {...props} />)
    expect(ligne('incidents')).not.toHaveTextContent(n.ui.delaisInactifs)
  })
})

describe('lecture seule, DORA, groupe', () => {
  it('lecteur : aucune saisie, aucune action, prochaine étape expliquée', () => {
    const { container } = render(<Nis2Preparation vue={vue()} {...props} peutGerer={false} estAdmin={false} />)
    expect(container.querySelectorAll('input, select, form, .btn-primary')).toHaveLength(0)
    expect(screen.getByText(n.ui.prochaineLecture.replace('{etape}', n.etapes.enregistrement.nom))).toBeInTheDocument()
    expect(screen.queryByRole('link', { name: /socle|évaluation/i })).toBeNull()
  })
  it('entité financière : bandeau et étapes 3 à 5 renvoyées vers DORA', () => {
    render(<Nis2Preparation vue={vue({ financiere: true, reglementaireActive: true, etapes: etapes({ statut: 'fait', direction: 'dora', mesures: 'dora', incidents: 'dora' }) })} {...props} />)
    expect(screen.getByText(n.ui.doraTitre)).toBeInTheDocument()
    expect(screen.getByRole('link', { name: n.ui.doraLien })).toHaveAttribute('href', '/reglementaire')
    for (const id of ['direction', 'mesures', 'incidents'] as const) { expect(ligne(id)).toHaveTextContent(n.ui.doraEtape); expect(ligne(id).querySelector('input')).toBeNull() }
  })
  it('assurance, autre entité financière : hors de la loi NIS 2, texte DORA cohérent', () => {
    render(<Nis2Preparation vue={vue({ financiere: true, statut: 'NON_CONCERNEE', etapes: [], prochaine: null, avancement: { faites: 0, total: 0 } })} {...props} />)
    expect(screen.getByText(n.ui.doraTexteHors)).toBeInTheDocument()
    expect(screen.queryByText(n.ui.doraTexte)).toBeNull()
  })
  it('bureau d’enregistrement : sans statut mais avec des obligations, jamais « rien à faire »', () => {
    render(<Nis2Preparation vue={vue({ statut: 'A_DETERMINER', statutConfirmeLe: null, horsStatut: 'BUREAU', reponses: { type: 'ENTREPRISE', secteur: 'BUREAU_ENREGISTREMENT' }, etapes: etapes({ statut: 'fait' }).slice(0, 2) })} {...props} />)
    expect(screen.getByText(n.ui.sansStatut)).toBeInTheDocument()
    expect(screen.getAllByText(n.motifs.bureauEnregistrement).length).toBeGreaterThan(0)
    expect(screen.queryByText(n.ui.nonConcernee)).toBeNull()
    expect(screen.queryByRole('button', { name: new RegExp(n.etapes.mesures.nom) })).toBeNull()
  })
  it('règlement (UE) 2024/2690, OIV, suivi par entité : mentions seulement si elles concernent l’organisation', () => {
    const { rerender } = render(<Nis2Preparation vue={vue()} {...props} />)
    for (const x of [n.ui.reglementExecution, n.ui.recyfOiv, n.ui.suiviEntites]) expect(screen.queryByText(x)).toBeNull()
    rerender(<Nis2Preparation vue={vue({ reponses: { type: 'OIV', secteur: 'SERVICES_TIC' }, suiviEntites: true })} {...props} />)
    for (const x of [n.ui.reglementExecution, n.ui.recyfOiv, n.ui.suiviEntites]) expect(screen.getByText(x)).toBeInTheDocument()
    expect(screen.getByRole('link', { name: n.ui.lienReglement, hidden: true })).toHaveAttribute('href', expect.stringContaining('eur-lex.europa.eu/eli/reg_impl/2024/2690'))
  })
  it('groupe : statut, avancement et prochaine étape de chaque organisation', () => {
    render(<Nis2Preparation vue={vue()} {...props} groupe={{ page: 2, pages: 3, lignes: [vue(), vue({ ...INDETERMINEE, orgId: 'o2', nom: 'Régie B' })] as OrganisationGroupe[] }} />)
    const t = within(screen.getByRole('table'))
    expect(t.getByRole('link', { name: n.ui.ouvrir.replace('{org}', 'Régie B') })).toHaveAttribute('href', '/conformite/nis2?org=o2')
    expect(t.getAllByRole('row')).toHaveLength(3)
    expect(screen.getByRole('link', { name: fr.pagination.suivante })).toHaveAttribute('href', '/conformite/nis2?org=o1&page=3')
    expect(screen.getByRole('link', { name: fr.pagination.precedente })).toHaveAttribute('href', '/conformite/nis2?org=o1&page=1')
  })
  it('autre organisation que l’active : elle devient active avant d’ouvrir son écran', async () => {
    const assign = vi.fn()
    vi.stubGlobal('location', { ...window.location, assign, hash: '', pathname: '/conformite/nis2' })
    render(<Nis2Preparation vue={vue({ prochaine: 'mesures' })} {...props} active={false} />)
    fireEvent.click(screen.getByRole('link', { name: n.ui.prochaine.replace('{etape}', n.etapes.mesures.nom) }))
    await waitFor(() => expect(assign).toHaveBeenCalledWith('/conformite/socle?ref=RECYF'))
    expect(fetchMock.mock.calls[0][0]).toBe('/api/org/active')
    expect(envoye()).toEqual({ orgId: 'o1' })
    vi.unstubAllGlobals()
  })
  it('Ctrl ou Cmd + clic : nouvel onglet, dans la bonne organisation', async () => {
    const onglet = { location: { href: '' }, close: vi.fn() }
    const open = vi.fn(() => onglet)
    vi.stubGlobal('open', open)
    const { rerender } = render(<Nis2Preparation vue={vue({ prochaine: 'mesures' })} {...props} active={false} />)
    const lien = () => screen.getByRole('link', { name: n.ui.prochaine.replace('{etape}', n.etapes.mesures.nom) })
    fireEvent.click(lien(), { metaKey: true })
    await waitFor(() => expect(onglet.location.href).toBe('/conformite/socle?ref=RECYF'))
    // Organisation déjà active : comportement normal du navigateur.
    rerender(<Nis2Preparation vue={vue({ prochaine: 'mesures' })} {...props} />)
    open.mockClear(); fireEvent.click(lien(), { ctrlKey: true })
    expect(open).not.toHaveBeenCalled()
    vi.unstubAllGlobals()
  })
})
