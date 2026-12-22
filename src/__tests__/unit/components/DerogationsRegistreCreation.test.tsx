// v2-rejeu-9 (KO-R9-7) : une dérogation qui vient d'être demandée doit apparaître dans l'onglet affiché.
// Onglet par défaut « En cours et expirées » ; la demande part en revue → bascule sur « En revue ».
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent, waitFor } from '@testing-library/react'
import DerogationsRegistre from '@/components/DerogationsRegistre'

const replace = vi.fn()
vi.mock('next/link', () => ({ default: ({ children }: { children: React.ReactNode }) => <a>{children}</a> }))
vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: vi.fn(), replace }), useSearchParams: () => new URLSearchParams(''), usePathname: () => '/derogations' }))
vi.mock('@/components/AutocompleteInput', () => ({ default: () => <input /> }))
vi.mock('@/lib/i18n/context', async () => {
  const { fr } = await import('@/lib/i18n/fr')
  return { useTranslation: () => ({ t: fr, locale: 'fr' }) }
})

const VIDE = { rows: [], pagination: { page: 1, taille: 50, total: 0, pages: 0 }, synthese: { total: 0, compteurs: { EN_COURS_EXP: 0, EN_COURS: 0, EXPIREES: 0, EN_REVUE: 0, CLOTUREES: 0 } } }

describe('DerogationsRegistre — onglet après l’envoi d’une demande', () => {
  beforeEach(() => { replace.mockClear() })

  it('demande créée en revue : le registre bascule sur l’onglet « En revue »', async () => {
    const fetchMock = vi.fn(async (u: string, init?: RequestInit) => {
      if (init?.method === 'POST') return { ok: true, status: 201, json: async () => ({ id: 'de-new', statut: 'DEMANDEE', dateFin: null }) }
      return { ok: true, json: async () => (u.startsWith('/api/derogations?') ? VIDE : {}) }
    })
    global.fetch = fetchMock as unknown as typeof fetch
    const { fr } = await import('@/lib/i18n/fr')
    render(<DerogationsRegistre locale="fr" canCreate userId="a1" userRole="ANALYSTE" />)
    await waitFor(() => expect(fetchMock).toHaveBeenCalledWith('/api/derogations?filtre=EN_COURS_EXP&page=1'))
    fireEvent.click(screen.getByText(`+ ${fr.derogations.newBtn}`))
    fireEvent.click(await screen.findByText(fr.derogations.submit, { selector: 'button' }))
    await waitFor(() => expect(replace).toHaveBeenCalledWith('/derogations?filtre=EN_REVUE', { scroll: false }))
  })
})
