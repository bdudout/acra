// Recette 2026-12-16 (v2-couloir-3, KO-D2) : le lien « Conformité » du cockpit renvoyait la DIRECTION_METIER
// (qui ne lit pas la conformité) vers le tableau de bord. Sans droit de lecture, aucun lien vers /conformite.
import { totauxRisques } from '../../helpers/totaux-risques'
import { render, screen } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import PilotageGrc from '@/components/PilotageGrc'

vi.mock('@/lib/i18n/context', async () => {
  const { fr } = await import('@/lib/i18n/fr')
  return { useTranslation: () => ({ t: fr, locale: 'fr' }) }
})
vi.mock('@/lib/use-filtres-url', async () => {
  const { useState } = await import('react')
  return { useFiltresUrl: () => useState<Record<string, unknown>>({}) }
})
vi.mock('next/link', () => ({ default: ({ children, href, className }: { children: React.ReactNode; href: string; className?: string }) => <a href={href} className={className}>{children}</a> }))
vi.mock('@/components/NouvelleAnalyseMenu', () => ({ default: () => null }))
vi.mock('@/components/ProjetsSuivi', () => ({ default: () => null }))
vi.mock('@/components/HeatmapGridHtml', () => ({ default: () => null }))

const vide = totauxRisques({ total: 0, eleve: 0, moyen: 0, faible: 0, nonCote: 0 })
const actions = { total: 0, faits: 0, enCours: 0, aFaire: 0, enRetard: 0, tauxAvancement: 0 }
const ROLLUP = { active: true, orgCount: 1, modules: { incidents: false, controles: false, audit: false, appetit: false, kri: false, reglementaire: false }, consolide: { risques: vide, actions }, parOrg: [] }
beforeEach(() => {
  vi.stubGlobal('fetch', vi.fn((url: string) => Promise.resolve({ ok: true, json: async () => (url.startsWith('/api/grc/rollup') ? ROLLUP : {}) })))
})
const liensConformite = () => [...document.querySelectorAll('a')].filter(a => a.getAttribute('href') === '/conformite')

describe('PilotageGrc — lien Conformité selon le droit de lecture', () => {
  it('rôle qui lit la conformité : lien présent', async () => {
    render(<PilotageGrc lireConformite />)
    await screen.findByText('Cartographie')
    expect(liensConformite()).toHaveLength(1)
  })
  it('rôle sans lecture de la conformité (DIRECTION_METIER) : aucun lien vers /conformite', async () => {
    render(<PilotageGrc lireConformite={false} />)
    await screen.findByText('Cartographie')
    expect(liensConformite()).toHaveLength(0)
  })
})
