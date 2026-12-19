// Lot « simplicité nouveaux utilisateurs » (audit UX 2026-12-15, C9) : « Signaler une erreur » sur une ligne de registre.
// Le formulaire ne s'écrase pas dans une cellule étroite (largeur minimale, champs empilés) et le focus part sur le motif.
import { fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import QualiteDonnee from '@/components/QualiteDonnee'
import { fr } from '@/lib/i18n/fr'

vi.mock('@/lib/i18n/context', async () => {
  const { fr } = await import('@/lib/i18n/fr')
  return { useTranslation: () => ({ t: fr, locale: 'fr' }) }
})
vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: vi.fn(), push: vi.fn() }) }))
vi.stubGlobal('fetch', vi.fn(async () => ({ ok: true, json: async () => ({}) })))

describe('QualiteDonnee — formulaire de signalement (C9)', () => {
  for (const peutDemander of [false, true]) {
    it(`focus sur le motif à l’ouverture (peutDemander=${peutDemander})`, () => {
      render(<QualiteDonnee cibleType="RISK_ITEM" cibleId="k1" statut="BROUILLON" contestee={false} peutDemander={peutDemander} blocageDemande={null} />)
      fireEvent.click(screen.getByRole('button', { name: fr.qualiteDonnee.actions }))
      fireEvent.click(screen.getByRole('menuitem', { name: fr.qualiteDonnee.signaler }))
      expect(screen.getByLabelText(fr.qualiteDonnee.motif)).toHaveFocus()
    })
  }
  it('formulaire lisible : largeur minimale et champs empilés', () => {
    render(<QualiteDonnee cibleType="RISK_ITEM" cibleId="k1" statut="BROUILLON" contestee={false} peutDemander={false} blocageDemande={null} />)
    fireEvent.click(screen.getByRole('button', { name: fr.qualiteDonnee.actions }))
    fireEvent.click(screen.getByRole('menuitem', { name: fr.qualiteDonnee.signaler }))
    const form = screen.getByLabelText(fr.qualiteDonnee.motif).closest('form')!
    expect(form.className).toMatch(/min-w-/)
    expect(form.className).toContain('flex-col')
  })
})
