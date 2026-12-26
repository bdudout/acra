// Refonte 2026-12 (vue 03) : mêmes indicateurs, exports, filtres et liens (keep) ; niveau global avec libellé ; indicateurs par domaine.
import { totauxRisques } from '../../helpers/totaux-risques'
import { fireEvent, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import PilotageGrc from '@/components/PilotageGrc'
import HeatmapGridHtml from '@/components/HeatmapGridHtml'
import { fr } from '@/lib/i18n/fr'
import { contrastRatio } from '@/lib/contrast-color'

vi.mock('@/lib/i18n/context', async () => {
  const { fr } = await import('@/lib/i18n/fr')
  return { useTranslation: () => ({ t: fr, locale: 'fr' }) }
})
vi.mock('@/lib/use-filtres-url', async () => {
  const { useState } = await import('react')
  return { useFiltresUrl: () => useState<Record<string, unknown>>({}) }
})
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn() }), usePathname: () => '/pilotage', useSearchParams: () => new URLSearchParams() }))

const p = fr.pilotage
const grid = { gravites: [4, 3, 2, 1], vraisemblances: [1, 2, 3, 4], counts: { 4: { 2: 2 }, 3: { 3: 1 } }, buckets: { 4: { 2: 'moyen' }, 3: { 3: 'faible' } }, couleurs: { 4: { 2: '#facc15' } } } as never
const risques = totauxRisques({ total: 14, eleve: 0, moyen: 8, faible: 6, nonCote: 0, grid })
const actions = { total: 4, faits: 0, enCours: 1, aFaire: 3, enRetard: 1, tauxAvancement: 0 }
const rollup = (ras: boolean) => ({
  active: true, orgCount: 1, modules: { incidents: true, controles: true, audit: true, appetit: true, ras, kri: true, reglementaire: true },
  consolide: {
    risques, actions, incidents: { total: 9, ouverts: 5, perteNette: 794500, aQualifier: 0 }, controles: { controles: 2, evaluees: 2, conformes: 1, anomalies: 1, tauxConformite: 50 },
    audit: { missions: 1, constats: 2, critiques: 1, recosEnRetard: 2, tauxResolution: 0 }, appetit: { total: 14, evalues: 14, horsAppetit: 6, dansAppetit: 8, sansSeuil: 0 },
    kri: { total: 4, normal: 0, alerte: 2, critique: 1, inconnu: 0, enAlerte: 3 }, dora: { evalues: 5, majeurs: 3, significatifs: 0, mineurs: 2 },
    quatreNiveaux: [{ niveau: 'N1', activite: 3, attention: 1, enRetard: 0 }],
  },
  parOrg: [{ orgId: 'o1', orgNom: 'StarBank', risques, actions, incidents: { total: 9, ouverts: 5, perteNette: 794500 }, horsAppetit: 6, kriEnAlerte: 3, doraMajeurs: 3 }],
})
let donnees: unknown
beforeEach(() => {
  donnees = rollup(true)
  vi.stubGlobal('fetch', vi.fn(async (url: string) => ({ ok: true, json: async () => (url.startsWith('/api/grc/rollup') ? donnees : {}) })))
})
const lien = (nom: string, valeur: string) => screen.getByRole('link', { name: new RegExp(`^${nom.replace(/[\\()/]/g, '\\$&')}\\s*${valeur}$`) })

describe('pilotage — contenu conservé', () => {
  it('niveau global libellé, sans bandeau rouge plein ; points d’alerte dépliables et reliés', async () => {
    const { container } = render(<PilotageGrc />)
    expect(await screen.findByText(p.verdictNiveaux.ELEVE)).toBeInTheDocument()
    expect(screen.getByText(new RegExp(p.verdictTitle))).toBeInTheDocument()
    expect(container.querySelector('.bg-red-600.rounded-lg')).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: new RegExp(p.verdictAlertes.replace(/[\\()]/g, '\\$&')) }))
    expect(screen.getByRole('link', { name: p.verdictSignaux.kriCritique })).toHaveAttribute('href', '/kri?statut=critique')
    expect(screen.getByRole('link', { name: p.verdictSignaux.doraMajeurs })).toHaveAttribute('href', '/incidents')
  })
  it('exports : appétence, trois dossiers de comité, contrôle interne en deux formats', async () => {
    render(<PilotageGrc />)
    await userEvent.click(await screen.findByRole('button', { name: fr.nav.exporter }))
    expect(screen.getAllByRole('menuitem').map(e => e.getAttribute('href'))).toEqual([
      '/api/appetit/ras?lang=fr', '/api/comites/pack?type=RISQUES&lang=fr', '/api/comites/pack?type=CONFORMITE&lang=fr', '/api/comites/pack?type=INCIDENTS&lang=fr',
      '/api/reglementaire/rapport-controle-interne?lang=fr', '/api/reglementaire/rapport-controle-interne?lang=fr&format=pptx',
    ])
  })
  it('sans module RAS : pas d’export RAS ; sans droit de création : pas de « Nouvelle analyse »', async () => {
    donnees = rollup(false)
    const { unmount } = render(<PilotageGrc />)
    await userEvent.click(await screen.findByRole('button', { name: fr.nav.exporter }))
    expect(screen.getAllByRole('menuitem')).toHaveLength(5)
    expect(screen.queryByRole('button', { name: new RegExp(fr.dashboard.newAnalysis) })).toBeNull()
    unmount()
    render(<PilotageGrc canCreateAnalyse />)
    expect(await screen.findByRole('button', { name: new RegExp(fr.dashboard.newAnalysis) })).toBeInTheDocument()
  })
  it('indicateurs : valeurs et destinations, regroupés par domaine', async () => {
    render(<PilotageGrc />)
    await screen.findByText(p.heatmapTitle)
    const attendus: [string, string, string][] = [
      [p.total, '14', '/registre'], ['Critique', '0', '/registre?niveau=4'], ['Majeur', '0', '/registre?niveau=3'], ['Modéré', '8', '/registre?niveau=2'], ['Mineur', '6', '/registre?niveau=1'],
      [p.incidentsOuverts, '5', '/incidents?statut=OUVERTS'], [p.tauxConformite, '50%', '/controles'], [p.anomalies, '1', '/controles?vue=anomalies'],
      [p.constatsCritiques, '1', '/audit?constat=critique'], [p.recosEnRetard, '2', '/audit?reco=retard'], [p.horsAppetit, '6', '/cartographie'], [p.dansAppetit, '8.14', '/cartographie'],
      [p.kriCritiques, '1', '/kri?statut=CRITIQUE'], [p.kriEnAlerte, '3', '/kri?statut=ALERTE'],
    ]
    for (const [nom, v, href] of attendus) expect(lien(nom, v), nom).toHaveAttribute('href', href)
    expect(screen.getByRole('link', { name: new RegExp(p.perteNette.replace(/[\\()]/g, '\\$&')) })).toHaveAttribute('href', '/incidents')
    for (const texte of [p.avancement, p.enRetard, p.doraMajeurs, p.doraEvalues, p.quatreNiveauxTitre]) expect(screen.getAllByText(texte).length, texte).toBeGreaterThan(0)
    const incidents = screen.getByRole('region', { name: fr.nav.incidents })
    expect(within(incidents).getByText(p.doraMajeurs)).toBeInTheDocument()
    expect(within(screen.getByRole('region', { name: fr.nav.kri })).getByText(p.kriCritiques)).toBeInTheDocument()
  })
  it('filtres et exports du périmètre filtré présents ; tableau par organisation', async () => {
    render(<PilotageGrc />)
    await screen.findByText(p.heatmapTitle)
    expect(screen.getAllByRole('combobox')).toHaveLength(7)
    for (const f of [fr.filtres.csv, fr.filtres.xlsx, fr.filtres.pdf]) expect(screen.getByRole('button', { name: f })).toBeInTheDocument()
    expect(screen.getByRole('cell', { name: 'StarBank' })).toBeInTheDocument()
  })
})

describe('matrice du pilotage', () => {
  it('axes nommés ; chiffre lisible quelle que soit la couleur configurée', () => {
    render(<HeatmapGridHtml grid={grid} axisLabel={p.heatmapAxis} />)
    expect(screen.getByText(fr.cartographie.axisGravite)).toBeInTheDocument()
    expect(screen.getByText(fr.cartographie.axisVraisemblance)).toBeInTheDocument()
    const c = screen.getByText('2', { selector: '[title]' })
    const hex = (rgb: string) => '#' + rgb.match(/\d+/g)!.slice(0, 3).map(n => Number(n).toString(16).padStart(2, '0')).join('')
    expect(contrastRatio(hex(c.style.color), '#facc15')).toBeGreaterThanOrEqual(4.5)
  })
})
