// Refonte visuelle — vues 35, 36 et 38 : fonctions conservées, formulaires vides repliés sans perdre la saisie, codes expliqués.
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import HomologationsManager, { type HomologationRow } from '@/components/HomologationsManager'
import ReglementaireManager from '@/components/ReglementaireManager'
import DependancesCritiques from '@/components/DependancesCritiques'
import TestsResilienceManager from '@/components/TestsResilienceManager'
import { analyserDependances } from '@/lib/dependances-critiques'
import { piecesInitiales } from '@/lib/homologation'
import { fr } from '@/lib/i18n/fr'

vi.mock('@/lib/i18n/context', async () => {
  const { fr } = await import('@/lib/i18n/fr')
  return { useTranslation: () => ({ t: fr, locale: 'fr' }) }
})
const ok = (b: unknown) => Promise.resolve({ ok: true, status: 200, json: async () => b } as Response)
beforeEach(() => { window.history.replaceState(null, '', '/') })

describe('35 — homologations', () => {
  const row = (o: Partial<HomologationRow> = {}): HomologationRow => ({ id: 'h1', systeme: 'Portail', perimetre: null, statut: 'PREPARATION', etat: 'NON_DECIDEE', analyseId: 'a1', analyseNom: 'Analyse portail', preparePar: 'prep', autoriteId: null, dureeMois: 36, pieces: piecesInitiales(), reserves: [], dateDecision: null, dateFin: null, commentaireDecision: null, ...o })
  const rendre = (initial: HomologationRow[], userId: string, role: 'RSSI' | 'LECTEUR') => render(<HomologationsManager initial={initial} analyses={[]} membres={[]} userId={userId} role={role} />)
  it('validité et date de fin sont dans la même cellule', () => {
    rendre([row({ statut: 'HOMOLOGUE', etat: 'A_RENOUVELER', dateFin: '2027-05-03T00:00:00Z' })], 'u', 'RSSI')
    expect(screen.getByText('À renouveler').closest('td')).toHaveTextContent('03/05/2027')
    expect(screen.getByRole('link', { name: 'Analyse portail' })).toHaveAttribute('href', '/analyses/a1')
  })
  it('le dossier s’ouvre dans un volet : pièces, autorité, durée, enregistrer, présenter en commission ; rien à modifier en lecture seule', () => {
    const { unmount } = rendre([row()], 'prep', 'RSSI')
    fireEvent.click(screen.getByRole('button', { name: 'Ouvrir' }))
    const volet = within(screen.getByRole('dialog'))
    expect(volet.getAllByRole('checkbox')).toHaveLength(6)
    for (const l of [fr.homologation.autorite, fr.homologation.duree]) expect(volet.getByLabelText(l)).toBeInTheDocument()
    for (const b of [fr.homologation.save, fr.homologation.actions.COMMISSION]) expect(volet.getByRole('button', { name: b })).toBeInTheDocument()
    unmount()
    rendre([row()], 'x', 'LECTEUR')
    fireEvent.click(screen.getByRole('button', { name: 'Ouvrir' }))
    const lecture = within(screen.getByRole('dialog'))
    expect(lecture.queryByRole('button', { name: fr.homologation.save })).toBeNull()
    expect(lecture.queryByRole('button', { name: fr.homologation.actions.COMMISSION })).toBeNull()
    lecture.getAllByRole('checkbox').forEach(c => expect(c).toBeDisabled())
  })
  it('une pièce cochée et non enregistrée n’est pas perdue sur Échap', async () => {
    rendre([row()], 'prep', 'RSSI')
    fireEvent.click(screen.getByRole('button', { name: 'Ouvrir' }))
    fireEvent.click(screen.getAllByRole('checkbox')[0])
    fireEvent.keyDown(document, { key: 'Escape' })
    expect(await screen.findByRole('dialog', { name: fr.tierIdentity.quitterTitre })).toBeInTheDocument()
    expect(screen.getAllByRole('checkbox')[0]).toBeChecked()
  })
})

describe('36 — réglementaire', () => {
  const data = {
    active: true, canAssess: true, synthese: { evalues: 1, majeurs: 1, significatifs: 0, mineurs: 0 }, ldc: { nbIncidents: 9, perteBruteTotale: 814500, recuperationsTotales: 20000, perteNetteTotale: 794500 },
    incidents: [{ id: 'i1', intitule: 'DDoS', statut: 'OUVERT', dateSurvenance: null, montantBrut: null, recuperations: null, criteres: {}, evalue: true, classe: 'MAJEUR', declenches: ['duree'] }],
  }
  it('export, huit compteurs, classe et critères ; « Évaluer » seulement avec le droit', async () => {
    vi.stubGlobal('fetch', vi.fn(() => ok(data)))
    const { unmount } = render(<ReglementaireManager canAssess />)
    const r = fr.reglementaire
    expect(await screen.findByRole('link', { name: r.exportCsv })).toHaveAttribute('href', '/api/reglementaire/dora?format=csv')
    for (const l of [r.kpiMajeurs, r.kpiSignificatifs, r.kpiMineurs, r.kpiEvalues, r.ldcIncidents, r.ldcBrut, r.ldcRecup, r.ldcNet]) expect(screen.getByText(l), l).toBeInTheDocument()
    expect(screen.getByText(r.critereLabels.duree)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: r.assess })).toBeInTheDocument()
    unmount()
    render(<ReglementaireManager canAssess={false} />)
    await screen.findByText('DDoS')
    expect(screen.queryByRole('button', { name: r.assess })).toBeNull()
  })

  const u = (id: string, tiersNom: string) => ({ id, useCase: 'Paiement', tiersId: id, tiersNom, offre: 'Passerelle', criticite: 'CRITIQUE', couvert: false, evalue: true, exposeInternet: false, perimetrePci: false, avecSi: true, interconnexion: 'LIGNE_SPECIALISEE', hotes: [], contratSansSortie: false })
  const donnees = analyserDependances([{ id: 'p1', nom: 'Paiements', criticiteDora: 'CRITIQUE', proprietaire: 'DP', rtoMinutes: 480, rpoMinutes: 15, toleranceImpactMinutes: 1440, nbControles: 1, nbRisques: 2, nbIncidents12m: 0, usages: [u('u1', 'Alpha'), u('u2', 'Bêta')], dernierTest: { dureeRepriseMinutes: 150, date: '2026-09-01' }, scenarios: [] }])
  const l = fr.dependances
  it('formulaire de scénario replié, saisie conservée au repli ; absent sans droit', async () => {
    vi.stubGlobal('fetch', vi.fn(() => ok({ ...donnees, peutModifier: true })))
    const { unmount } = render(<DependancesCritiques peutVoir />)
    const bascule = await screen.findByRole('button', { name: l.nouveauScenario })
    expect(bascule).toHaveAttribute('aria-expanded', 'false')
    expect(screen.queryByRole('button', { name: l.ajouterScenario })).toBeNull()
    fireEvent.click(bascule)
    fireEvent.change(screen.getByLabelText(`${l.scenarioIntitule} — Paiements`), { target: { value: 'Panne' } })
    fireEvent.click(bascule); fireEvent.click(bascule)
    expect(screen.getByLabelText(`${l.scenarioIntitule} — Paiements`)).toHaveValue('Panne')
    expect(screen.getByRole('button', { name: l.ajouterScenario })).toBeInTheDocument()
    unmount()
    vi.stubGlobal('fetch', vi.fn(() => ok(donnees)))
    render(<DependancesCritiques peutVoir />)
    await screen.findByText('Paiements')
    expect(screen.queryByRole('button', { name: l.nouveauScenario })).toBeNull()
  })
  it('un même écart sur plusieurs tiers tient en une ligne et nomme chaque tiers ; date et durée localisées', async () => {
    vi.stubGlobal('fetch', vi.fn(() => ok(donnees)))
    render(<DependancesCritiques peutVoir />)
    const ecarts = await screen.findByRole('list', { name: `${l.ecarts} — Paiements` })
    expect(within(ecarts).getAllByText(new RegExp(l.codes.USAGE_SANS_CONTRAT))).toHaveLength(1)
    expect(within(ecarts).getByText(`${l.codes.USAGE_SANS_CONTRAT} — Alpha, Bêta`)).toBeInTheDocument()
    expect(screen.getByText(/01\/09\/2026 \(reprise constatée : 2,5 h\)/)).toBeInTheDocument()
  })
})

describe('38 — tests de résilience', () => {
  const liste = (canWrite: boolean) => ({
    annee: 2026, annees: [2026], canWrite,
    tests: [{ id: 't1', annee: 2026, intitule: 'Pentest', type: 'PENETRATION', statut: 'REALISE', fonctionCritique: true, independant: true, testeur: 'EXTERNE', perimetre: null, processusId: null, riskItemIds: [], datePrevue: null, dateRealisation: null, resultat: null, constats: [{ description: 'Injection SQL', severite: 2, corrige: false }] }],
    stats: { planifies: 1, realises: 1, tauxRealisation: 100, fonctionsCritiquesTestees: 1, nonIndependants: 0, constats: { total: 1, ouverts: 1, corriges: 0, ouvertsCritiques: 0 }, tlpt: { dernier: null, echeance: null, enRetard: false } },
  })
  const r = fr.testsResilience
  it('« FCI », « S2 » et « TLPT » sont expliqués, le code restant à côté ; l’action est avec son constat', async () => {
    vi.stubGlobal('fetch', vi.fn((url: string) => ok(url.startsWith('/api/tests') ? liste(true) : {})))
    render(<TestsResilienceManager />)
    const ligne = (await screen.findByText('Pentest')).closest('tr')!
    expect(within(ligne).getByText(`${r.fonctionCritique} (FCI)`)).toBeInTheDocument()
    expect(within(ligne).getByText(`${r.severite} 2 (S2)`)).toBeInTheDocument()
    expect(screen.getByText(r.types.TLPT)).toBeInTheDocument()
    const constat = within(ligne).getByText('Injection SQL').closest('li')!
    expect(within(constat).getByRole('button', { name: r.createAction })).toBeInTheDocument()
    for (const b of [r.edit, r.delete]) expect(within(ligne).getByRole('button', { name: b })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: r.add })).toBeInTheDocument()
    expect(screen.getByLabelText(r.annee)).toHaveValue('2026')
  })
  it('sans droit d’écriture : consultation seule', async () => {
    vi.stubGlobal('fetch', vi.fn((url: string) => ok(url.startsWith('/api/tests') ? liste(false) : {})))
    render(<TestsResilienceManager />)
    await screen.findByText('Pentest')
    for (const b of [r.add, r.edit, r.delete, r.createAction]) expect(screen.queryByRole('button', { name: b }), b).toBeNull()
    await waitFor(() => expect(screen.getByText(r.readOnly)).toBeInTheDocument())
  })
})
