// @vitest-environment jsdom
// Recette 2026-12-16 (v2-couloir-1 §2.1) : sur une analyse NEUVE, l'atelier 1 envoyait un PUT /workshop/1
// ~1,7 s après l'ouverture, sans aucune saisie (pré-cochage sectoriel des référentiels). Aucun PUT sans
// modification de l'utilisateur, y compris à l'état initial ; la première vraie saisie, elle, est enregistrée.
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, screen, fireEvent, act } from '@testing-library/react'

vi.mock('@/lib/i18n/context', async () => {
  const { fr } = await import('@/lib/i18n/fr')
  return { useTranslation: () => ({ t: fr, locale: 'fr' }) }
})
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }), useSearchParams: () => new URLSearchParams(), usePathname: () => '/analyses/an1/atelier/1' }))

const fetchMock = vi.fn(async (url: string, _init?: RequestInit) => {
  if (String(url).includes('/api/admin/organization-config')) {
    return new Response(JSON.stringify({ referentielsActifs: [{ nom: 'ISO/IEC 27001:2022', description: '', actif: true }] }), { status: 200, headers: { 'content-type': 'application/json' } })
  }
  return new Response(JSON.stringify({ revision: 1 }), { status: 200, headers: { 'content-type': 'application/json' } })
})
vi.stubGlobal('fetch', fetchMock)
import Atelier1 from '@/components/workshops/Atelier1'

const puts = () => fetchMock.mock.calls.filter(c => (c[1] as RequestInit | undefined)?.method === 'PUT')

describe('Atelier 1 — aucune écriture à l’ouverture d’une analyse neuve', () => {
  beforeEach(() => { vi.useFakeTimers(); fetchMock.mockClear() })
  afterEach(() => vi.useRealTimers())

  it('pré-cochage des référentiels sans saisie : aucun PUT, puis PUT à la première saisie (référentiels inclus)', async () => {
    render(<Atelier1 analyseId="an1" analyse={{ revisionAtelier1: 0, secteur: 'Banque' }} initialData={{}} />)
    // Réponse de la configuration (pré-cochage), puis attente bien au-delà du délai d'auto-sauvegarde.
    for (let i = 0; i < 5; i++) await act(async () => { await vi.advanceTimersByTimeAsync(1000) })
    expect(puts()).toHaveLength(0)

    fireEvent.change(screen.getAllByRole('textbox')[0], { target: { value: 'Périmètre saisi' } })
    await act(async () => { await vi.advanceTimersByTimeAsync(2000) })
    expect(puts()).toHaveLength(1)
    const corps = JSON.parse(String(puts()[0][1]?.body))
    expect(JSON.stringify(corps)).toContain('Périmètre saisi')
    expect(JSON.stringify(corps)).toContain('ISO/IEC 27001:2022')
  })
})
