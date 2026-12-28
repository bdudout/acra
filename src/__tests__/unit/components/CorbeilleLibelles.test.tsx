// Recette 2026-12-16 (KO-12) : libellés de la corbeille — la suppression d'une analyse est récupérable (pas « définitive »),
// et la confirmation d'une restauration ne s'intitule plus « Confirmer la suppression » avec un bouton « Supprimer ».
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { fr } from '@/lib/i18n/fr'
import { en } from '@/lib/i18n/en'
import { de } from '@/lib/i18n/de'
import { es } from '@/lib/i18n/es'
import { it as itLang } from '@/lib/i18n/it'

vi.mock('@/lib/i18n/context', async () => {
  const { fr } = await import('@/lib/i18n/fr')
  return { useTranslation: () => ({ t: fr, locale: 'fr' }) }
})
vi.mock('next-auth/react', () => ({ useSession: () => ({ data: { user: { id: 'adm', role: 'ADMIN' } }, status: 'authenticated' }) }))
vi.mock('next/navigation', () => ({ useRouter: () => ({ replace: vi.fn(), push: vi.fn(), refresh: vi.fn() }), usePathname: () => '/admin/recovery' }))
vi.mock('@/components/Navbar', () => ({ default: () => null }))
vi.mock('@/components/EspaceParametres', () => ({ default: ({ children }: { children: React.ReactNode }) => children }))
import RecoveryPage from '@/app/admin/recovery/page'
import CorbeilleElements from '@/components/CorbeilleElements'

describe('corbeille — libellés (KO-12)', () => {
  it('suppression d\'une analyse : récupérable, sans « définitivement » (5 langues)', () => {
    expect(fr.deleteDialog.analyse).not.toMatch(/^Supprimer définitivement/i)
    expect(fr.deleteDialog.analyse).toMatch(/corbeille/)
    expect(fr.deleteDialog.analyse).toContain('{days}')
    for (const l of [en, de, es, itLang]) expect(l.deleteDialog.analyse).toContain('{days}')
  })

  it('restauration d\'une analyse : titre et bouton de restauration', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({ analyses: [{ id: 'a1', nom: 'RCA-01', organisation: null, secteur: null, statut: 'APPROUVE', deletedAt: '2026-12-16T10:00:00.000Z', daysRemaining: 30, user: null }], elements: [] }), { status: 200 })))
    render(<RecoveryPage />)
    fireEvent.click(await screen.findByRole('button', { name: fr.admin.recovery.restore }))
    const dialog = await screen.findByRole('dialog')
    expect(within(dialog).getByText(fr.admin.recovery.restoreTitle)).toBeTruthy()
    expect(within(dialog).queryByText(fr.deleteDialog.title)).toBeNull()
    expect(within(dialog).getByRole('button', { name: fr.admin.recovery.restore })).toBeTruthy()
    expect(within(dialog).queryByRole('button', { name: fr.deleteDialog.confirmBtn })).toBeNull()
    vi.unstubAllGlobals()
  })

  it('purge d\'une analyse : bouton « Supprimer définitivement »', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({ analyses: [{ id: 'a1', nom: 'RCA-01', organisation: null, secteur: null, statut: 'EN_COURS', deletedAt: '2026-12-16T10:00:00.000Z', daysRemaining: 30, user: null }], elements: [] }), { status: 200 })))
    render(<RecoveryPage />)
    fireEvent.click(await screen.findByRole('button', { name: fr.admin.recovery.purge }))
    const dialog = await screen.findByRole('dialog')
    expect(within(dialog).getByRole('button', { name: fr.admin.recovery.purge })).toBeTruthy()
    vi.unstubAllGlobals()
  })

  it('restauration d\'un incident : titre de restauration', async () => {
    render(<CorbeilleElements initial={[{ id: 'c1', type: 'INCIDENT', intitule: 'Panne', supprimeLe: '2026-10-06T10:00:00.000Z', daysRemaining: 30 }]} />)
    fireEvent.click(screen.getByRole('button', { name: /Restaurer/ }))
    await waitFor(() => expect(within(screen.getByRole('dialog')).getByText(fr.admin.recovery.restoreTitle)).toBeTruthy())
  })
})
