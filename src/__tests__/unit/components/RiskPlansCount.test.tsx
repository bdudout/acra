/**
 * n° 43 : après l'ajout d'un plan d'action à un risque (phase Traitement), le compteur de la
 * ligne du risque et l'avertissement « Réduire sans mesure ni plan » se mettent à jour tout de
 * suite — RiskPlans / RiskMesures signalent leur nombre d'éléments au parent (onCount).
 */
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import RiskPlans from '@/components/RiskPlans'
import RiskActionsPanel from '@/components/RiskActionsPanel'
import ResponsableInput from '@/components/ResponsableInput'
import RiskMesures from '@/components/RiskMesures'

vi.mock('@/lib/i18n/context', async () => {
  const { fr } = await import('@/lib/i18n/fr')
  return { useTranslation: () => ({ t: fr, locale: 'fr' }) }
})

const fetchMock = vi.fn()
beforeEach(() => { fetchMock.mockReset(); vi.stubGlobal('fetch', fetchMock) })
const json = (d: unknown) => Promise.resolve({ ok: true, json: async () => d })

describe('RiskPlans — onCount', () => {
  it('signale le nombre chargé, puis le nouveau nombre après un ajout', async () => {
    let plans: { id: string; titre: string; statut: string; priorite: string }[] = []
    fetchMock.mockImplementation((_url: string, init?: RequestInit) => {
      if (init?.method === 'POST') { plans = [{ id: 'p1', titre: 'Chiffrer', statut: 'A_FAIRE', priorite: 'MAJEUR' }]; return json({ id: 'p1' }) }
      return json({ plans })
    })
    const onCount = vi.fn()
    render(<RiskPlans analyseId="a1" riskId="r1" editable onCount={onCount} />)
    await waitFor(() => expect(onCount).toHaveBeenLastCalledWith(0))
    fireEvent.change(screen.getAllByRole('textbox')[0], { target: { value: 'Chiffrer' } })
    fireEvent.click(screen.getByRole('button', { name: /Ajouter/ }))
    await waitFor(() => expect(onCount).toHaveBeenLastCalledWith(1))
  })
  it('statut refusé (action commune) : message traduit, état enregistré rétabli', async () => {
    fetchMock.mockImplementation((_url: string, init?: RequestInit) => init?.method === 'PATCH'
      ? Promise.resolve({ ok: false, status: 403, json: async () => ({ error: 'action_partagee' }) })
      : json({ plans: [{ id: 'p1', titre: 'Chiffrer', statut: 'A_FAIRE', priorite: 'MAJEUR' }] }))
    render(<RiskPlans analyseId="a1" riskId="r1" editable />)
    await screen.findByText('Chiffrer')
    fireEvent.change(screen.getAllByRole('combobox')[0], { target: { value: 'FAIT' } })
    expect(await screen.findByRole('alert')).toHaveTextContent('Cette action répond aussi à d’autres demandes')
    await waitFor(() => expect(screen.getAllByRole('combobox')[0]).toHaveValue('A_FAIRE'))
  })
  it('aucun signalement avant la fin du chargement (pas de 0 transitoire)', () => {
    fetchMock.mockImplementation(() => new Promise(() => {}))
    const onCount = vi.fn()
    render(<RiskPlans analyseId="a1" riskId="r1" editable onCount={onCount} />)
    expect(onCount).not.toHaveBeenCalled()
  })
})

describe('RiskPlans — action partagée', () => {
  it.each([['detachee', true], ['supprimee', false]])('après retrait (%s), dit si l’action reste au plan', async (effet, dit) => {
    fetchMock.mockImplementation((_u: string, init?: RequestInit) => json(init?.method === 'DELETE' ? { ok: true, effet } : { plans: [{ id: 'p1', titre: 'MFA', statut: 'A_FAIRE', priorite: 'MAJEUR' }] }))
    render(<RiskPlans analyseId="a1" riskId="r1" editable />)
    await screen.findByText('MFA')
    fireEvent.click(screen.getByRole('button', { name: /Supprimer|Retirer/ }))
    await waitFor(() => expect(screen.queryByText('MFA')).toBeNull())
    expect(screen.queryByText(/Elle reste dans le plan d’action/) !== null).toBe(dit)
  })
  it('suppression refusée (409) : le dit et garde la ligne, pour un risque d’analyse comme du registre', async () => {
    const refus = (liste: unknown) => fetchMock.mockImplementation((_u: string, init?: RequestInit) => init?.method === 'DELETE' ? Promise.resolve({ ok: false, status: 409, json: async () => ({ error: 'action_partagee' }) }) : json(liste))
    vi.stubGlobal('confirm', () => true)
    const verifier = async () => {
      fireEvent.click(await screen.findByRole('button', { name: /^Suppr|Retirer/ }))
      expect(await screen.findByRole('alert')).toHaveTextContent('Cette action répond aussi à d’autres demandes. Un gestionnaire du plan d’action peut la modifier.')
      expect(screen.getByText('MFA')).toBeInTheDocument()
    }
    refus({ plans: [{ id: 'p1', titre: 'MFA', statut: 'A_FAIRE', priorite: 'MAJEUR' }] })
    const { unmount } = render(<RiskPlans analyseId="a1" riskId="r1" editable />)
    await verifier(); unmount()
    refus({ actions: [{ id: 'p1', intitule: 'MFA', statut: 'A_FAIRE', statutEffectif: 'A_FAIRE' }] })
    render(<RiskActionsPanel riskId="r1" canEdit onChange={() => {}} />)
    await verifier()
  })
  it('cherche les actions proches dans l’organisation de l’analyse', async () => {
    fetchMock.mockImplementation(() => json({ plans: [], actions: [] }))
    render(<RiskPlans analyseId="a1" orgId="org-b" riskId="r1" editable />)
    fireEvent.change((await screen.findAllByRole('textbox'))[0], { target: { value: 'Déployer le MFA' } })
    await waitFor(() => expect(fetchMock.mock.calls.some(c => String(c[0]).startsWith('/api/organizations/org-b/plans-actions/proches'))).toBe(true))
    expect(fetchMock.mock.calls.some(c => c[0] === '/api/org/active')).toBe(false)
  })
})

describe('ResponsableInput', () => {
  const proposes = (c: HTMLElement) => [...c.querySelectorAll('option')].map(o => o.value)
  it('propose les membres « Nom <email> » après une frappe, et garde le texte libre', async () => {
    fetchMock.mockImplementation(() => json({ users: [{ name: 'Alice Martin', email: 'a@x.fr' }, { name: null, email: 'b@x.fr' }] }))
    const onChange = vi.fn()
    const { container, rerender } = render(<ResponsableInput value="" onChange={onChange} suggestions={['DSI']} aria-label="Responsable" />)
    expect(proposes(container)).toEqual(['DSI'])
    fireEvent.change(screen.getByLabelText('Responsable'), { target: { value: 'ali' } })
    expect(onChange).toHaveBeenCalledWith('ali')
    rerender(<ResponsableInput value="ali" onChange={onChange} suggestions={['DSI']} aria-label="Responsable" />)
    await waitFor(() => expect(proposes(container)).toEqual(['Alice Martin <a@x.fr>', 'b@x.fr', 'DSI']))
    expect(fetchMock.mock.calls.map(c => c[0])).toEqual(['/api/users/search?q=ali&moi=1'])
  })
  it('recherche refusée : simple champ texte', async () => {
    fetchMock.mockImplementation(() => Promise.resolve({ ok: false, status: 429, json: async () => ({}) }))
    const { container, rerender } = render(<ResponsableInput value="" onChange={() => {}} aria-label="Responsable" />)
    fireEvent.change(screen.getByLabelText('Responsable'), { target: { value: 'ali' } })
    rerender(<ResponsableInput value="ali" onChange={() => {}} aria-label="Responsable" />)
    await waitFor(() => expect(fetchMock).toHaveBeenCalled())
    expect(proposes(container)).toEqual([])
  })
})

describe('RiskMesures — onCount', () => {
  it('signale le nombre de mesures chargées', async () => {
    fetchMock.mockImplementation(() => json({ mesures: [{ id: 'm1', nom: 'MFA', efficacite: 3, statut: 'REALISE' }, { id: 'm2', nom: 'EDR', efficacite: 3, statut: 'REALISE' }] }))
    const onCount = vi.fn()
    render(<RiskMesures analyseId="a1" riskId="r1" editable={false} onCount={onCount} />)
    await waitFor(() => expect(onCount).toHaveBeenLastCalledWith(2))
  })
})
