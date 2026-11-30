// Clés d'API : le scope mcp exclut write et provision à l'écran (MCP-2), comme le refuse l'API (scopes_incompatibles).
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import ApiKeysManager from '@/components/ApiKeysManager'
import { fr } from '@/lib/i18n/fr'

vi.mock('@/lib/i18n/context', async () => {
  const { fr } = await import('@/lib/i18n/fr')
  return { useTranslation: () => ({ t: fr, locale: 'fr' }) }
})

const fetchMock = vi.fn()
beforeEach(() => { fetchMock.mockReset(); fetchMock.mockResolvedValue({ ok: true, json: async () => ({ keys: [] }) }); vi.stubGlobal('fetch', fetchMock) })

describe('ApiKeysManager — scope mcp exclusif', () => {
  it('cocher mcp décoche et désactive write et provision ; la clé créée ne porte que read + mcp', async () => {
    render(<ApiKeysManager />)
    const write = await screen.findByLabelText(fr.apiKeys.scopeWrite)
    const provision = screen.getByLabelText(fr.apiKeys.scopeProvision)
    const mcp = screen.getByLabelText(fr.apiKeys.scopeMcp)
    fireEvent.click(write)
    expect(write).toBeChecked()
    fireEvent.click(mcp)
    expect(mcp).toBeChecked()
    expect(write).not.toBeChecked()
    expect(write).toBeDisabled()
    expect(provision).toBeDisabled()
    fireEvent.click(screen.getByRole('button', { name: fr.apiKeys.create }))
    await waitFor(() => expect(fetchMock.mock.calls.some(c => c[1]?.method === 'POST')).toBe(true))
    const post = fetchMock.mock.calls.find(c => c[1]?.method === 'POST')!
    expect(JSON.parse(post[1].body).scopes).toEqual(['read', 'mcp'])
  })
})
