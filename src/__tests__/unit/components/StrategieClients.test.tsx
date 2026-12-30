// Audit « clients » du 2026-12-30 : créer une action depuis un objectif, onglets, identifiants discrets, trimestre en cours.
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import StrategieDetail from '@/components/strategie/StrategieDetail'
import StrategieFeuilleRoute from '@/components/strategie/StrategieFeuilleRoute'
import { applyVocabulaire } from '@/lib/vocabulaire'
import { getT, LOCALES } from '@/lib/i18n'

vi.mock('@/lib/i18n/context', async () => { const { fr } = await import('@/lib/i18n/fr'); return { useTranslation: () => ({ t: fr, locale: 'fr' }) } })
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }) }))
const fetchMock = vi.fn()
const json = (b: unknown, status = 200) => ({ ok: status < 400, status, json: async () => b })
let lien = 201
const api = (statut: string) => fetchMock.mockImplementation(async (url: string, init?: { method?: string }) => {
  if (url === '/api/organizations/org1/plans-actions' && init?.method === 'POST') return json({ plan: { id: 'p9' } }, 201)
  if (url === '/api/strategies/s1/rattachements') return json(lien === 201 ? { rattachement: { id: 'r9' } } : { error: 'source_introuvable' }, lien)
  if (url === '/api/strategies/s1') return json({ cadreFige: true, strategie: { id: 's1', organizationId: 'org1', titre: 'Cap', type: 'CYBER', statut, version: 1, description: null, periodeDebut: null, periodeFin: null, referenceInterne: null, identifiantsExternes: null, valideeLe: null, valideeParNom: null,
    axes: [{ id: 'a1', ordre: 0, titre: 'Accès', description: null, rattachements: [], objectifs: [{ id: 'o1', axeId: 'a1', titre: 'Activer la double authentification', indicateur: null, cible: null, echeance: '2027-06-30T00:00:00.000Z', kriId: null }] }] } })
  return json({ items: [], kris: [] })
})
const corps = (url: string) => fetchMock.mock.calls.filter(([u, i]) => u === url && i?.method === 'POST').map(([, i]) => JSON.parse(i.body))
beforeEach(() => { lien = 201; fetchMock.mockReset(); vi.stubGlobal('fetch', fetchMock) })
const ouvrir = async () => fireEvent.click(await screen.findByRole('button', { name: /^Créer une action : Activer la double/ }))
const cadre = async () => fireEvent.click(await screen.findByRole('tab', { name: 'Cadre' }))

describe('créer une action depuis la stratégie', () => {
  it('brouillon : titre et échéance repris de l’objectif, action créée puis rattachée', async () => {
    api('BROUILLON'); render(<StrategieDetail id="s1" role="RSSI" />); await ouvrir()
    const f = screen.getByRole('form', { name: 'Créer une action' })
    expect(within(f).getByLabelText('Action')).toHaveValue('Activer la double authentification')
    expect(within(f).getByLabelText('Échéance')).toHaveValue('2027-06-30')
    fireEvent.click(within(f).getByRole('button', { name: 'Créer et rattacher' }))
    await waitFor(() => expect(corps('/api/strategies/s1/rattachements')).toEqual([{ axeId: 'a1', sourceType: 'PLAN_ACTION', sourceId: 'p9' }]))
    expect(corps('/api/organizations/org1/plans-actions')).toEqual([{ titre: 'Activer la double authentification', echeance: '2027-06-30', porteur: '' }])
    await waitFor(() => expect(screen.queryByRole('form', { name: 'Créer une action' })).toBeNull())
  })
  it('validée : la justification est demandée avant toute écriture', async () => {
    api('VALIDEE'); render(<StrategieDetail id="s1" role="RSSI" />); await cadre(); await ouvrir()
    fireEvent.click(screen.getByRole('button', { name: 'Créer et rattacher' }))
    const d = await screen.findByRole('dialog')
    expect(corps('/api/organizations/org1/plans-actions')).toHaveLength(0)
    fireEvent.change(within(d).getByLabelText('Justification (obligatoire)'), { target: { value: 'Comité' } })
    fireEvent.click(within(d).getByRole('button', { name: 'Confirmer' }))
    await waitFor(() => expect(corps('/api/strategies/s1/rattachements')[0]).toMatchObject({ justification: 'Comité' }))
  })
  it('rattachement refusé : l’erreur est dite et le formulaire se ferme, pour ne pas créer l’action deux fois', async () => {
    lien = 404; api('BROUILLON'); render(<StrategieDetail id="s1" role="RSSI" />); await ouvrir()
    fireEvent.click(screen.getByRole('button', { name: 'Créer et rattacher' }))
    expect(await screen.findByRole('alert')).toBeInTheDocument()
    expect(screen.queryByRole('form', { name: 'Créer une action' })).toBeNull()
  })
  it.each(['AUDITEUR', 'DPO'] as const)('%s : pas de création d’action', async role => {
    api('BROUILLON'); render(<StrategieDetail id="s1" role={role} />); await cadre()
    await screen.findByText('Activer la double authentification')
    expect(screen.queryByRole('button', { name: /^Créer une action/ })).toBeNull()
  })
})

describe('lecture de la stratégie', () => {
  it.each([['BROUILLON', 'Cadre'], ['VALIDEE', 'Feuille de route']])('%s : s’ouvre sur « %s »', async (statut, nom) => {
    api(statut); render(<StrategieDetail id="s1" role="RSSI" />)
    expect(await screen.findByRole('tab', { name: nom })).toHaveAttribute('aria-selected', 'true')
    expect(screen.getAllByRole('tab').map(x => x.textContent)).toEqual(['Cadre', 'Feuille de route', 'Historique'])
  })
  it('identifiants internes vides : affichés à la demande', async () => {
    api('BROUILLON'); render(<StrategieDetail id="s1" role="RSSI" />)
    const b = await screen.findByRole('button', { name: 'Identifiants internes' })
    expect(screen.queryByRole('button', { name: 'Identifiants internes (0)' })).toBeNull()
    fireEvent.click(b)
    expect(screen.getAllByRole('button', { name: 'Identifiants internes (0)' })).toHaveLength(2)
  })
  it('le trimestre en cours est repéré ; les exports reçoivent le fuseau', () => {
    const an = new Date().getUTCFullYear()
    render(<StrategieFeuilleRoute id="s1" periodeDebut={`${an}-01-01`} periodeFin={`${an}-12-31`} axes={[{ id: 'a', titre: 'A', objectifs: [], rattachements: [] }]} actions={[]} />)
    expect(screen.getAllByRole('columnheader').filter(c => c.getAttribute('aria-current') === 'date')).toHaveLength(1)
    expect(screen.getByRole('link', { name: /PDF/ }).getAttribute('href')).toContain('&tz=')
  })
})

it('vocabulaire : « {objectifs} en retard », jamais « (!) », dans les cinq langues', () => {
  for (const l of LOCALES) {
    const x = applyVocabulaire(getT(l), { strategieObjectifs: { '*': 'Chantiers' } }, l).strategie.feuilleRoute.objectifsEchus
    expect(x).toMatch(/^Chantiers \p{L}.*\{n\}$/u)
  }
})
it('la vue par trimestre du plan d’action ne porte pas le nom de la feuille de route de la stratégie', () => {
  for (const l of LOCALES) { const t = getT(l); expect(t.plansActions.feuille.feuille).not.toBe(t.strategie.feuilleRoute.titre) }
})
