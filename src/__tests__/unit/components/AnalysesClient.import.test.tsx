import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('@/lib/i18n/context', async () => {
  const { fr } = await import('@/lib/i18n/fr')
  return { useTranslation: () => ({ t: fr, locale: 'fr' }) }
})
const routeur = vi.hoisted(() => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }))
vi.mock('next/navigation', () => ({ useRouter: () => routeur, useSearchParams: () => new URLSearchParams(), usePathname: () => '/analyses' }))
import AnalysesClient from '@/components/AnalysesClient'
import userEvent from '@testing-library/user-event'

// jsdom n'implémente pas Blob.text()
if (typeof Blob.prototype.text !== 'function') Blob.prototype.text = function (this: Blob) { return new Promise<string>(res => { const r = new FileReader(); r.onload = () => res(String(r.result)); r.readAsText(this) }) }
const fetchMock = vi.fn()
// La liste paginée (GET /api/analyses?page=…) est chargée au montage ; les assertions portent sur les appels d'import.
const LISTE = { ok: true, json: async () => ({ analyses: [], pagination: { page: 1, taille: 50, total: 0, pages: 1 }, synthese: { total: 0, tags: [] } }) }
const appelsHorsListe = () => fetchMock.mock.calls.filter(c => !String(c[0]).startsWith('/api/analyses?'))
beforeEach(() => { routeur.push.mockReset(); localStorage.clear(); fetchMock.mockReset(); fetchMock.mockResolvedValue(LISTE); vi.stubGlobal('fetch', fetchMock) })

const OLE2 = Uint8Array.from([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1, 0, 0, 0, 0, 0, 0, 0, 0])
const file = (content: BlobPart, name: string) => new File([content], name)
const pick = (label: string | RegExp, f: File) => fireEvent.change(screen.getByLabelText(label, { selector: 'input' }), { target: { files: [f] } })

describe('AnalysesClient — messages d’import', () => {
  it('.xls : « non pris en charge, .xlsx pris en charge », sans appel serveur', async () => {
    render(<AnalysesClient />)
    pick('Excel historique', file(OLE2, 'analyse.xls'))
    const alert = await screen.findByRole('alert')
    expect(alert.textContent).toContain('Le format .xls n’est pas pris en charge')
    expect(alert.textContent).toContain('.xlsx')
    expect(appelsHorsListe()).toHaveLength(0)
  })
  it('.xls renommé en .xlsx : même message', async () => {
    render(<AnalysesClient />)
    pick('Excel historique', file(OLE2, 'analyse.xlsx'))
    expect((await screen.findByRole('alert')).textContent).toContain('.xls')
  })
  it('JSON illisible : titre explicite, ligne / colonne / extrait et cause probable (plus de « fichier json invalide »)', async () => {
    fetchMock.mockImplementation(async (u: string) => String(u).startsWith('/api/analyses?') ? LISTE : { ok: false, json: async () => ({ error: 'json_invalid', details: { line: 3, column: 1, snippet: '"nom": "A", }', hint: 'trailing_comma' } }) })
    render(<AnalysesClient />)
    pick('Importer une analyse', file('{\n "nom": "A",\n}', 'export.json'))
    const alert = await screen.findByRole('alert')
    expect(alert.textContent).toContain('erreur de syntaxe')
    expect(screen.getByTestId('import-error-where').textContent).toBe('Ligne 3, colonne 1 — près de : « "nom": "A", } »')
    expect(alert.textContent).toContain('virgule')
    expect(alert.textContent).not.toMatch(/invalide\.$/)
  })
  it('classeur Excel choisi dans « Export ACRA » : orienté vers l’import Excel', async () => {
    render(<AnalysesClient />)
    pick('Importer une analyse', file(Uint8Array.from([0x50, 0x4b, 0x03, 0x04, 0, 0, 0, 0]), 'x.xlsx'))
    await waitFor(() => expect(screen.getByRole('alert').textContent).toContain('Excel historique'))
    expect(appelsHorsListe()).toHaveLength(0)
  })
})

// Issue #298 : le fichier « saisie non enregistrée » téléchargé depuis un atelier se réimporte DANS l'atelier
// (bandeau de récupération), au lieu de partir vers l'assistant d'import Excel.
describe('AnalysesClient — fichier de saisie d’atelier (#298)', () => {
  const saisie = { data: { valeursMetier: [{ id: 'v1', nom: 'Paie' }] }, revision: 4, date: '2026-11-26T10:00:00.000Z' }
  it('fichier récent : saisie gardée pour l’analyse et ouverture de l’atelier, sans import ni assistant', async () => {
    render(<AnalysesClient />)
    pick('Importer une analyse', file(JSON.stringify({ format: 'acra-saisie-atelier', analyseId: 'an1', atelier: 1, ...saisie }), 'acra-atelier-1-saisie-non-enregistree.json'))
    await waitFor(() => expect(routeur.push).toHaveBeenCalledWith('/analyses/an1/atelier/1'))
    expect(JSON.parse(localStorage.getItem('acra:brouillon-atelier:an1:1')!)).toEqual(saisie)
    expect(appelsHorsListe()).toHaveLength(0)
  })
  it('ancien fichier (sans analyse) : on choisit l’analyse, puis l’atelier s’ouvre', async () => {
    const liste = { ok: true, json: async () => ({ analyses: [{ id: 'an7', nom: 'Analyse paie', statut: 'EN_COURS', atelierCourant: 1, tags: [], updatedAt: '2026-11-26T10:00:00.000Z', createdAt: '2026-11-26T10:00:00.000Z', _count: { sourcesRisque: 0, scenariosStrategiques: 0, risques: 0 } }], pagination: { page: 1, taille: 50, total: 1, pages: 1 }, synthese: { total: 1, tags: [] } }) }
    fetchMock.mockResolvedValue(liste)
    render(<AnalysesClient />)
    pick('Importer une analyse', file(JSON.stringify(saisie), 'acra-atelier-1-saisie-non-enregistree.json'))
    const dialogue = await screen.findByRole('dialog')
    expect(dialogue.textContent).toContain('atelier 1')
    fireEvent.change(screen.getByLabelText('Analyse concernée'), { target: { value: 'an7' } })
    fireEvent.click(screen.getByRole('button', { name: 'Ouvrir l’atelier' }))
    await waitFor(() => expect(routeur.push).toHaveBeenCalledWith('/analyses/an7/atelier/1'))
    expect(JSON.parse(localStorage.getItem('acra:brouillon-atelier:an7:1')!)).toEqual(saisie)
    expect(appelsHorsListe()).toHaveLength(0)
  })
})

describe('AnalysesClient — boîte « saisie à réimporter » au clavier (audit UX B2)', () => {
  it('boîte modale : focus dedans, Tab y reste, Échap = Annuler', async () => {
    const user = userEvent.setup()
    fetchMock.mockResolvedValue(LISTE)
    render(<AnalysesClient />)
    pick('Importer une analyse', file(JSON.stringify({ data: { valeursMetier: [] }, revision: 1, date: '2026-11-26T10:00:00.000Z' }), 'acra-atelier-1-saisie-non-enregistree.json'))
    const dialogue = await screen.findByRole('dialog')
    expect(dialogue).toHaveAttribute('aria-modal', 'true')
    await waitFor(() => expect(dialogue).toContainElement(document.activeElement as HTMLElement))
    for (let k = 0; k < 5; k++) { await user.tab(); expect(dialogue).toContainElement(document.activeElement as HTMLElement) }
    await user.keyboard('{Escape}')
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })
})
