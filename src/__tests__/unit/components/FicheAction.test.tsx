// Fiche d'une action (R2, R4, R5) : pourquoi, ajustements, suivi externe ; boutons selon les droits du serveur.
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import FicheAction from '@/components/plans/FicheAction'
import { fr } from '@/lib/i18n/fr'

vi.mock('@/lib/i18n/context', async () => {
  const { fr } = await import('@/lib/i18n/fr')
  return { useTranslation: () => ({ t: fr, locale: 'fr' }) }
})
vi.mock('next/link', () => ({ default: ({ href, children }: { href: string; children: React.ReactNode }) => <a href={href}>{children}</a> }))

const f = fr.plansActions.fiche
const aj = (o: Record<string, unknown>) => ({ id: 'j', intitule: 'x', motif: null, lienType: null, lienTargetId: null, lienRef: null, lienLabel: null, echeanceSouhaitee: null, statut: 'RETENU', nouveau: false, demandeurId: 'u2', demandeurNom: 'Léa Martin', vuLe: '2026-12-01T00:00:00Z', decideLe: null, motifRefus: null, createdAt: '2026-12-01T00:00:00Z', ...o })
const PLAN = {
  id: 'p1', titre: 'Déploiement du MFA', description: 'Comptes sensibles d’abord', porteur: 'DSI', echeance: '2027-03-31T00:00:00.000Z', priorite: 'MAJEUR', statut: 'EN_COURS',
  referenceInterne: 'SI-42', identifiantsExternes: [{ systeme: 'SAP', valeur: 'C-7' }], lienExterne: 'https://projets.example.org/42',
  liens: [{ id: 'l1', type: 'RISQUE', label: 'Rançongiciel', href: '/registre?item=r1' }, { id: 'l2', type: 'CONFORMITE', label: 'A.5.17', href: null }],
  ajustements: [
    aj({ id: 'j1', intitule: 'Couvrir la messagerie', motif: 'Compte piraté', statut: 'PROPOSE', nouveau: true, vuLe: null, echeanceSouhaitee: '2027-01-31T00:00:00.000Z' }),
    aj({ id: 'j2', intitule: 'Couvrir les administrateurs' }),
    aj({ id: 'j3', intitule: 'Former les équipes', statut: 'FAIT', lienType: 'RISQUE', lienTargetId: 'r9', lienLabel: 'Fuite de données', lienHref: '/registre?item=r9' }),
  ],
}
let droits = { modifier: true, repondre: true, avancer: true }
let echecEcriture = false
let estResponsable = true
const fetchMock = vi.fn(async (url: string, init?: RequestInit) => {
  if (init?.method && init.method !== 'GET' && !url.endsWith('/vu') && echecEcriture) return { ok: false, status: 403, json: async () => ({ error: 'forbidden' }) }
  return { ok: true, status: 200, json: async () => (init?.method ? {} : { plan: PLAN, droits, estResponsable }) }
})
beforeEach(() => { droits = { modifier: true, repondre: true, avancer: true }; echecEcriture = false; estResponsable = true; fetchMock.mockClear(); vi.stubGlobal('fetch', fetchMock) })
const base = '/api/organizations/o1/plans-actions/p1'
const ecritures = () => fetchMock.mock.calls.filter(c => c[1]?.method && !c[0].endsWith('/vu')).map(c => ({ url: c[0], method: c[1]!.method, corps: JSON.parse(String(c[1]!.body)) }))
const ouvrir = async () => {
  const onChange = vi.fn(), onClose = vi.fn()
  render(<FicheAction orgId="o1" planId="p1" onClose={onClose} onChange={onChange} />)
  await screen.findByRole('heading', { name: PLAN.titre })
  return { onChange, onClose }
}
const ligne = (texte: string) => screen.getByText(texte).closest('li')!

describe('FicheAction', () => {
  it('le responsable sans droit de gestion indique son avancement en un clic', async () => {
    droits = { modifier: false, repondre: true, avancer: true }
    const { onChange } = await ouvrir()
    const g = screen.getByRole('group', { name: f.indiquerAvancement })
    expect(within(g).getAllByRole('button').map(b => [b.textContent, b.getAttribute('aria-pressed')])).toEqual([['À faire', 'false'], ['En cours', 'true'], ['Fait', 'false']])
    fireEvent.click(within(g).getByRole('button', { name: 'En cours' }))
    expect(ecritures()).toEqual([])
    fireEvent.click(within(g).getByRole('button', { name: 'Fait' }))
    await waitFor(() => expect(ecritures()).toEqual([{ url: `${base}/avancement`, method: 'PATCH', corps: { statut: 'FAIT' } }]))
    await waitFor(() => expect(fetchMock.mock.calls.filter(c => c[0] === base).length).toBe(2))
    fireEvent.click(screen.getByRole('button', { name: fr.close }))
    expect(onChange).toHaveBeenCalled()
  })
  it('avancement : absent sans droit, et pour la gouvernance qui a « Modifier »', async () => {
    droits = { modifier: false, repondre: false, avancer: false }
    await ouvrir()
    expect(screen.queryByRole('group', { name: f.indiquerAvancement })).toBeNull()
  })
  it('chaque ajustement dit d’où il vient, avec un lien vers l’objet', async () => {
    await ouvrir()
    const li = ligne('Former les équipes')
    expect(li).toHaveTextContent(`${fr.plansActions.origines.risque} — Fuite de données`)
    expect(within(li).getByRole('link', { name: 'Fuite de données' })).toHaveAttribute('href', '/registre?item=r9')
  })
  it('montre l’action, ses origines, ses ajustements et son suivi externe', async () => {
    await ouvrir()
    expect(screen.getByText('DSI')).toBeInTheDocument()
    expect(screen.getByText('31/03/2027')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Rançongiciel' })).toHaveAttribute('href', '/registre?item=r1')
    expect(screen.queryByRole('link', { name: 'A.5.17' })).toBeNull()
    expect(ligne('Couvrir la messagerie')).toHaveTextContent('Compte piraté')
    expect(ligne('Couvrir la messagerie')).toHaveTextContent('Demandé par Léa Martin')
    expect(ligne('Couvrir la messagerie')).toHaveTextContent('Souhaité pour le 31/01/2027')
    expect(within(ligne('Couvrir la messagerie')).getByText(f.nouveau)).toBeInTheDocument()
    expect(screen.getByText('SI-42')).toBeInTheDocument()
    expect(screen.getByText('C-7')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: new RegExp(f.ouvrirLien) })).toHaveAttribute('rel', expect.stringContaining('noopener'))
  })

  it('un lien externe qui n’est pas https n’est jamais cliquable', async () => {
    fetchMock.mockImplementationOnce(async () => ({ ok: true, status: 200, json: async () => ({ plan: { ...PLAN, lienExterne: 'javascript:alert(1)' }, droits, estResponsable }) }))
    await ouvrir()
    expect(screen.queryByRole('link', { name: new RegExp(f.ouvrirLien) })).toBeNull()
  })

  it('signale l’ouverture (POST vu), puis la liste se met à jour à la fermeture', async () => {
    const { onChange } = await ouvrir()
    await waitFor(() => expect(fetchMock.mock.calls.some(c => c[0] === `${base}/vu` && c[1]?.method === 'POST')).toBe(true))
    fireEvent.click(screen.getByRole('button', { name: fr.close }))
    expect(onChange).toHaveBeenCalled()
  })

  it('ouverture par une autre personne : rien n’est marqué comme lu', async () => {
    estResponsable = false
    await ouvrir()
    expect(fetchMock.mock.calls.some(c => c[0].endsWith('/vu'))).toBe(false)
  })

  it('accepter, marquer fait', async () => {
    await ouvrir()
    fireEvent.click(within(ligne('Couvrir la messagerie')).getByRole('button', { name: new RegExp(f.accepter) }))
    await waitFor(() => expect(ecritures()).toContainEqual({ url: `${base}/ajustements/j1`, method: 'PATCH', corps: { statut: 'RETENU' } }))
    await waitFor(() => expect(within(ligne('Couvrir les administrateurs')).getByRole('button', { name: new RegExp(f.marquerFait) })).toBeEnabled())
    fireEvent.click(within(ligne('Couvrir les administrateurs')).getByRole('button', { name: new RegExp(f.marquerFait) }))
    await waitFor(() => expect(ecritures()).toContainEqual({ url: `${base}/ajustements/j2`, method: 'PATCH', corps: { statut: 'FAIT' } }))
  })

  it('refuser demande un motif', async () => {
    await ouvrir()
    fireEvent.click(within(ligne('Couvrir la messagerie')).getByRole('button', { name: new RegExp(f.refuser) }))
    const confirmer = screen.getByRole('button', { name: f.confirmerRefus })
    expect(confirmer).toBeDisabled()
    fireEvent.change(screen.getByLabelText(f.motif), { target: { value: 'Déjà couvert' } })
    fireEvent.click(confirmer)
    await waitFor(() => expect(ecritures()).toEqual([{ url: `${base}/ajustements/j1`, method: 'PATCH', corps: { statut: 'REFUSE', motifRefus: 'Déjà couvert' } }]))
  })

  it('ajouter un ajustement', async () => {
    await ouvrir()
    fireEvent.click(screen.getByRole('button', { name: f.ajouter }))
    fireEvent.change(screen.getByLabelText(f.intitule), { target: { value: 'Couvrir le VPN' } })
    fireEvent.change(screen.getByLabelText(f.raison), { target: { value: 'Audit' } })
    fireEvent.change(screen.getByLabelText(f.dateSouhaitee), { target: { value: '2027-02-15' } })
    fireEvent.click(screen.getByRole('button', { name: f.ajouterBouton }))
    await waitFor(() => expect(ecritures()).toEqual([{ url: `${base}/ajustements`, method: 'POST', corps: { intitule: 'Couvrir le VPN', motif: 'Audit', echeanceSouhaitee: '2027-02-15' } }]))
  })

  it('suivi externe : adresse https seulement', async () => {
    await ouvrir()
    fireEvent.click(screen.getByRole('button', { name: `${f.modifier} : ${f.suivi}` }))
    fireEvent.change(screen.getByLabelText(f.lienExterne), { target: { value: 'http://interne' } })
    expect(screen.getByRole('button', { name: f.enregistrer })).toBeDisabled()
    fireEvent.change(screen.getByLabelText(f.lienExterne), { target: { value: 'https://jira.example.org/A-1' } })
    fireEvent.change(screen.getByLabelText(`${fr.strategie.ui.valeur} 1`), { target: { value: 'C-8' } })
    fireEvent.click(screen.getByRole('button', { name: f.enregistrer }))
    await waitFor(() => expect(ecritures()).toHaveLength(1))
    expect(ecritures()[0]).toMatchObject({ url: base, method: 'PATCH', corps: { referenceInterne: 'SI-42', identifiantsExternes: [{ systeme: 'SAP', valeur: 'C-8' }], lienExterne: 'https://jira.example.org/A-1' } })
  })

  it('sans droit : lecture seule', async () => {
    droits = { modifier: false, repondre: false, avancer: false }
    await ouvrir()
    for (const nom of [f.accepter, f.refuser, f.marquerFait, f.ajouter, f.modifier]) expect(screen.queryByRole('button', { name: new RegExp(`^${nom}`) })).toBeNull()
  })

  it('échec d’écriture : annoncé, rien ne change', async () => {
    echecEcriture = true
    await ouvrir()
    fireEvent.click(within(ligne('Couvrir la messagerie')).getByRole('button', { name: new RegExp(f.accepter) }))
    expect(await screen.findByRole('alert')).toHaveTextContent(fr.apiErrors.forbidden)
    expect(within(ligne('Couvrir la messagerie')).getByText(f.statuts.PROPOSE)).toBeInTheDocument()
  })

  it('action introuvable : message clair', async () => {
    fetchMock.mockImplementationOnce(async () => ({ ok: false, status: 404, json: async () => ({}) }) as never)
    render(<FicheAction orgId="o1" planId="p1" onClose={() => {}} onChange={() => {}} />)
    expect(await screen.findByRole('alert')).toHaveTextContent(f.erreurChargement)
  })
})
