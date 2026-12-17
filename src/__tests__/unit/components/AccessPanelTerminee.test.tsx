import { render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import AccessPanel from '@/components/AccessPanel'

vi.mock('@/lib/i18n/context', async () => {
  const { fr } = await import('@/lib/i18n/fr')
  return { useTranslation: () => ({ t: fr, locale: 'fr' }) }
})
vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: vi.fn(), push: vi.fn() }) }))

const base = {
  analyseId: 'a1', statut: 'APPROUVE', ownerId: 'auteur', currentUserId: 'rm1', currentUserRole: 'RISK_MANAGER' as const,
  canManage: false, canSubmit: false, canApprove: true,
}
const NOTE = /gelée après l’acceptation des risques/

describe('AccessPanel — « Marquer comme terminée » et gel (A5)', () => {
  it('analyse gelée : note explicative à la place du bouton', () => {
    render(<AccessPanel {...base} canTerminate={false} terminateFrozen />)
    expect(screen.getByText(NOTE)).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'Marquer comme terminée' })).toBeNull()
  })
  it('analyse non gelée : bouton, pas de note', () => {
    render(<AccessPanel {...base} canTerminate />)
    expect(screen.getByRole('button', { name: 'Marquer comme terminée' })).toBeTruthy()
    expect(screen.queryByText(NOTE)).toBeNull()
  })
  it('sans droit : ni bouton ni note', () => {
    render(<AccessPanel {...base} />)
    expect(screen.queryByText(NOTE)).toBeNull()
    expect(screen.queryByRole('button', { name: 'Marquer comme terminée' })).toBeNull()
  })
})
