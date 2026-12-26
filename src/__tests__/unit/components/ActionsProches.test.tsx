// « Compléter avant de créer » (docs/specs/plan-action-unique.md, R1) : pendant la saisie du titre, ACRA montre les
// actions ouvertes proches ; en choisir une n'écrit rien (le formulaire confirme) et créer reste possible en un geste.
import { useState } from 'react'
import { act, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import ActionsProches, { type ActionProche } from '@/components/ActionsProches'
import { fr } from '@/lib/i18n/fr'

vi.mock('@/lib/i18n/context', async () => {
  const { fr } = await import('@/lib/i18n/fr')
  return { useTranslation: () => ({ t: fr, locale: 'fr' }) }
})

const p = fr.plansActions.proches
const MFA: ActionProche = { id: 'p1', titre: 'Déploiement du MFA', porteur: 'DSI', echeance: '2027-03-31T00:00:00.000Z', statut: 'EN_COURS', score: 0.8 }
let actions: ActionProche[] = []
const fetchMock = vi.fn(async (url: string, _init?: RequestInit) => ({ ok: true, json: async () => (url === '/api/org/active' ? { activeOrgId: 'o9' } : { actions }) }))
const appels = () => fetchMock.mock.calls.map(c => String(c[0]))

function Hote({ orgId, onChange }: { orgId?: string; onChange?: (a: ActionProche | null) => void }) {
  const [titre, setTitre] = useState('')
  const [choix, setChoix] = useState<ActionProche | null>(null)
  return <>
    <input aria-label="Titre" value={titre} onChange={e => setTitre(e.target.value)} />
    <ActionsProches orgId={orgId} titre={titre} selection={choix} onSelection={a => { setChoix(a); onChange?.(a) }} />
  </>
}
const saisir = (v: string) => fireEvent.change(screen.getByLabelText('Titre'), { target: { value: v } })
const attendre = (ms: number) => act(async () => { await vi.advanceTimersByTimeAsync(ms) })

beforeEach(() => { actions = [MFA]; fetchMock.mockClear(); vi.stubGlobal('fetch', fetchMock); vi.useFakeTimers() })
afterEach(() => { vi.useRealTimers() })

describe('ActionsProches', () => {
  it('attend 4 caractères et une courte pause avant de chercher', async () => {
    render(<Hote orgId="o1" />)
    saisir('MFA'); await attendre(1000)
    expect(fetchMock).not.toHaveBeenCalled()
    saisir('Déployer'); await attendre(200)
    saisir('Déployer le MFA'); await attendre(200)
    expect(fetchMock).not.toHaveBeenCalled()
    await attendre(200)
    expect(appels()).toEqual([`/api/organizations/o1/plans-actions/proches?titre=${encodeURIComponent('Déployer le MFA')}`])
    expect(screen.getByText('Déploiement du MFA')).toBeInTheDocument()
    expect(screen.getByRole('status')).toHaveTextContent(p.une)
  })

  it('compléter puis revenir à la création : aucune écriture', async () => {
    const onChange = vi.fn()
    render(<Hote orgId="o1" onChange={onChange} />)
    saisir('Déployer le MFA'); await attendre(400)
    fireEvent.click(screen.getByRole('button', { name: `${p.completer} : ${MFA.titre}` }))
    expect(onChange).toHaveBeenLastCalledWith(MFA)
    expect(screen.getByText(p.choisie.replace('{titre}', MFA.titre))).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: p.creer }))
    expect(onChange).toHaveBeenLastCalledWith(null)
    expect(fetchMock.mock.calls.every(c => !c[1]?.method || c[1].method === 'GET')).toBe(true)
  })

  it('rien à proposer, ou refus du serveur : le formulaire reste inchangé', async () => {
    actions = []
    render(<Hote orgId="o1" />)
    saisir('Déployer le MFA'); await attendre(400)
    expect(screen.queryByRole('button')).toBeNull()
    fetchMock.mockImplementationOnce(async () => ({ ok: false, json: async () => ({ error: 'forbidden' }) }) as never)
    saisir('Déployer le MFA partout'); await attendre(400)
    expect(screen.queryByRole('button')).toBeNull()
  })

  it('sans organisation fournie : celle de la session', async () => {
    render(<Hote />)
    saisir('Déployer le MFA'); await attendre(400)
    expect(appels()[0]).toBe('/api/org/active')
    expect(appels()[1]).toContain('/api/organizations/o9/plans-actions/proches')
  })

  it('une réponse tardive ne remplace pas la recherche courante', async () => {
    const resolutions: ((v: unknown) => void)[] = []
    fetchMock.mockImplementation((() => new Promise(r => resolutions.push(r))) as never)
    render(<Hote orgId="o1" />)
    saisir('Ancienne recherche'); await attendre(400)
    saisir('Nouvelle recherche'); await attendre(400)
    await act(async () => { resolutions[1]({ ok: true, json: async () => ({ actions: [{ ...MFA, id: 'n', titre: 'Résultat récent' }] }) }) })
    await act(async () => { resolutions[0]({ ok: true, json: async () => ({ actions: [{ ...MFA, id: 'a', titre: 'Résultat ancien' }] }) }) })
    expect(screen.getByText('Résultat récent')).toBeInTheDocument()
    expect(screen.queryByText('Résultat ancien')).toBeNull()
  })
})
