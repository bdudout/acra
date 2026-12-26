// Recette n° 62 (suite) : la vue d'ensemble du tableau de bord affichait 80 % et « Atelier 5/5 »
// pour une analyse APPROUVÉE ; une analyse approuvée est finalisée comme une terminée.
import { render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import AnalysesChart from '@/components/AnalysesChart'
import { niveauxDeRisque } from '@/lib/risk-scale'
import { fr } from '@/lib/i18n/fr'

vi.mock('@/lib/i18n/context', async () => {
  const { fr } = await import('@/lib/i18n/fr')
  return { useTranslation: () => ({ t: fr, locale: 'fr' }) }
})
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn() }) }))

const analyse = (statut: string, approuveLe: string | null = null) => ({
  id: statut, nom: `Analyse ${statut}`, statut, approuveLe, atelierCourant: 5, updatedAt: '2026-10-02',
  risques: [], mesures: [], _count: { sourcesRisque: 0, scenariosStrategiques: 0, risques: 0, mesures: 0 },
})

describe('AnalysesChart — statut finalisé (n° 62)', () => {
  it('analyse approuvée : 100 % et libellé « Approuvée »', () => {
    render(<AnalysesChart niveaux={niveauxDeRisque()} analyses={[analyse('APPROUVE')]} />)
    expect(screen.getByText('100%')).toBeInTheDocument()
    expect(screen.getByText(fr.statusLabels.APPROUVE)).toBeInTheDocument()
  })
  it('fusion visuelle : TERMINE approuvée → « Approuvée » ; TERMINE jamais approuvée → « Terminée »', () => {
    const { unmount } = render(<AnalysesChart niveaux={niveauxDeRisque()} analyses={[analyse('TERMINE', '2026-12-01')]} />)
    expect(screen.getByText(fr.statusLabels.APPROUVE)).toBeInTheDocument()
    expect(screen.queryByText(fr.statusLabels.TERMINE)).toBeNull()
    unmount()
    render(<AnalysesChart niveaux={niveauxDeRisque()} analyses={[analyse('TERMINE')]} />)
    expect(screen.getByText(fr.statusLabels.TERMINE)).toBeInTheDocument()
  })
  it('analyse en cours à l’atelier 5 : 80 %', () => {
    render(<AnalysesChart niveaux={niveauxDeRisque()} analyses={[analyse('EN_COURS')]} />)
    expect(screen.getByText('80%')).toBeInTheDocument()
  })
})
