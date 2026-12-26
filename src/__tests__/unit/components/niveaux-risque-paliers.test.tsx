// Échelle de risque à 3 ou 5 paliers : les écrans suivent la configuration, sans palier livré ni case manquante.
import { render, screen, within } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import AnalysesChart from '@/components/AnalysesChart'
import RiskFiltersBar from '@/components/RiskFiltersBar'
import ResidualRisksPanel from '@/components/ResidualRisksPanel'
import { resumeRisquesResiduels } from '@/lib/acceptation-residuels'
import { creerClasseur, niveauxDeRisque } from '@/lib/risk-scale'
import { fr } from '@/lib/i18n/fr'

vi.mock('@/lib/i18n/context', async () => {
  const { fr } = await import('@/lib/i18n/fr')
  return { useTranslation: () => ({ t: fr, locale: 'fr' }) }
})
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }) }))

const echelle = (...noms: string[]) => ({
  seuilsMatrice: noms.map((label, i) => ({ scoreMin: Math.floor(25 / noms.length) * i + 1, scoreMax: i === noms.length - 1 ? 25 : Math.floor(25 / noms.length) * (i + 1), label, couleur: '#2563eb' })),
})

describe.each([['3 paliers', ['Bas', 'Moyen', 'Haut']], ['5 paliers', ['N1', 'N2', 'N3', 'N4', 'N5']]] as const)('%s', (_n, noms) => {
  const cfg = echelle(...noms)
  const haut = [...noms].reverse()
  it('filtre du registre : une option par palier, puis « non coté »', () => {
    render(<RiskFiltersBar filters={{}} onChange={vi.fn()} taxo={[]} tr={k => k} processus={[]} entites={[]} niveaux={niveauxDeRisque(cfg)} />)
    const liste = screen.getAllByRole('combobox').find(c => within(c).queryByText(haut[0]))!
    expect(within(liste).getAllByRole('option').map(o => o.textContent).slice(1)).toEqual([...haut, fr.filtres.levels.nonCote])
  })
  it('tableau de bord : légende et compteur du palier le plus haut', () => {
    const classer = creerClasseur(cfg)
    const risque = (n: number) => ({ niveauRisque: n, niveauResiduel: null, strategie: 'REDUIRE', niveau: classer({ score: n }) })
    render(<AnalysesChart niveaux={niveauxDeRisque(cfg)} analyses={[{ id: 'a', nom: 'A', statut: 'EN_COURS', approuveLe: null, atelierCourant: 1, updatedAt: '2026-12-26', risques: [risque(1), risque(25)], mesures: [], _count: { sourcesRisque: 0, scenariosStrategiques: 0, risques: 2, mesures: 0 } }]} />)
    for (const nom of noms) expect(screen.getAllByText(nom).length).toBeGreaterThan(0)
    expect(screen.getByRole('img', { name: `${haut[0]} : 1, ${noms[0]} : 1` })).toBeInTheDocument()
  })
  it('risques résiduels : un compteur par palier', () => {
    render(<ResidualRisksPanel analyseId="a" statut="EN_ATTENTE" le={null} commentaire={null} canAct={false} locale="fr" statutAnalyse="SOUMIS" risquesHref="/x" resume={resumeRisquesResiduels([{ niveauResiduel: 25 }], cfg)} />)
    expect(screen.getAllByRole('listitem').map(l => l.textContent)).toEqual([`${haut[0]} 1`, ...haut.slice(1).map(n => `${n} 0`), `${fr.residualRisks.unrated} 0`])
  })
})
