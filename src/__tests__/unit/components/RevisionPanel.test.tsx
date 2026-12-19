// @vitest-environment jsdom
// Recette 2026-12-16 (KO-7) : après une nouvelle version, la fiche est rechargée (la version rouverte redevient modifiable).
import { afterEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import RevisionPanel from '@/components/RevisionPanel'

const refresh = vi.fn()
vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh, push: vi.fn() }) }))
vi.mock('@/lib/i18n/context', async () => {
  const { fr } = await import('@/lib/i18n/fr')
  return { useTranslation: () => ({ t: fr, locale: 'fr' }) }
})
afterEach(() => { vi.unstubAllGlobals(); refresh.mockClear() })

describe('RevisionPanel', () => {
  it('nouvelle révision enregistrée : rafraîchit la fiche', async () => {
    vi.stubGlobal('fetch', vi.fn(async (_u: string, init?: RequestInit) => init?.method === 'POST'
      ? new Response(JSON.stringify({ version: '1.1', revision: { id: 'r1', version: '1.1', cycle: 'OPERATIONNEL', note: null, ateliers: [], createdAt: '2026-12-16T10:00:00.000Z' } }), { status: 200 })
      : new Response(JSON.stringify({ version: '1.0', revisions: [] }), { status: 200 })))
    render(<RevisionPanel analyseId="a1" initialVersion="1.0" canRevise />)
    fireEvent.click(screen.getByRole('button', { name: 'Nouvelle révision' }))
    fireEvent.click(screen.getByRole('button', { name: 'Enregistrer la révision' }))
    await waitFor(() => expect(refresh).toHaveBeenCalled())
  })
})
