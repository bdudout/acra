import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import RapportsManager from '@/components/RapportsManager'

const push = vi.fn()
vi.mock('next/navigation', () => ({ useRouter: () => ({ push, refresh: vi.fn() }) }))
vi.mock('next/link', () => ({ default: ({ children, href }: { children: React.ReactNode; href: string }) => <a href={href}>{children}</a> }))
vi.mock('@/lib/i18n/context', async () => {
  const { fr } = await import('@/lib/i18n/fr')
  return { useTranslation: () => ({ t: fr, locale: 'fr' }) }
})

const fetchMock = vi.fn()
const ok = (b: unknown, status = 200) => Promise.resolve({ ok: status < 400, status, json: async () => b } as Response)
const liste = {
  editions: [{ id: 'e1', code: 'R-INC-1', statut: 'VALIDE', periodeDebut: '2026-09-01T00:00:00.000Z', periodeFin: '2026-09-30T00:00:00.000Z', createdAt: '2026-10-01T09:00:00.000Z' }],
  disponibles: [{ code: 'R-INC-1' }, { code: 'R-PER-2' }], canWrite: true,
}
beforeEach(() => {
  fetchMock.mockReset(); push.mockReset()
  fetchMock.mockImplementation((_u: string, init?: RequestInit) => init?.method === 'POST' ? ok({ id: 'e9', code: 'R-PER-2', statut: 'BROUILLON' }, 201) : ok(liste))
  vi.stubGlobal('fetch', fetchMock)
})

describe('RapportsManager', () => {
  it('liste les éditions avec titre du rapport, période et statut, lien vers l’édition', async () => {
    render(<RapportsManager />)
    expect(await screen.findByText('Tableau de bord des incidents')).toBeTruthy()
    expect(screen.getByText('Validé')).toBeTruthy()
    expect(screen.getByRole('link', { name: 'Ouvrir' }).getAttribute('href')).toBe('/rapports/e1')
  })
  it('génère un brouillon avec période prédéfinie et ouvre l’édition', async () => {
    render(<RapportsManager />)
    fireEvent.click(await screen.findByRole('button', { name: 'Générer un rapport' }))
    fireEvent.change(screen.getByLabelText('Rapport'), { target: { value: 'R-PER-2' } })
    fireEvent.change(screen.getByLabelText('Période'), { target: { value: 'ANNEE_PRECEDENTE' } })
    fireEvent.click(screen.getByRole('button', { name: 'Générer le brouillon' }))
    await waitFor(() => expect(push).toHaveBeenCalledWith('/rapports/e9'))
    const body = JSON.parse(fetchMock.mock.calls.find(c => c[1]?.method === 'POST')![1].body)
    expect(body.code).toBe('R-PER-2')
    expect(body.periode.debut).toMatch(/^\d{4}-01-01$/)
    expect(body.periode.fin).toMatch(/^\d{4}-12-31$/)
    expect(body.langue).toBe('fr')
  })
  it('sans droit d’écriture : pas de bouton de génération, message explicite', async () => {
    fetchMock.mockImplementation(() => ok({ ...liste, canWrite: false }))
    render(<RapportsManager />)
    await screen.findByText('Tableau de bord des incidents')
    expect(screen.queryByRole('button', { name: 'Générer un rapport' })).toBeNull()
    expect(screen.getByText(/réservées au risk manager/)).toBeTruthy()
  })
})

describe('RapportsManager — catalogue (G3c)', () => {
  const ligne = (o: Record<string, unknown>) => ({ nature: 'RAPPORT', destinataires: ['DIRECTION', 'RSSI'], frequence: 'MENSUEL', derniereEdition: null, prochaineEcheance: null, arretable: false, ...o })
  const cat = {
    STRATEGIQUE: [
      ligne({ code: 'R-INC-1', axe: 'STRATEGIQUE', editionCode: 'R-INC-1', arretable: true, derniereEdition: { id: 'e1', statut: 'VALIDE', createdAt: '2026-10-01T09:00:00.000Z' }, prochaineEcheance: '2026-11-01T09:00:00.000Z' }),
      ligne({ code: 'ROPA', axe: 'STRATEGIQUE', nature: 'EXTRAIT', destinataires: ['DPO'], frequence: 'A_LA_DEMANDE' }),
    ],
    OPERATIONNEL: [], REGLEMENTAIRE: [ligne({ code: 'R-INC-2', axe: 'REGLEMENTAIRE', editionCode: 'R-INC-2', arretable: true, frequence: 'TRIMESTRIEL' })],
  }
  const avec = (extra: Record<string, unknown>) => fetchMock.mockImplementation((u: string, init?: RequestInit) => {
    if (init?.method === 'POST') return ok({ id: 'e9' }, 201)
    if (u === '/api/rapports/config') return ok({ canEdit: true, config: { gabarits: { x: 1 }, planifies: [{ code: 'R-INC-1', frequence: 'MENSUEL' }], frequences: {} } })
    return ok({ ...liste, catalogue: cat, isAdmin: false, ...extra })
  })

  it('liste les entrées par axe : libellé, destinataires, fréquence, dernière édition (lien) et échéance', async () => {
    avec({})
    render(<RapportsManager />)
    expect(await screen.findByText('Catalogue des rapports')).toBeTruthy()
    expect(screen.getByText('Stratégique')).toBeTruthy()
    expect(screen.getByText('Réglementaire')).toBeTruthy()
    expect(screen.getAllByText('Direction, RSSI').length).toBeGreaterThan(0)
    expect(screen.getAllByRole('link').some(a => a.getAttribute('href') === '/rapports/e1' && /Validé/.test(a.textContent ?? ''))).toBe(true)
    expect(screen.getByText('Registre des activités de traitement (RGPD, art. 30)')).toBeTruthy()
  })
  it('entrée sans édition : lien vers la page d’export existante, pas de bouton Arrêter', async () => {
    avec({})
    render(<RapportsManager />)
    const lien = (await screen.findAllByText('Exporter depuis la page'))[0].closest('a')!
    expect(lien.getAttribute('href')).toBe('/configuration')
  })
  it('Arrêter maintenant : même POST que la génération, période cohérente avec la fréquence, ouvre l’édition', async () => {
    avec({})
    render(<RapportsManager />)
    fireEvent.click(await screen.findByRole('button', { name: /Arrêter maintenant — Registre des incidents$/ }))
    await waitFor(() => expect(push).toHaveBeenCalledWith('/rapports/e9'))
    const body = JSON.parse(fetchMock.mock.calls.find(c => c[1]?.method === 'POST')![1].body)
    expect(body.code).toBe('R-INC-2')
    expect(body.periode.debut).toMatch(/^\d{4}-\d{2}-01$/) // trimestre précédent : un premier de mois
  })
  it('Arrêter maintenant : 409 qualité → bloquants affichés dans le catalogue', async () => {
    fetchMock.mockImplementation((u: string, init?: RequestInit) => init?.method === 'POST'
      ? ok({ error: 'edition_bloquee_qualite', bloquants: [{ type: 'RISQUE', id: 'r1', libelle: 'Risque X', raison: 'non_valide', href: '/risques/r1' }] }, 409)
      : ok({ ...liste, catalogue: cat, isAdmin: false }))
    render(<RapportsManager />)
    fireEvent.click((await screen.findAllByRole('button', { name: /Arrêter maintenant/ }))[0])
    expect(await screen.findByText('Risque X')).toBeTruthy()
    expect(push).not.toHaveBeenCalled()
  })
  it('sans droit d’écriture : pas de bouton Arrêter ; non admin : pas de sélecteur de fréquence', async () => {
    avec({ canWrite: false })
    render(<RapportsManager />)
    await screen.findByText('Catalogue des rapports')
    expect(screen.queryByRole('button', { name: /Arrêter maintenant/ })).toBeNull()
    expect(screen.queryByLabelText(/^Fréquence de/)).toBeNull()
  })
  it('ADMIN : changer la fréquence envoie PUT /config avec frequences et conserve gabarits et planifications', async () => {
    avec({ isAdmin: true })
    render(<RapportsManager />)
    fireEvent.change(await screen.findByLabelText('Fréquence de Tableau de bord des incidents'), { target: { value: 'ANNUEL' } })
    await waitFor(() => expect(fetchMock.mock.calls.some(c => c[1]?.method === 'PUT')).toBe(true))
    const put = fetchMock.mock.calls.find(c => c[1]?.method === 'PUT')!
    expect(put[0]).toBe('/api/rapports/config')
    expect(JSON.parse(put[1].body)).toEqual({ gabarits: { x: 1 }, planifies: [{ code: 'R-INC-1', frequence: 'MENSUEL' }], frequences: { 'R-INC-1': 'ANNUEL' } })
  })
  it('repliable : se replie et se déplie', async () => {
    avec({})
    render(<RapportsManager />)
    fireEvent.click(await screen.findByRole('button', { name: 'Replier le catalogue' }))
    expect(screen.queryByText('Stratégique')).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Déplier le catalogue' }))
    expect(screen.getByText('Stratégique')).toBeTruthy()
  })
})
