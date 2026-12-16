// File de double validation : approuver, rejeter (motif obligatoire), annuler sa propre demande, erreurs traduites.
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import DemandesValidation from '@/components/DemandesValidation'

vi.mock('@/lib/i18n/context', async () => {
  const { fr } = await import('@/lib/i18n/fr')
  return { useTranslation: () => ({ t: fr, locale: 'fr' }) }
})
const base = { statut: 'EN_ATTENTE', createdAt: '2026-11-03T08:00:00Z', decideLe: null, motifDecision: null, commentaire: null, valideur: null }
const demandes = [
  { ...base, id: 'd1', type: 'SUPPRESSION_CONTRAT_TIC', libelle: 'C-CRIT — Hébergeur', demandeur: 'Alice', peutDecider: true, peutAnnuler: false },
  { ...base, id: 'd2', type: 'ACCEPTATION_RISQUE_REGISTRE', libelle: 'Fraude au virement', demandeur: 'Moi', peutDecider: false, peutAnnuler: true },
]
const fetchMock = vi.fn()
beforeEach(() => {
  fetchMock.mockReset()
  fetchMock.mockImplementation(async (url: string, init?: RequestInit) => ({ ok: true, json: async () => (init?.method === 'POST' ? { ok: true } : { demandes, enAttente: 1 }) }))
  vi.stubGlobal('fetch', fetchMock)
})
const posts = () => fetchMock.mock.calls.filter(c => c[1]?.method === 'POST')

describe('DemandesValidation', () => {
  it('liste les demandes ; approuver envoie la décision', async () => {
    render(<DemandesValidation />)
    expect(await screen.findByText('Suppression d’un contrat TIC critique ou important — C-CRIT — Hébergeur')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Approuver et exécuter' }))
    await waitFor(() => expect(posts()).toHaveLength(1))
    expect(posts()[0][0]).toBe('/api/validations/d1')
    expect(JSON.parse(posts()[0][1].body)).toMatchObject({ decision: 'APPROUVER' })
    expect(await screen.findByRole('status')).toHaveTextContent('l’action a été exécutée')
  })
  it('rejeter exige un motif', async () => {
    render(<DemandesValidation />)
    const rejeter = await screen.findByRole('button', { name: 'Rejeter' })
    expect(rejeter).toBeDisabled()
    fireEvent.change(screen.getByLabelText('Motif (obligatoire pour rejeter) — C-CRIT — Hébergeur'), { target: { value: 'Contrat encore utilisé' } })
    fireEvent.click(rejeter)
    await waitFor(() => expect(posts()).toHaveLength(1))
    expect(JSON.parse(posts()[0][1].body)).toEqual({ decision: 'REJETER', motif: 'Contrat encore utilisé' })
  })
  it('le demandeur annule sa demande ; erreur serveur traduite', async () => {
    fetchMock.mockImplementation(async (url: string, init?: RequestInit) => (init?.method === 'POST' ? { ok: false, json: async () => ({ error: 'demande_close' }) } : { ok: true, json: async () => ({ demandes, enAttente: 1 }) }))
    render(<DemandesValidation />)
    fireEvent.click(await screen.findByRole('button', { name: 'Annuler ma demande' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('Cette demande a déjà été tranchée.')
  })
  it('donnée golden : type, cible, étape et motif du signalement lisibles', async () => {
    const golden = [
      { ...base, id: 'g1', type: 'VALIDATION_4_YEUX', libelle: 'Analyse SI', cibleType: 'ANALYSE', etape: 2, etapes: 2, quatreYeux: true, motifSignalement: null, demandeur: 'Alice', peutDecider: true, peutAnnuler: false },
      { ...base, id: 'g2', type: 'REVUE_DONNEE', libelle: 'Panne messagerie', cibleType: 'INCIDENT', etape: null, motifSignalement: 'OBSOLETE', commentaire: 'Clos', demandeur: 'Bob', peutDecider: true, peutAnnuler: false },
    ]
    fetchMock.mockImplementation(async () => ({ ok: true, json: async () => ({ demandes: golden, enAttente: 2 }) }))
    render(<DemandesValidation />)
    expect(await screen.findByText('Validation qualité d’une donnée (quatre yeux) — Analyse SI')).toBeInTheDocument()
    expect(screen.getByText('Analyse de risques · Étape 2/2')).toBeInTheDocument()
    expect(screen.getByText('Incident')).toBeInTheDocument()
    expect(screen.getByText('Motif du signalement : Obsolète')).toBeInTheDocument()
  })
})

describe('DemandesValidation — audit UX B1 : étapes calculées, « quatre yeux » seulement dans le périmètre actif', () => {
  it('quatre yeux hors périmètre : libellé sans « quatre yeux », pas d’étape 1/1', async () => {
    const lignes = [{ ...base, id: 'g3', type: 'VALIDATION_4_YEUX', libelle: 'Fraude', cibleType: 'RISK_ITEM', etape: 1, etapes: 1, quatreYeux: false, motifSignalement: null, demandeur: 'Alice', peutDecider: true, peutAnnuler: false }]
    fetchMock.mockImplementation(async () => ({ ok: true, json: async () => ({ demandes: lignes, enAttente: 1 }) }))
    render(<DemandesValidation />)
    expect(await screen.findByText('Validation qualité d’une donnée — Fraude')).toBeInTheDocument()
    expect(screen.queryByText(/quatre yeux/)).toBeNull()
    expect(screen.getByText('Risque du registre')).toBeInTheDocument()
  })
  it('quatre yeux actif : « Étape 1/2 » calculée', async () => {
    const lignes = [{ ...base, id: 'g4', type: 'VALIDATION_4_YEUX', libelle: 'Panne', cibleType: 'INCIDENT', etape: 1, etapes: 2, quatreYeux: true, motifSignalement: null, demandeur: 'Alice', peutDecider: true, peutAnnuler: false }]
    fetchMock.mockImplementation(async () => ({ ok: true, json: async () => ({ demandes: lignes, enAttente: 1 }) }))
    render(<DemandesValidation />)
    expect(await screen.findByText('Validation qualité d’une donnée (quatre yeux) — Panne')).toBeInTheDocument()
    expect(screen.getByText('Incident · Étape 1/2')).toBeInTheDocument()
  })
})

describe('DemandesValidation — recette 2026-12-16 D-6 : valideur de l’étape 1 sur l’étape 2', () => {
  it('« Approuver » masqué, motif lisible à la place de « en attente d’une autre personne »', async () => {
    const lignes = [{ ...base, id: 'g5', type: 'VALIDATION_4_YEUX', libelle: 'Contrat', cibleType: 'CONTRAT_TIC', etape: 2, etapes: 2, quatreYeux: true, motifSignalement: null, demandeur: 'Alice', peutDecider: false, motifNonDecidable: 'valideur_deja_compte', peutAnnuler: false }]
    fetchMock.mockImplementation(async () => ({ ok: true, json: async () => ({ demandes: lignes, enAttente: 0 }) }))
    render(<DemandesValidation />)
    expect(await screen.findByText('Vous avez déjà validé cette donnée : une seconde personne doit la valider.')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Approuver et exécuter' })).toBeNull()
    expect(screen.queryByText(/Approuver/)).toBeNull()
  })
})

describe('DemandesValidation — chargement et erreur (UX-4)', () => {
  it('annonce le chargement en role=status', () => {
    fetchMock.mockImplementation(() => new Promise(() => {}))
    render(<DemandesValidation />)
    expect(screen.getByRole('status')).toHaveTextContent('Chargement…')
  })
  it('une erreur de chargement n’est pas « Aucune demande » : alerte et bouton Réessayer', async () => {
    fetchMock.mockImplementation(async () => ({ ok: false, json: async () => ({}) }))
    render(<DemandesValidation />)
    expect(await screen.findByRole('alert')).toHaveTextContent('Chargement impossible')
    expect(screen.queryByText('Aucune demande.')).toBeNull()
    fetchMock.mockImplementation(async () => ({ ok: true, json: async () => ({ demandes: [], enAttente: 0 }) }))
    fireEvent.click(screen.getByRole('button', { name: 'Réessayer' }))
    expect(await screen.findByText('Aucune demande.')).toBeInTheDocument()
    expect(screen.queryByRole('alert')).toBeNull()
  })
})
