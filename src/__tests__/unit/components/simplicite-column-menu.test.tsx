// Lot « simplicité nouveaux utilisateurs » (audit UX 2026-12-15, A8) : le bouton « Trier et filtrer » de chaque colonne
// porte le nom de sa colonne (plus de boutons homonymes répétés) et son chevron reste lisible (pas de gris pâle).
import { render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import ColumnMenu from '@/components/ColumnMenu'

vi.mock('@/lib/i18n/context', async () => {
  const { fr } = await import('@/lib/i18n/fr')
  return { useTranslation: () => ({ t: fr, locale: 'fr' }) }
})

describe('ColumnMenu (A8)', () => {
  it('nom accessible « Trier et filtrer : <colonne> » et chevron contrasté', () => {
    render(<table><thead><tr>
      <ColumnMenu label="Statut" sortKey="statut" sort={null} onSortCycle={vi.fn()} onSortDir={vi.fn()} onSortClear={vi.fn()} />
      <ColumnMenu label="Processus" sortKey="process" sort={null} onSortCycle={vi.fn()} onSortDir={vi.fn()} onSortClear={vi.fn()} />
    </tr></thead></table>)
    const statut = screen.getByRole('button', { name: 'Trier et filtrer : Statut' })
    expect(screen.getByRole('button', { name: 'Trier et filtrer : Processus' })).toBeTruthy()
    expect(statut.className).not.toMatch(/text-gray-(300|400)\b/)
  })
})
