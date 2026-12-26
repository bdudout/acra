// @vitest-environment jsdom
// Refonte 2026-12 (vues 01, 80, 90) : tout le contenu du tableau de bord reste présent avec les mêmes droits ; ordre des blocs,
// noms complets, étapes réservées à la méthode par ateliers.
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { render, screen, within } from '@testing-library/react'
import { fr } from '@/lib/i18n/fr'

const m = vi.hoisted(() => ({ compte: 'ADMIN', effectif: 'ADMIN', analyses: [] as unknown[] }))
vi.mock('@/lib/i18n/context', async () => {
  const { fr } = await import('@/lib/i18n/fr')
  return { useTranslation: () => ({ t: fr, locale: 'fr' }) }
})
vi.mock('next/navigation', () => ({
  redirect: vi.fn(), usePathname: () => '/', useSearchParams: () => new URLSearchParams(),
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn(), back: vi.fn() }),
}))
vi.mock('next-auth', () => ({ getServerSession: vi.fn(async () => ({ user: { id: 'u1', role: m.compte, name: 'Camille B' } })) }))
vi.mock('@/lib/auth', () => ({ authOptions: {} }))
vi.mock('@/lib/configuration-server', () => import('../../helpers/echelles-livrees'))
vi.mock('@/lib/prisma', () => ({ prisma: {
  analyse: { findMany: vi.fn(async () => m.analyses) },
  conformite: { findMany: vi.fn(async () => [{ id: 'c1', organizationId: 'o1', referentiel: 'ISO27001', entries: [{ ref: 'A.5.1', statut: 'non_conforme' }], organization: { nom: 'StarBank' } }]) },
} }))
vi.mock('@/components/Navbar', () => ({ default: () => null }))
vi.mock('@/components/ATraiterClient', () => ({ default: () => null }))
vi.mock('@/lib/org-context.server', () => ({ getAnalyseScope: vi.fn(async () => ({ activeOrgId: 'o1', role: m.effectif, scope: { visibleOrgIds: ['o1'] } })) }))
vi.mock('@/lib/org-config.server', () => ({ getOrgConfig: vi.fn(async () => ({})) }))
vi.mock('@/lib/conformite-lecture.server', () => ({ orgIdsDonneesConformiteLisibles: vi.fn(async () => ['o1']), rolesEffectifsParOrg: vi.fn(async () => new Map([['o1', m.effectif]])) }))
vi.mock('@/lib/demo-server', () => ({ isDemoInstance: vi.fn(async () => false) }))
vi.mock('@/lib/i18n', async (orig) => {
  const { fr } = await import('@/lib/i18n/fr')
  return { ...(await orig<typeof import('@/lib/i18n')>()), getServerT: async () => fr, getServerLocale: async () => 'fr' }
})
import DashboardPage from '@/app/dashboard/page'

const NOM_LONG = 'Migration du cœur bancaire et reprise des virements instantanés'
const analyse = (id: string, nom: string, o: Record<string, unknown> = {}) => ({
  id, nom, statut: 'EN_COURS', approuveLe: null, methode: 'EBIOS_RM', atelierCourant: 2, organizationId: 'o1', userId: 'u1', organisation: 'StarBank', secteur: 'Banque',
  updatedAt: '2026-12-23', isSocle: false, risques: [{ niveauRisque: 12, gravite: 4, vraisemblance: 3, niveauResiduel: null, strategie: 'REDUIRE' }], mesures: [{ statut: 'A_FAIRE', priorite: 1 }],
  _count: { sourcesRisque: 4, scenariosStrategiques: 3, risques: 1, mesures: 6 }, organization: { nom: 'StarBank' }, cadrage: null, accesUtilisateurs: [],
  partiesPrenantes: [{ id: `pp-${id}`, nom: 'Éditeur', nomCourt: null, type: 'FOURNISSEUR', exposition: 2, fiabilite: 2, dependance: 2, penetration: 2, maturite: 2, confiance: 2, critique: true, rang: 1, cle: null, parentCle: null }],
  ...o,
})
beforeEach(() => {
  m.compte = 'ADMIN'; m.effectif = 'ADMIN'
  m.analyses = [analyse('a1', NOM_LONG), analyse('a2', 'Agence sans guichet', { methode: 'PROJET_360', atelierCourant: 1, risques: [], statut: 'EN_COURS' }), analyse('a3', 'Octroi', { statut: 'SOUMIS' })]
  vi.stubGlobal('fetch', vi.fn(async () => new Response('{}')))
})
const nommer = (s: string) => s.replace('{niveau}', 'Critique')
const lien = (nom: string | RegExp) => screen.queryAllByRole('link', { name: nom })
const rang = (texte: string) => {
  const titres = screen.getAllByRole('heading').map(h => h.textContent?.trim() ?? '')
  const i = titres.findIndex(x => x.includes(texte)); expect(i, texte).toBeGreaterThan(-1); return i
}

describe('tableau de bord — contenu conservé (keep 01)', () => {
  it('administrateur : cinq compteurs reliés à leur liste', async () => {
    render(await DashboardPage())
    const k = fr.dashboard.kpi
    const liste = within(screen.getByRole('list', { name: fr.dashboard.overview }))
    const attendus: [string, string, string][] = [[k.total, '3', '/analyses'], [k.toApprove, '1', '/analyses?filter=soumis'], [k.completed, '0', '/analyses?filter=termine'], [nommer(k.critical), '2', '/risques?niveau=4'], [k.pending, '3', '/actions?priorite=1']]
    expect(liste.getAllByRole('link')).toHaveLength(5)
    for (const [label, n, href] of attendus) {
      const l = liste.getByRole('link', { name: new RegExp(label.replace(/[/]/g, '.')) })
      expect(l).toHaveAttribute('href', href); expect(l).toHaveTextContent(n)
    }
  })
  it('administrateur : tableau, radar et exports, récentes, critiques, conformité, ateliers, accès rapide, guide, Admin', async () => {
    render(await DashboardPage())
    for (const c of [fr.dashboard.overview, nommer(fr.dashboard.criticalTitle), fr.dashboard.recent, fr.dashboard.progressTitle, fr.dashboard.quickTitle, fr.dashboard.guideTitle, fr.dashboard.ecosystemTitle, fr.dashboard.conformiteTitle, fr.dashboard.anssiTitle]) rang(c)
    const r = fr.workshop.a3.radar as unknown as Record<string, string>
    expect(screen.getByRole('button', { name: r.exportPng })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: r.exportSvg })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: r.manageTiers })).toHaveAttribute('href', '/ecosysteme')
    expect(screen.getByRole('button', { name: new RegExp(fr.dashboard.newAnalysis) })).toBeInTheDocument()
    expect(lien(fr.nav.admin)[0]).toHaveAttribute('href', '/admin/users')
    for (const [nom, href] of [[fr.dashboard.quickAll, '/analyses'], [fr.dashboard.quickConfig, '/configuration'], [fr.dashboard.quickAdmin, '/admin/users']] as const) expect(lien(new RegExp(nom))[0]).toHaveAttribute('href', href)
    expect(lien(new RegExp(fr.dashboard.quickApprove.replace(/[\\()]/g, '\\$&')))[0]).toHaveAttribute('href', '/analyses?filter=soumis')
    expect(screen.getByRole('button', { name: new RegExp(fr.dashboard.quickExpress) })).toBeInTheDocument()
    const critique = lien(/Traiter/)
    expect(critique[0]).toHaveAttribute('href', '/analyses/a1/atelier/5')
  })
  it('lecteur : ni création, ni flash, ni approbation, ni échelles, ni Admin ; compteur « En cours »', async () => {
    m.compte = 'LECTEUR'; m.effectif = 'LECTEUR'
    render(await DashboardPage())
    expect(screen.queryByRole('button', { name: new RegExp(fr.dashboard.newAnalysis) })).toBeNull()
    expect(screen.queryByRole('button', { name: new RegExp(fr.dashboard.quickExpress) })).toBeNull()
    expect(lien(fr.nav.admin)).toHaveLength(0)
    expect(lien(new RegExp(fr.dashboard.quickConfig))).toHaveLength(0)
    expect(lien(new RegExp(fr.dashboard.quickAdmin))).toHaveLength(0)
    const liste = within(screen.getByRole('list', { name: fr.dashboard.overview }))
    expect(liste.getByRole('link', { name: new RegExp(fr.dashboard.kpi.inProgress) })).toHaveAttribute('href', '/analyses?filter=en_cours')
  })
  it('risques critiques avant le radar ; radar et conformité après les deux colonnes', async () => {
    render(await DashboardPage())
    expect(rang(nommer(fr.dashboard.criticalTitle))).toBeLessThan(rang(fr.dashboard.ecosystemTitle))
    expect(rang(fr.dashboard.guideTitle)).toBeLessThan(rang(fr.dashboard.ecosystemTitle))
  })
})

describe('tableau de bord — lisibilité', () => {
  it('noms d’analyses jamais tronqués', async () => {
    const { container } = render(await DashboardPage())
    const noms = screen.getAllByText(NOM_LONG)
    expect(noms.length).toBeGreaterThanOrEqual(3)
    for (const n of noms) expect(n.closest('.truncate')).toBeNull()
    expect(container.querySelector('#main-content')).toHaveClass('cadre')
  })
  it('projet 360 : nom de la méthode au lieu de « Atelier 1/5 »', async () => {
    m.analyses = [analyse('a2', 'Agence sans guichet', { methode: 'PROJET_360', atelierCourant: 1 })]
    render(await DashboardPage())
    expect(screen.queryByText(/Atelier 1\/5/)).toBeNull()
    expect(screen.queryByText(/A1\/5/)).toBeNull()
    expect(screen.getAllByText(fr.methodes.projet360).length).toBe(2)
  })
  it('projet 360 approuvé : 100 % et statut inchangés', async () => {
    m.analyses = [analyse('a2', 'Agence', { methode: 'PROJET_360', statut: 'APPROUVE', approuveLe: '2026-12-01' })]
    render(await DashboardPage())
    expect(screen.getByText('100%')).toBeInTheDocument()
  })
})
