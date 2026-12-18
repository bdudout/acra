// Fusion VISUELLE « Approuvée » / « Terminée » (décision du propriétaire, 2026-12-18) : une analyse approuvée est
// une analyse terminée. Le bouton « Marquer comme terminée » n'est plus proposé (le PATCH {statut:'TERMINE'} reste
// accepté par le serveur, cf. analyse-statut-transition) ; la carte de statut affiche « Approuvée » pour APPROUVE
// et pour TERMINE approuvée (mention « clôturée »), « Terminée » pour une TERMINE jamais approuvée.
import { render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import AccessPanel from '@/components/AccessPanel'
import { fr } from '@/lib/i18n/fr'

vi.mock('@/lib/i18n/context', async () => {
  const { fr } = await import('@/lib/i18n/fr')
  return { useTranslation: () => ({ t: fr, locale: 'fr' }) }
})
vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: vi.fn(), push: vi.fn() }) }))

const base = {
  analyseId: 'a1', statut: 'APPROUVE', ownerId: 'auteur', currentUserId: 'rm1', currentUserRole: 'RISK_MANAGER' as const,
  canManage: false, canSubmit: false, canApprove: true, canEdit: true, approuveLe: '2026-12-15T10:00:00.000Z',
}
const BOUTON = /Marquer comme terminée/
const GEL = /gelée après l’acceptation des risques/

describe('AccessPanel — fusion « Approuvée » / « Terminée »', () => {
  it('APPROUVE, approbateur habilité : pas de bouton « Marquer comme terminée » ni de note de gel', () => {
    render(<AccessPanel {...base} />)
    expect(screen.queryByRole('button', { name: BOUTON })).toBeNull()
    expect(screen.queryByText(GEL)).toBeNull()
    expect(screen.getByText(fr.access.approvedMsg)).toBeInTheDocument()
    expect(screen.getByText(new RegExp(fr.statusLabels.APPROUVE))).toBeInTheDocument()
  })
  it('TERMINE approuvée : badge « Approuvée », mention « clôturée », message d’analyse approuvée', () => {
    render(<AccessPanel {...base} statut="TERMINE" />)
    expect(screen.getByText(new RegExp(fr.statusLabels.APPROUVE))).toBeInTheDocument()
    expect(screen.queryByText(new RegExp(fr.statusLabels.TERMINE))).toBeNull()
    expect(screen.getByText(fr.analyses.closedNote)).toBeInTheDocument()
    expect(screen.getByText(fr.access.approvedMsg)).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: BOUTON })).toBeNull()
  })
  it('TERMINE jamais approuvée (ancienne fin d’atelier) : garde « Terminée », sans message d’approbation', () => {
    render(<AccessPanel {...base} statut="TERMINE" approuveLe={null} />)
    expect(screen.getByText(new RegExp(fr.statusLabels.TERMINE))).toBeInTheDocument()
    expect(screen.queryByText(fr.analyses.closedNote)).toBeNull()
    expect(screen.queryByText(fr.access.approvedMsg)).toBeNull()
  })
})
