// Recette 2026-12-23, B2 : avertissement AVANT la validation directe, et avant une soumission que personne ne pourra approuver.
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import AccessPanel from '@/components/AccessPanel'
import { fr } from '@/lib/i18n/fr'

vi.mock('@/lib/i18n/context', async () => {
  const { fr } = await import('@/lib/i18n/fr')
  return { useTranslation: () => ({ t: fr, locale: 'fr' }) }
})
vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: vi.fn(), push: vi.fn() }) }))

const base = {
  analyseId: 'a1', statut: 'EN_COURS', ownerId: 'u', currentUserId: 'u', currentUserRole: 'ADMIN' as const,
  canManage: false, canSubmit: true, canApprove: false, canEdit: true, approuveLe: null,
}
const fetchMock = vi.fn(async () => ({ ok: true, json: async () => ({ statut: 'APPROUVE' }) }))
beforeEach(() => { fetchMock.mockClear(); vi.stubGlobal('fetch', fetchMock) })

describe('AccessPanel — aucun autre valideur', () => {
  it('« Valider » demande confirmation ; annuler n’envoie rien', () => {
    render(<AccessPanel {...base} canAutoValidate sansAutreValideur />)
    fireEvent.click(screen.getByRole('button', { name: fr.access.autoValidateBtn }))
    expect(screen.getByRole('dialog')).toHaveTextContent(fr.access.autoValidateConfirmMsg)
    fireEvent.click(screen.getByRole('button', { name: fr.deleteDialog.cancelBtn }))
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(fetchMock).not.toHaveBeenCalled()
  })
  it('confirmer envoie VALIDER', async () => {
    render(<AccessPanel {...base} canAutoValidate sansAutreValideur />)
    fireEvent.click(screen.getByRole('button', { name: fr.access.autoValidateBtn }))
    fireEvent.click(screen.getByRole('button', { name: fr.access.autoValidateConfirmBtn }))
    await waitFor(() => expect(fetchMock).toHaveBeenCalledWith('/api/analyses/a1/approbation', expect.objectContaining({ body: JSON.stringify({ action: 'VALIDER' }) })))
  })
  it('soumission sans valideur possible : avertissement affiché ; absent si un valideur existe', () => {
    const { unmount } = render(<AccessPanel {...base} sansAutreValideur />)
    expect(screen.getByText(fr.access.submitNoValidator)).toBeInTheDocument()
    unmount()
    render(<AccessPanel {...base} />)
    expect(screen.queryByText(fr.access.submitNoValidator)).toBeNull()
  })
})
