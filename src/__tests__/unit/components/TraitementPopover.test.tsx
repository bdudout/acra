import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent, waitFor } from '@testing-library/react'
import TraitementPopover, { type ExistingTraitement } from '@/components/TraitementPopover'

vi.mock('@/lib/i18n/context', async () => {
  const { fr } = await import('@/lib/i18n/fr')
  return {
  useTranslation: () => ({
    t: {
      conformite: {
        traitements: { plan_action: 'Plan d\'action', derogation: 'Dérogation', acceptation_risque: 'Acceptation' },
        traitementUI: {
          intitule: 'Intitulé', responsable: 'Responsable', echeance: 'Échéance', descriptionLabel: 'Description',
          niveauRisqueMaintenu: 'Maintenir', niveauRisque: 'Niveau', niveauRisquePh: 'Ex.',
          create: 'Créer', creating: '…', cancel: 'Annuler', covers: '{n} exigence(s)', error: 'Échec.',
          searchExisting: 'Rechercher…', update: 'Mettre à jour', lockedHint: 'Libellé verrouillé', newInstead: 'Nouveau',
          attachBtn: 'Rattacher', actionTag: 'action', linkActionHint: 'Action existante',
          promote: 'Promouvoir', promoteTag: 'à promouvoir', promoteHint: 'Action reprise',
          motifPh: 'Motif', mesuresPh: 'Mesures compensatoires', derogWorkflowHint: 'Avis RSSI', derogChampsRequis: 'Motif requis',
          dureeJours: 'Durée (jours)', dureeJoursPh: 'Durée',
          searchPlanAction: 'Rechercher un plan d\'action…', searchAcceptation: 'Rechercher une acceptation…', intituleDerog: 'Intitulé dérogation', porteur: 'Porteur',
        },
      },
      close: fr.close, plansActions: fr.plansActions, apiErrors: fr.apiErrors,
      riskActions: { priorite: 'Priorité', priorites: { CRITIQUE: 'Critique', MAJEUR: 'Majeure', MODERE: 'Modérée' } },
    },
  }),
}})

const existing: ExistingTraitement[] = [
  { id: 't1', type: 'PLAN_ACTION', intitule: 'Chiffrer les sauvegardes', refs: ['A.8.1', 'A.8.2'], responsable: 'DSI', echeance: '2026-06-01T00:00:00.000Z', description: 'Plan existant' },
  { id: 't2', type: 'DEROGATION', intitule: 'Dérogation VPN', refs: ['A.9.1'], responsable: 'RSSI' },
  { id: 't3', type: 'ACCEPTATION_RISQUE', intitule: 'Acceptation legacy', refs: ['A.7.1'], responsable: 'RSSI', echeance: '2026-06-01T00:00:00.000Z' },
]

// Route les fetch par URL + méthode ; `plans` = actions réelles, `promo` = promotables.
function mockFetch(plans: unknown[] = [], promo: unknown[] = []) {
  return vi.fn((url: string, opts?: { method?: string }) => {
    if (url.endsWith('/action-items/promotable')) return Promise.resolve({ ok: true, json: async () => ({ actions: promo }) })
    if (url.endsWith('/plans-actions')) return Promise.resolve({ ok: true, json: async () => ({ plans }) })
    return Promise.resolve({ ok: true, json: async () => ({}) })
  }) as unknown as typeof fetch
}

function setup(props: Partial<React.ComponentProps<typeof TraitementPopover>> = {}) {
  const onApplied = vi.fn()
  render(<TraitementPopover
    orgId="o1" referentiel="ISO27001" entite="" controlRef="A.5.1" controlNom="Politique"
    type="PLAN_ACTION" existing={existing} onApplied={onApplied} onClose={() => {}} {...props} />)
  return { onApplied }
}

describe('TraitementPopover — rattacher/mettre à jour', () => {
  beforeEach(() => { vi.restoreAllMocks() })

  it('crée un NOUVEAU plan d\'action = un vrai PlanAction (POST plans-actions + lien CONFORMITE + priorité)', async () => {
    const fetchMock = mockFetch()
    vi.stubGlobal('fetch', fetchMock)
    const { onApplied } = setup()
    fireEvent.click(screen.getByText('Créer'))
    await waitFor(() => expect(onApplied).toHaveBeenCalledWith('plan_action'))
    const post = (fetchMock as unknown as { mock: { calls: [string, { method?: string; body?: string }][] } }).mock.calls
      .find(c => c[0] === '/api/organizations/o1/plans-actions' && c[1]?.method === 'POST')
    expect(post).toBeTruthy()
    const body = JSON.parse(post![1].body!)
    expect(body.priorite).toBe('MAJEUR')
    expect(body.liens).toEqual([{ type: 'CONFORMITE', targetId: 'ISO27001', ref: 'A.5.1', label: 'Politique' }])
  })

  it('acceptation : sélectionner un traitement existant → PATCH conformité + addRef (libellé verrouillé)', async () => {
    const fetchMock = mockFetch()
    vi.stubGlobal('fetch', fetchMock)
    const onApplied = vi.fn()
    render(<TraitementPopover
      orgId="o1" referentiel="ISO27001" entite="" controlRef="A.5.1" controlNom="Politique"
      type="ACCEPTATION_RISQUE" existing={existing} onApplied={onApplied} onClose={() => {}} />)
    fireEvent.focus(screen.getByLabelText('Intitulé'))
    fireEvent.mouseDown(screen.getByText('Acceptation legacy'))
    const titre = screen.getByLabelText('Intitulé') as HTMLInputElement
    expect(titre.readOnly).toBe(true)
    expect(screen.getByText('Mettre à jour')).toBeInTheDocument()
    fireEvent.click(screen.getByText('Mettre à jour'))
    await waitFor(() => expect(onApplied).toHaveBeenCalled())
    const patch = (fetchMock as unknown as { mock: { calls: [string, { method?: string; body?: string }][] } }).mock.calls
      .find(c => c[0] === '/api/organizations/o1/conformite/traitements/t3' && c[1]?.method === 'PATCH')
    expect(patch).toBeTruthy()
    expect(JSON.parse(patch![1].body!).addRef).toBe('A.5.1')
  })

  it('rattache une ACTION réelle existante → PATCH plans-actions addLien CONFORMITE', async () => {
    const fetchMock = mockFetch([{ id: 'p9', titre: 'Revue des accès', porteur: 'RSSI', statut: 'EN_COURS', liens: [] }])
    vi.stubGlobal('fetch', fetchMock)
    const { onApplied } = setup()
    fireEvent.focus(screen.getByLabelText('Intitulé'))
    await screen.findByText('Revue des accès') // action chargée au montage
    fireEvent.mouseDown(screen.getByText('Revue des accès'))
    expect(screen.getByText('Rattacher')).toBeInTheDocument()
    fireEvent.click(screen.getByText('Rattacher'))
    await waitFor(() => expect(onApplied).toHaveBeenCalledWith('plan_action'))
    const patch = (fetchMock as unknown as { mock: { calls: [string, { method?: string; body?: string }][] } }).mock.calls
      .find(c => c[0] === '/api/organizations/o1/plans-actions/p9' && c[1]?.method === 'PATCH')
    expect(patch).toBeTruthy()
    const lien = JSON.parse(patch![1].body!).addLien
    expect(lien).toEqual({ type: 'CONFORMITE', targetId: 'ISO27001', ref: 'A.5.1', label: 'Politique' })
  })

  it('promotion : une mesure/incident sélectionné crée un PlanAction (CONFORMITE + lien d\'origine)', async () => {
    const fetchMock = mockFetch([], [{ key: 'MESURE:m1', titre: 'Chiffrer les sauvegardes', porteur: 'DSI', echeance: null, priorite: 'MAJEUR', statut: 'A_FAIRE', origine: 'risque', originLien: { type: 'ANALYSE', targetId: 'a1', label: 'Chiffrer les sauvegardes' } }])
    vi.stubGlobal('fetch', fetchMock)
    const { onApplied } = setup()
    fireEvent.focus(screen.getByLabelText('Intitulé'))
    await screen.findByText('Chiffrer les sauvegardes')
    fireEvent.mouseDown(screen.getByText('Chiffrer les sauvegardes'))
    expect(screen.getByText('Promouvoir')).toBeInTheDocument()
    fireEvent.click(screen.getByText('Promouvoir'))
    await waitFor(() => expect(onApplied).toHaveBeenCalledWith('plan_action'))
    const post = (fetchMock as unknown as { mock: { calls: [string, { method?: string; body?: string }][] } }).mock.calls
      .find(c => c[0] === '/api/organizations/o1/plans-actions' && c[1]?.method === 'POST')
    expect(post).toBeTruthy()
    const liens = JSON.parse(post![1].body!).liens
    expect(liens).toContainEqual({ type: 'CONFORMITE', targetId: 'ISO27001', ref: 'A.5.1', label: 'Politique' })
    expect(liens).toContainEqual({ type: 'ANALYSE', targetId: 'a1', label: 'Chiffrer les sauvegardes' })
  })

  it('type DÉROGATION → crée une dérogation FORMELLE (POST /api/derogations, portée CONTROLE)', async () => {
    const fetchMock = mockFetch()
    vi.stubGlobal('fetch', fetchMock)
    const onApplied = vi.fn()
    render(<TraitementPopover
      orgId="o1" referentiel="ISO27001" entite="" controlRef="A.5.1" controlNom="Politique"
      type="DEROGATION" existing={existing} onApplied={onApplied} onClose={() => {}} />)
    fireEvent.change(screen.getByPlaceholderText('Motif'), { target: { value: 'Contrainte technique' } })
    fireEvent.change(screen.getByPlaceholderText('Mesures compensatoires'), { target: { value: 'Surveillance renforcée' } })
    fireEvent.click(screen.getByText('Créer'))
    await waitFor(() => expect(onApplied).toHaveBeenCalledWith('derogation'))
    const post = (fetchMock as unknown as { mock: { calls: [string, { method?: string; body?: string }][] } }).mock.calls
      .find(c => c[0] === '/api/derogations' && c[1]?.method === 'POST')
    expect(post).toBeTruthy()
    const body = JSON.parse(post![1].body!)
    expect(body).toMatchObject({ portee: 'CONTROLE', referentiel: 'ISO27001', ref: 'A.5.1', motif: 'Contrainte technique', mesuresCompensatoires: 'Surveillance renforcée' })
  })
})

describe('accord du responsable exigé : rattacher ne couvre pas encore l’exigence', () => {
  beforeEach(() => { vi.restoreAllMocks() })
  const avecPatch = (reponse: { ok: boolean; corps: unknown }) => {
    const base = mockFetch([{ id: 'p1', titre: 'Action existante', liens: [] }])
    vi.stubGlobal('fetch', vi.fn((url: string, o?: RequestInit) =>
      o?.method === 'PATCH' ? Promise.resolve({ ok: reponse.ok, json: async () => reponse.corps }) : base(url, o)))
    const { onApplied } = setup()
    return { onApplied, rattacher: async () => {
      fireEvent.focus(screen.getByLabelText('Intitulé'))
      fireEvent.mouseDown(await screen.findByText('Action existante'))
      fireEvent.click(screen.getByText('Rattacher'))
    } }
  }
  it('ajustement proposé : message d’attente, exigence non marquée traitée', async () => {
    const { onApplied, rattacher } = avecPatch({ ok: true, corps: { plan: { id: 'p1' }, ajustement: { id: 'a1', statut: 'PROPOSE' } } })
    await rattacher()
    expect(await screen.findByText(/Demande envoyée/)).toBeInTheDocument()
    expect(onApplied).not.toHaveBeenCalled()
  })
  it('ajustement retenu : exigence traitée', async () => {
    const ok = avecPatch({ ok: true, corps: { ajustement: { id: 'a1', statut: 'RETENU' } } })
    await ok.rattacher()
    await waitFor(() => expect(ok.onApplied).toHaveBeenCalledWith('plan_action'))
  })
  it('refus du serveur : message traduit', async () => {
    const ko = avecPatch({ ok: false, corps: { error: 'origine_introuvable' } })
    await ko.rattacher()
    expect(await screen.findByText(/introuvable/)).toBeInTheDocument()
    expect(ko.onApplied).not.toHaveBeenCalled()
  })
})
