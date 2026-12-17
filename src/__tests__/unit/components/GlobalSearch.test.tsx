// Recette v2-rejeu-4 K4 : le champ de recherche globale portait aria-expanded sans role="combobox"
// (axe aria-allowed-attr, critical). Modèle ARIA combobox + listbox, navigation clavier inchangée.
import { act, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import GlobalSearch from '@/components/GlobalSearch'
import { de } from '@/lib/i18n/de'

const push = vi.fn()
vi.mock('next/navigation', () => ({ useRouter: () => ({ push }) }))
vi.mock('@/lib/i18n/context', async () => {
  const { de } = await import('@/lib/i18n/de')
  return { useTranslation: () => ({ t: de, locale: 'de' }) }
})

const RESULTATS = {
  analyses: [{ id: 'a1', nom: 'Analyse Alpha', statut: 'EN_COURS', organisation: null }],
  risques: [{ id: 'r1', nom: 'Risque Beta', niveauRisque: 9, analyseId: 'a1', analyse: { nom: 'Analyse Alpha' } }],
  actions: [],
}

beforeEach(() => {
  vi.useFakeTimers()
  push.mockReset()
})
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals() })

async function saisir(valeur: string, data: unknown = RESULTATS) {
  vi.stubGlobal('fetch', vi.fn(async () => ({ ok: true, json: async () => data })))
  const input = screen.getByRole('combobox', { name: de.a11y.globalSearch })
  fireEvent.change(input, { target: { value: valeur } })
  await act(async () => { await vi.advanceTimersByTimeAsync(200) })
  return input
}

describe('GlobalSearch — modèle ARIA combobox', () => {
  it('le champ est un combobox fermé : aria-expanded=false, autocomplétion en liste, pas de aria-controls orphelin', () => {
    render(<GlobalSearch />)
    const input = screen.getByRole('combobox', { name: de.a11y.globalSearch })
    expect(input).toHaveAttribute('aria-expanded', 'false')
    expect(input).toHaveAttribute('aria-autocomplete', 'list')
    expect(input).not.toHaveAttribute('aria-controls')
    expect(input).not.toHaveAttribute('aria-activedescendant')
  })

  it('ouvert : aria-controls désigne la listbox affichée', async () => {
    render(<GlobalSearch />)
    const input = await saisir('al')
    expect(input).toHaveAttribute('aria-expanded', 'true')
    const listbox = screen.getByRole('listbox')
    expect(input.getAttribute('aria-controls')).toBe(listbox.id)
    expect(screen.getAllByRole('option')).toHaveLength(2)
  })

  it('flèches : aria-activedescendant suit l’option active, Entrée navigue (clavier inchangé)', async () => {
    render(<GlobalSearch />)
    const input = await saisir('al')
    fireEvent.keyDown(input, { key: 'ArrowDown' })
    const [o1, o2] = screen.getAllByRole('option')
    expect(o1).toHaveAttribute('aria-selected', 'true')
    expect(input.getAttribute('aria-activedescendant')).toBe(o1.id)
    fireEvent.keyDown(input, { key: 'ArrowDown' })
    expect(input.getAttribute('aria-activedescendant')).toBe(o2.id)
    expect(o1.id).not.toBe(o2.id)
    fireEvent.keyDown(input, { key: 'Enter' })
    expect(push).toHaveBeenCalledWith('/analyses/a1/atelier/5')
    expect(input).toHaveAttribute('aria-expanded', 'false')
  })

  it('Échap ferme la liste', async () => {
    render(<GlobalSearch />)
    const input = await saisir('al')
    fireEvent.keyDown(input, { key: 'Escape' })
    expect(input).toHaveAttribute('aria-expanded', 'false')
    expect(screen.queryByRole('listbox')).toBeNull()
  })

  it('libellés des groupes et « aucun résultat » traduits (pas de français en allemand)', async () => {
    render(<GlobalSearch />)
    await saisir('al')
    expect(screen.getByText(de.a11y.globalSearchGroupAnalyses)).toBeInTheDocument()
    expect(screen.getByText(de.a11y.globalSearchGroupRisks)).toBeInTheDocument()
    await saisir('zz', { analyses: [], risques: [], actions: [] })
    expect(screen.getByText(de.a11y.globalSearchNoResults.replace('{q}', 'zz'))).toBeInTheDocument()
    expect(screen.queryByText(/Aucun résultat/)).toBeNull()
  })
})
