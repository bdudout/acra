/**
 * CataloguePanels.a11y.test.tsx — panneaux « catalogue » en ligne (contrôles-types, traitements RGPD types,
 * modèles de mission d'audit) :
 * boîte non modale (pas de voile), focus placé dans le panneau, Échap = « Fermer », focus rendu au bouton
 * d'ouverture (audit UX 2026-12-15, B2).
 */
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import ControleCataloguePanel from '@/components/ControleCataloguePanel'
import RopaCataloguePanel from '@/components/RopaCataloguePanel'
import AuditModelePicker from '@/components/AuditModelePicker'

vi.mock('@/lib/i18n/context', async () => {
  const { fr } = await import('@/lib/i18n/fr')
  return { useTranslation: () => ({ t: fr, locale: 'fr' }) }
})

const json = (body: unknown) => Promise.resolve({ ok: true, status: 200, json: async () => body } as Response)

beforeEach(() => {
  vi.stubGlobal('fetch', vi.fn((url: string) => String(url).startsWith('/api/audit/modeles')
    ? json({ templates: [], processes: [], risks: [], ownedProcesses: {}, ownedRiskKeys: [] })
    : String(url).startsWith('/api/ropa')
    ? json({ items: [{ key: 'rh', nom: 'Gestion du personnel', finalite: 'Paie', baseLegale: '', dureeConservation: '', categoriesPersonnes: [], status: 'NEW' }] })
    : json({ templates: [], referentiels: [{ id: 'r1', nom: 'ISO 27001', count: 0 }], processes: [], risks: [], ownedProcessKeys: [], ownedRiskKeys: [] })))
})

describe.each([
  ['ControleCataloguePanel', () => <ControleCataloguePanel onImported={vi.fn()} />, 'Ajouter depuis le catalogue', 'Catalogue des contrôles-types'],
  ['RopaCataloguePanel', () => <RopaCataloguePanel onImported={vi.fn()} />, 'Traitements types (registre type CNIL)', 'Traitements types'],
  ['AuditModelePicker', () => <AuditModelePicker onApply={vi.fn()} />, 'Partir d’un modèle', 'Modèles de mission'],
])('%s — accessibilité clavier', (_n, rendu, ouvrir, titre) => {
  it('panneau non modal nommé ; le focus y entre à l’ouverture', async () => {
    const user = userEvent.setup()
    render(rendu())
    await user.click(screen.getByRole('button', { name: ouvrir }))
    const panneau = screen.getByRole('dialog', { name: titre })
    expect(panneau).not.toHaveAttribute('aria-modal')
    expect(panneau).toContainElement(document.activeElement as HTMLElement)
    await waitFor(() => expect(fetch).toHaveBeenCalled())
  })
  it('Échap ferme le panneau et rend le focus au bouton d’ouverture', async () => {
    const user = userEvent.setup()
    render(rendu())
    await user.click(screen.getByRole('button', { name: ouvrir }))
    await waitFor(() => expect(fetch).toHaveBeenCalled())
    await user.keyboard('{Escape}')
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: ouvrir })).toHaveFocus()
  })
})
