// Recette n° 46 : le lien « Évaluer la classification DORA » de la fenêtre Déclaration d'un incident
// ouvre directement le formulaire d'évaluation de CET incident dans le registre DORA.
import { fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import ReglementaireManager from '@/components/ReglementaireManager'
import { fr } from '@/lib/i18n/fr'

vi.mock('@/lib/i18n/context', async () => {
  const { fr } = await import('@/lib/i18n/fr')
  return { useTranslation: () => ({ t: fr, locale: 'fr' }) }
})

const row = (id: string, intitule: string) => ({ id, intitule, statut: 'OUVERT', dateSurvenance: null, montantBrut: null, recuperations: null, criteres: { clientsAffectes: id === 'i2' ? 120 : null }, evalue: false, classe: null, declenches: [] })
const data = {
  active: true, canAssess: true, incidents: [row('i1', 'Panne messagerie'), row('i2', 'DDoS portail client')],
  synthese: { evalues: 0, majeurs: 0, significatifs: 0, mineurs: 0 },
  ldc: { nbIncidents: 0, perteBruteTotale: 0, recuperationsTotales: 0, perteNetteTotale: 0 },
}

beforeEach(() => {
  vi.stubGlobal('fetch', vi.fn(() => Promise.resolve({ ok: true, json: async () => data } as Response)))
  Element.prototype.scrollIntoView = vi.fn()
})
afterEach(() => { window.history.replaceState(null, '', '/') })

describe('ReglementaireManager — ouverture depuis un incident (n° 46)', () => {
  it('?incident=i2 : ouvre l’évaluation de cet incident, critères préremplis', async () => {
    window.history.replaceState(null, '', '/reglementaire?incident=i2')
    render(<ReglementaireManager canAssess />)
    const champ = await screen.findByLabelText(fr.reglementaire.criteres.clientsAffectes)
    expect(champ).toHaveValue(120)
    expect(screen.getAllByRole('button', { name: fr.reglementaire.save })).toHaveLength(1)
  })
  it('sans droit d’évaluer : rien ne s’ouvre', async () => {
    window.history.replaceState(null, '', '/reglementaire?incident=i2')
    render(<ReglementaireManager canAssess={false} />)
    await screen.findByText('DDoS portail client')
    expect(screen.queryByRole('button', { name: fr.reglementaire.save })).toBeNull()
  })
})

describe('ReglementaireManager — critères du RTS (UE) 2024/1772 art. 9', () => {
  it('formulaire : un champ par condition, libellés citant l’article, envoi des nouveaux critères', async () => {
    window.history.replaceState(null, '', '/reglementaire?incident=i2')
    const fetchMock = vi.fn((_url: string, init?: RequestInit) => Promise.resolve({ ok: true, json: async () => (init?.method === 'PATCH' ? {} : data) } as Response))
    vi.stubGlobal('fetch', fetchMock)
    render(<ReglementaireManager canAssess />)
    const c = fr.reglementaire.criteres
    for (const k of ['clientsPct', 'contrepartiesPct', 'transactionsNombrePct', 'transactionsValeurPct', 'dureeIncidentMinutes', 'dureeIndispoMinutes', 'impactEconomique'] as const) {
      await screen.findByLabelText(c[k])
    }
    expect(c.clientsPct).toMatch(/§ 1 a/); expect(c.dureeIncidentMinutes).toMatch(/§ 3 a/); expect(c.accesMalveillant).toMatch(/§ 5 b/)
    fireEvent.change(screen.getByLabelText(c.clientsPct), { target: { value: '12' } })
    fireEvent.click(screen.getByLabelText(c.accesMalveillant))
    fireEvent.click(screen.getByLabelText(c.clientsImportants))
    fireEvent.click(screen.getByRole('button', { name: fr.reglementaire.save }))
    const patch = fetchMock.mock.calls.find(([, init]) => init?.method === 'PATCH')
    expect(patch).toBeDefined()
    const body = JSON.parse(String(patch![1]!.body))
    expect(body).toMatchObject({ clientsPct: 12, clientsAffectes: 120, accesMalveillant: true, clientsImportants: true, pertesDonnees: false, dureeIncidentMinutes: null })
  })
})

describe('ReglementaireManager — incidents à réévaluer', () => {
  it('bandeau avec le nombre et badge sur la ligne ; rien si aucun', async () => {
    const incidents = [{ ...row('i1', 'Panne messagerie'), evalue: true, classe: 'SIGNIFICATIF', aReevaluer: true }, row('i2', 'DDoS portail client')]
    vi.stubGlobal('fetch', vi.fn(() => Promise.resolve({ ok: true, json: async () => ({ ...data, incidents }) } as Response)))
    const { unmount } = render(<ReglementaireManager canAssess />)
    expect(await screen.findByText(fr.reglementaire.aReevaluerBandeau.replace('{n}', '1'))).toBeInTheDocument()
    expect(screen.getAllByText(fr.reglementaire.aReevaluer)).toHaveLength(1)
    unmount()
    vi.stubGlobal('fetch', vi.fn(() => Promise.resolve({ ok: true, json: async () => data } as Response)))
    render(<ReglementaireManager canAssess />)
    await screen.findByText('DDoS portail client')
    expect(screen.queryByText(fr.reglementaire.aReevaluer)).toBeNull()
  })
})
