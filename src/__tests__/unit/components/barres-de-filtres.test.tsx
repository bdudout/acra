import { readFileSync } from 'node:fs'
import { fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import Recherche from '@/components/ui/Recherche'
import { fr } from '@/lib/i18n/fr'

vi.mock('@/lib/i18n/context', async () => { const t = (await import('@/lib/i18n/fr')).fr; return { useTranslation: () => ({ t, locale: 'fr' }) } })

// Demande du 2026-12-28 : recherches et filtres au même format dans toutes les vues.
const LISTES = ['IncidentsManager', 'RegistreRisques', 'RisquesClient', 'ProjetsManager', 'PlansActionsView', 'SuiviRegulateurManager', 'AuditManager', 'ControlesManager']

describe('barres de filtres', () => {
  it('la recherche porte un nom, transmet la saisie et s’efface', () => {
    const onChange = vi.fn()
    const { rerender } = render(<Recherche valeur="" onChange={onChange} label="Rechercher un risque" />)
    expect(screen.queryByRole('button', { name: fr.a11y.clearSearch })).toBeNull()
    fireEvent.change(screen.getByRole('searchbox', { name: 'Rechercher un risque' }), { target: { value: 'vol' } })
    expect(onChange).toHaveBeenLastCalledWith('vol')
    rerender(<Recherche valeur="vol" onChange={onChange} label="Rechercher un risque" />)
    fireEvent.click(screen.getByRole('button', { name: fr.a11y.clearSearch }))
    expect(onChange).toHaveBeenLastCalledWith('')
  })
  it.each(LISTES)('%s : recherche commune', nom => {
    const source = readFileSync(`src/components/${nom}.tsx`, 'utf8')
    expect(source).toContain("from '@/components/ui/Recherche'")
    expect(source).not.toMatch(/<input[^>]*type="search"/)
  })
  it.each(['RiskFiltersBar', 'FiltreEntite', 'McpProposalsQueue', 'AnalysesClient', 'DocumentsManager', 'ReferentielsManager', 'ProjetsManager', 'PlansActionsView', 'SuiviRegulateurManager', 'AuditManager', 'ControlesManager'])('%s : filtres au format commun', nom => {
    expect(readFileSync(`src/components/${nom}.tsx`, 'utf8')).toContain('champ-filtre')
  })
})
