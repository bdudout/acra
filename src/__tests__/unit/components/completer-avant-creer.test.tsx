// R1 dans les quatre points de création : risque du registre, risque d'analyse, exigence de conformité, proposition IA.
// Le bouton principal devient « Compléter » et porte seul l'écriture.
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import RiskActionsPanel from '@/components/RiskActionsPanel'
import RiskPlans from '@/components/RiskPlans'
import TraitementPopover from '@/components/TraitementPopover'
import McpProposalsQueue from '@/components/McpProposalsQueue'
import { fr } from '@/lib/i18n/fr'

vi.mock('@/lib/i18n/context', async () => {
  const { fr } = await import('@/lib/i18n/fr')
  return { useTranslation: () => ({ t: fr, locale: 'fr' }) }
})
vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: vi.fn() }) }))

const p = fr.plansActions.proches
const MFA = { id: 'p1', titre: 'Déploiement du MFA', porteur: 'DSI', echeance: null, statut: 'EN_COURS', score: 0.8 }
const PROPOSITION = { id: 'm1', type: 'plan_action', targetType: 'ORGANISATION', targetId: 'o1', ancreNom: 'Org', createdAt: '2026-12-01T00:00:00Z', payload: { titre: 'Déployer le MFA', priorite: 'MAJEUR', statut: 'A_FAIRE' } }
const fetchMock = vi.fn(async (url: string, init?: RequestInit) => {
  const corps = init?.method && init.method !== 'GET' ? {}
    : url === '/api/org/active' ? { activeOrgId: 'o1' }
    : url.includes('/proches') ? { actions: [MFA] }
    : url.startsWith('/api/mcp-proposals') ? { proposals: [PROPOSITION] }
    : { actions: [], plans: [] }
  return { ok: true, status: 200, json: async () => corps }
})
beforeEach(() => { fetchMock.mockClear(); vi.stubGlobal('fetch', fetchMock) })
const ecritures = () => fetchMock.mock.calls.filter(c => c[1]?.method && c[1].method !== 'GET').map(c => ({ url: c[0], method: c[1]!.method, corps: JSON.parse(String(c[1]!.body)) }))
const completer = async () => fireEvent.click(await screen.findByRole('button', { name: `${p.completer} : ${MFA.titre}` }, { timeout: 2000 }))
const confirmer = () => fireEvent.click(screen.getByRole('button', { name: p.bouton }))

describe('Compléter avant de créer', () => {
  it('risque du registre', async () => {
    render(<RiskActionsPanel riskId="r1" canEdit onChange={() => {}} />)
    fireEvent.click(await screen.findByRole('button', { name: fr.riskActions.addBtn }))
    fireEvent.change(screen.getByPlaceholderText(fr.riskActions.intitulePlaceholder), { target: { value: 'Déployer le MFA' } })
    await completer()
    expect(ecritures()).toEqual([])
    // Le responsable, la priorité et le statut sont ceux de l'action complétée : ils ne sont plus demandés.
    expect(screen.queryByPlaceholderText(fr.riskActions.responsablePlaceholder)).toBeNull()
    confirmer()
    await waitFor(() => expect(ecritures()).toHaveLength(1))
    expect(ecritures()[0]).toMatchObject({ url: '/api/risk-items/r1/actions', method: 'POST', corps: { intitule: 'Déployer le MFA', completer: 'p1' } })
  })

  it('risque du registre : créer sans compléter reste possible en un geste', async () => {
    render(<RiskActionsPanel riskId="r1" canEdit onChange={() => {}} />)
    fireEvent.click(await screen.findByRole('button', { name: fr.riskActions.addBtn }))
    fireEvent.change(screen.getByPlaceholderText(fr.riskActions.intitulePlaceholder), { target: { value: 'Déployer le MFA' } })
    await screen.findByText(MFA.titre, {}, { timeout: 2000 })
    fireEvent.click(screen.getByRole('button', { name: fr.riskActions.add }))
    await waitFor(() => expect(ecritures()).toHaveLength(1))
    expect(ecritures()[0].corps).not.toHaveProperty('completer')
  })

  it('risque d’analyse', async () => {
    render(<RiskPlans analyseId="a1" riskId="r1" editable />)
    fireEvent.change(await screen.findByPlaceholderText(fr.risquesDirects.plansTitrePlaceholder), { target: { value: 'Déployer le MFA' } })
    await completer()
    expect(ecritures()).toEqual([])
    confirmer()
    await waitFor(() => expect(ecritures()).toHaveLength(1))
    expect(ecritures()[0]).toMatchObject({ url: '/api/analyses/a1/risques/r1/plans', method: 'POST', corps: { titre: 'Déployer le MFA', completer: 'p1' } })
  })

  it('exigence de conformité : ajustement avec le lien exact', async () => {
    const onApplied = vi.fn()
    render(<TraitementPopover orgId="o1" referentiel="ISO27001" entite="" controlRef="A.5.17" controlNom="Authentification" type="PLAN_ACTION" existing={[]} onApplied={onApplied} onClose={() => {}} />)
    fireEvent.change(screen.getByLabelText(fr.conformite.traitementUI.intitule), { target: { value: 'Déployer le MFA' } })
    await completer()
    expect(ecritures()).toEqual([])
    confirmer()
    await waitFor(() => expect(onApplied).toHaveBeenCalledWith('plan_action'))
    expect(ecritures()).toEqual([{ url: '/api/organizations/o1/plans-actions/p1/ajustements', method: 'POST', corps: { intitule: 'Déployer le MFA', lien: { type: 'CONFORMITE', targetId: 'ISO27001', ref: 'A.5.17', label: 'Authentification' } } }])
  })

  it('exigence de conformité : aucune suggestion pour une dérogation', async () => {
    render(<TraitementPopover orgId="o1" referentiel="ISO27001" entite="" controlRef="A.5.17" controlNom="Authentification" type="DEROGATION" existing={[]} onApplied={() => {}} onClose={() => {}} />)
    fireEvent.change(screen.getByLabelText(fr.conformite.traitementUI.intitule), { target: { value: 'Déployer le MFA' } })
    await new Promise(r => setTimeout(r, 500))
    expect(fetchMock.mock.calls.some(c => c[0].includes('/proches'))).toBe(false)
  })

  it('proposition IA de plan d’action', async () => {
    render(<McpProposalsQueue />)
    await completer()
    expect(ecritures()).toEqual([])
    confirmer()
    await waitFor(() => expect(ecritures()).toHaveLength(1))
    expect(ecritures()[0]).toEqual({ url: '/api/mcp-proposals/m1', method: 'PATCH', corps: { action: 'accept', completer: 'p1' } })
  })
})
