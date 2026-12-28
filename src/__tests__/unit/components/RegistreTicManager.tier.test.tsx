import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { readFileSync } from 'node:fs'
import { fr } from '@/lib/i18n/fr'
import RegistreTicManager from '@/components/RegistreTicManager'

vi.mock('@/lib/i18n/context', async () => {
  const { fr } = await import('@/lib/i18n/fr')
  return { useTranslation: () => ({ t: fr, locale: 'fr' }) }
})
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }), useSearchParams: () => new URLSearchParams() }))

const fetchMock = vi.fn()
const list = {
  active: true, canManage: true, completude: { total: 1, complets: 0, incomplets: 1, taux: 0 },
  synthese: { arrangements: 1, prestataires: 1, critiques: 0, sousTraitance: 0, concentrationTop: null, expirentBientot: 0 },
  tiersOptions: [{ id: 't1', nom: 'Acme Logiciels', lei: '549300ABCDEFGHIJ1234', pays: 'FR' }],
  arrangements: [{ id: 'a1', reference: 'C-1', prestataireNom: 'ACME', identifiant: null, pays: null, typeService: 'CLOUD', fonctionSupportee: null, criticite: 'NON_CRITIQUE', dateDebut: null, dateFin: null, paysDonnees: null, sousTraitance: false, champsManquants: [], tierId: 't1', questionnaire: [] }],
}
const ok = (body: unknown, status = 200) => Promise.resolve({ ok: status < 400, status, json: async () => body } as Response)
beforeEach(() => {
  fetchMock.mockReset(); vi.stubGlobal('fetch', fetchMock)
  fetchMock.mockImplementation((_u: string, init?: RequestInit) => (init?.method && init.method !== 'GET' ? ok({ id: 'new' }, 201) : ok(list)))
})

describe('RegistreTicManager — identité du tiers à la saisie', () => {
  it('l’arrangement rapproché l’indique dans la liste', async () => {
    render(<RegistreTicManager canManage />)
    expect(await screen.findByText('Identité de tiers rattachée')).toBeInTheDocument()
  })
  it('choisir une identité préremplit nom, LEI et pays seulement s’ils sont vides, et l’envoie avec la saisie', async () => {
    render(<RegistreTicManager canManage />)
    await screen.findByText('C-1')
    fireEvent.click(screen.getByRole('button', { name: /Ajouter un accord/ }))
    fireEvent.change(screen.getByLabelText('Identité du tiers (facultatif)'), { target: { value: 't1' } })
    const nom = screen.getAllByRole('textbox').find(el => (el as HTMLInputElement).required && (el as HTMLInputElement).value === 'Acme Logiciels') as HTMLInputElement
    expect(nom).toBeTruthy()
    fireEvent.change(screen.getAllByRole('textbox')[0], { target: { value: 'C-9' } })
    fireEvent.submit(nom.closest('form')!)
    await waitFor(() => expect(fetchMock.mock.calls.some(c => c[1]?.method === 'POST')).toBe(true))
    const body = JSON.parse(String(fetchMock.mock.calls.find(c => c[1]?.method === 'POST')![1].body))
    expect(body).toMatchObject({ reference: 'C-9', prestataireNom: 'Acme Logiciels', identifiant: '549300ABCDEFGHIJ1234', pays: 'FR', tierId: 't1' })
  })
  it('« Non rapproché » envoie tierId nul ; un nom déjà saisi n’est pas écrasé', async () => {
    render(<RegistreTicManager canManage />)
    await screen.findByText('C-1')
    fireEvent.click(screen.getByRole('button', { name: /Ajouter un accord/ }))
    const inputs = screen.getAllByRole('textbox')
    fireEvent.change(inputs[0], { target: { value: 'C-2' } }); fireEvent.change(inputs[1], { target: { value: 'Mon nom' } })
    fireEvent.change(screen.getByLabelText('Identité du tiers (facultatif)'), { target: { value: 't1' } })
    expect((screen.getAllByRole('textbox')[1] as HTMLInputElement).value).toBe('Mon nom')
    fireEvent.change(screen.getByLabelText('Identité du tiers (facultatif)'), { target: { value: '' } })
    fireEvent.submit(screen.getAllByRole('textbox')[0].closest('form')!)
    await waitFor(() => expect(fetchMock.mock.calls.some(c => c[1]?.method === 'POST')).toBe(true))
    expect(JSON.parse(String(fetchMock.mock.calls.find(c => c[1]?.method === 'POST')![1].body)).tierId).toBeNull()
  })
})

describe('RegistreTicManager — gravité des messages (UX-8)', () => {
  it('une erreur API de suppression s’affiche en alerte rouge (pas dans la boîte ambre), sans « Erreur » codé en dur', async () => {
    fetchMock.mockImplementation((_u: string, init?: RequestInit) => (init?.method === 'DELETE' ? ok({ error: 'boom' }, 500) : ok(list)))
    render(<RegistreTicManager canManage />)
    await screen.findByText('C-1')
    fireEvent.click(screen.getByRole('button', { name: 'Supprimer — C-1' }))
    fireEvent.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Supprimer' }))
    const alerte = await screen.findByRole('alert')
    expect(alerte).toHaveTextContent('boom')
    expect(screen.queryByRole('status')).toBeNull()
  })
})

// KO-D1 (recette v2 2026-12-16) : module coupé pendant la saisie → message traduit près du bouton d'envoi, saisie conservée.
describe('RegistreTicManager — module désactivé pendant la saisie', () => {
  it('« module_inactif » : message traduit dans le formulaire, près de « Enregistrer », saisie conservée', async () => {
    const { fr } = await import('@/lib/i18n/fr')
    fetchMock.mockImplementation((_u: string, init?: RequestInit) => (init?.method === 'POST' ? ok({ error: 'module_inactif' }, 404) : ok(list)))
    render(<RegistreTicManager canManage />)
    await screen.findByText('C-1')
    fireEvent.click(screen.getByRole('button', { name: /Ajouter un accord/ }))
    const inputs = screen.getAllByRole('textbox')
    fireEvent.change(inputs[0], { target: { value: 'CTR-T98835' } }); fireEvent.change(inputs[1], { target: { value: 'Prestataire X' } })
    const form = inputs[0].closest('form')!
    fireEvent.submit(form)
    const alerte = await within(form).findByRole('alert')
    expect(alerte).toHaveTextContent(fr.apiErrors.module_inactif)
    expect(alerte.textContent).not.toContain('module_inactif')
    expect(document.activeElement).toBe(alerte)
    expect((screen.getAllByRole('textbox')[0] as HTMLInputElement).value).toBe('CTR-T98835')
    expect((screen.getAllByRole('textbox')[1] as HTMLInputElement).value).toBe('Prestataire X')
  })
})

describe('RegistreTicManager — codes d’erreur de l’API traduits', () => {
  it.each(Object.entries(fr.registreTic.erreurs))('%s', async (code, message) => {
    fetchMock.mockImplementation((_u: string, init?: RequestInit) => (init?.method === 'POST' ? ok({ error: code }, 400) : ok(list)))
    render(<RegistreTicManager canManage />)
    await screen.findByText('C-1')
    fireEvent.click(screen.getByRole('button', { name: /Ajouter un accord/ }))
    const inputs = screen.getAllByRole('textbox')
    fireEvent.change(inputs[0], { target: { value: 'C-2' } }); fireEvent.change(inputs[1], { target: { value: 'Nom' } })
    fireEvent.submit(inputs[0].closest('form')!)
    expect(await screen.findByText(message)).toBeInTheDocument()
    expect(screen.queryByText(code)).toBeNull()
  })
  it('les codes renvoyés par les routes et la validation sont tous couverts', () => {
    const sources = ['src/app/api/reglementaire/registre-tic/route.ts', 'src/app/api/reglementaire/registre-tic/[id]/route.ts', 'src/lib/registre-tic.ts'].map(f => readFileSync(f, 'utf8')).join('\n')
    const codes = [...sources.matchAll(/(?:error: |return )'([a-z]+(?:_[a-z]+)*)'/g)].map(x => x[1])
    expect(codes).toContain('dates_incoherentes')
    const connus = [...Object.keys(fr.registreTic.erreurs), ...Object.keys(fr.apiErrors), 'reference_requise', 'prestataire_requis']
    expect(codes.filter(c => !connus.includes(c))).toEqual([])
  })
})
