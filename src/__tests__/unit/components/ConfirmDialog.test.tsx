/**
 * ConfirmDialog.test.tsx — boîte de confirmation accessible.
 *
 * Couvre le comportement de base ET la confirmation PAR SAISIE (`requireText`) :
 * pour une action très destructrice (purge des organisations démo), le bouton de
 * confirmation reste désactivé tant que l'opérateur n'a pas tapé le mot exact.
 */
import { describe, it, expect, vi } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import ConfirmDialog from '@/components/ConfirmDialog'

describe('ConfirmDialog — comportement de base', () => {
  it('déclenche onConfirm au clic sur le bouton de confirmation', () => {
    const onConfirm = vi.fn(); const onCancel = vi.fn()
    render(<ConfirmDialog message="Supprimer ?" confirmLabel="Supprimer" onConfirm={onConfirm} onCancel={onCancel} />)
    fireEvent.click(screen.getByRole('button', { name: 'Supprimer' }))
    expect(onConfirm).toHaveBeenCalledOnce()
  })

  it('déclenche onCancel au clic sur Annuler', () => {
    const onConfirm = vi.fn(); const onCancel = vi.fn()
    render(<ConfirmDialog message="Supprimer ?" onConfirm={onConfirm} onCancel={onCancel} />)
    fireEvent.click(screen.getByRole('button', { name: /Annuler/i }))
    expect(onCancel).toHaveBeenCalledOnce()
  })
})

describe('ConfirmDialog — confirmation par saisie (requireText)', () => {
  it('garde la confirmation désactivée tant que le mot exact n’est pas saisi', () => {
    const onConfirm = vi.fn()
    render(
      <ConfirmDialog
        message="Purger ?" confirmLabel="Purger"
        requireText="PURGER" requireTextLabel="Tapez PURGER pour confirmer"
        onConfirm={onConfirm} onCancel={vi.fn()}
      />,
    )
    const confirm = screen.getByRole('button', { name: 'Purger' })
    const input = screen.getByLabelText('Tapez PURGER pour confirmer')

    expect(confirm).toBeDisabled()

    fireEvent.change(input, { target: { value: 'PURG' } })
    expect(confirm).toBeDisabled()

    fireEvent.change(input, { target: { value: 'PURGER' } })
    expect(confirm).toBeEnabled()

    fireEvent.click(confirm)
    expect(onConfirm).toHaveBeenCalledOnce()
  })

  it('ne déclenche pas onConfirm si la saisie est incorrecte', () => {
    const onConfirm = vi.fn()
    render(
      <ConfirmDialog
        message="Purger ?" confirmLabel="Purger"
        requireText="PURGER" requireTextLabel="Tapez PURGER pour confirmer"
        onConfirm={onConfirm} onCancel={vi.fn()}
      />,
    )
    fireEvent.change(screen.getByLabelText('Tapez PURGER pour confirmer'), { target: { value: 'purger' } })
    fireEvent.click(screen.getByRole('button', { name: 'Purger' }))
    expect(onConfirm).not.toHaveBeenCalled()
  })
})

// Recette v2-rejeu-4 K3 : « Suspendre » (warning) 2,13:1 et « Marquer comme terminée » (success) 3,21:1.
// Le bouton garde text-white dans les deux thèmes (fond coloré non remappé) : chaque fond, au repos
// et au survol, doit offrir ≥ 4,5:1 avec le blanc.
describe('ConfirmDialog — contraste WCAG AA de toutes les variantes', () => {
  const HEX: Record<string, string> = {
    'red-600': '#e7000b', 'red-700': '#c10007', 'red-800': '#9f0712',
    'amber-700': '#bb4d00', 'amber-800': '#973c00',
    'green-700': '#008236', 'green-800': '#016630',
    'ebios-600': '#4f46e5', 'ebios-700': '#4338ca',
  }
  for (const variant of ['danger', 'warning', 'primary', 'success'] as const) {
    it(`variante ${variant} : texte blanc ≥ 4,5:1 au repos et au survol`, async () => {
      const { contrastRatio } = await import('@/lib/contrast-color')
      render(<ConfirmDialog message="?" confirmLabel="OK" variant={variant} onConfirm={vi.fn()} onCancel={vi.fn()} />)
      const cls = screen.getByRole('button', { name: 'OK' }).className.split(/\s+/)
      expect(cls).toContain('text-white')
      const fonds = cls.filter(c => /^(hover:)?bg-[a-z]+-\d{3}$/.test(c)).map(c => c.replace(/^hover:bg-|^bg-/, ''))
      expect(fonds.length, cls.join(' ')).toBe(2)
      for (const f of fonds) {
        expect(HEX[f], `couleur ${f} non répertoriée ou non conforme`).toBeDefined()
        expect(contrastRatio('#ffffff', HEX[f]), f).toBeGreaterThanOrEqual(4.5)
      }
    })
  }
})
