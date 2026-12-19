// /conformite pour Lecteur et Métier quand l'ADMIN de l'organisation ouvre la SoA aux rôles en lecture seule
// (`soaLectureSeuleActive`) : écran RESTREINT aux liens de téléchargement de la SoA (CSV, PDF, PPTX), sans taux,
// cadrans, tendances ni lien d'édition ; seulement les organisations où la règle `motifRefusSoa` l'autorise.
// Option éteinte : redirection inchangée. Rôles qui lisent la conformité : écran complet inchangé.
import { render, screen } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { fr } from '@/lib/i18n/fr'

const ctx = vi.hoisted(() => ({
  instance: 'LECTEUR', effectif: 'LECTEUR' as string, actif: 'o1', visibles: ['o1', 'o2'] as string[],
  options: { o1: true, o2: false } as Record<string, boolean>,
  effectifs: {} as Record<string, string>,
  findMany: vi.fn(), heatmap: vi.fn(),
}))
vi.mock('next-auth', () => ({ getServerSession: vi.fn(async () => ({ user: { id: 'u1', role: ctx.instance } })) }))
vi.mock('@/lib/auth', () => ({ authOptions: {} }))
vi.mock('next/navigation', () => ({ redirect: vi.fn((to: string) => { throw new Error(`redirect:${to}`) }) }))
vi.mock('@/components/Navbar', () => ({ default: () => null }))
vi.mock('@/lib/org-context.server', () => ({
  getAnalyseScope: vi.fn(async () => ({ activeOrgId: ctx.actif, role: ctx.effectif, scope: { visibleOrgIds: ctx.visibles, isSuperAdmin: false } })),
  getEffectiveRoleForOrg: vi.fn(async (_u: string, _r: string, orgId: string) => ctx.effectifs[orgId] ?? ctx.effectif),
}))
vi.mock('@/lib/org-config.server', () => ({ getOrgConfig: vi.fn(async (id: string) => ({ soaLectureSeuleActive: ctx.options[id] === true })) }))
vi.mock('@/lib/prisma', () => ({ prisma: { conformite: { findMany: ctx.findMany } } }))
vi.mock('@/lib/referentiel.server', () => ({
  getExigencesFor: vi.fn(async () => []),
  listReferentiels: vi.fn(async () => [{ code: 'ISO27001', nom: 'ISO/IEC 27001' }]),
}))
vi.mock('@/lib/i18n', async () => {
  const { fr: frT } = await import('@/lib/i18n/fr')
  return { getServerT: vi.fn(async () => frT), getServerLocale: vi.fn(async () => 'fr') }
})
vi.mock('@/components/ConformiteHeatmap', () => ({ default: (p: unknown) => { ctx.heatmap(p); return null } }))
vi.mock('@/components/ConformiteGauges', () => ({ default: () => <div data-testid="gauges" /> }))
vi.mock('@/components/ConformiteTrendTabs', () => ({ default: () => <div data-testid="trend" /> }))

import ConformiteGlobalPage from '@/app/conformite/page'

const conf = (orgId: string, nom: string) => ({
  organizationId: orgId, referentiel: 'ISO27001', entries: [{ ref: 'A.5.1', statut: 'CONFORME' }], updatedAt: new Date('2026-12-01'),
  organization: { nom, path: `/${orgId}` }, snapshots: [],
})

beforeEach(() => {
  vi.clearAllMocks()
  Object.assign(ctx, { instance: 'LECTEUR', effectif: 'LECTEUR', actif: 'o1', visibles: ['o1', 'o2'], options: { o1: true, o2: false }, effectifs: {} })
  // La requête renvoie seulement les organisations demandées (comme la base).
  ctx.findMany.mockImplementation(async ({ where }: { where: { organizationId?: { in: string[] } } }) =>
    [conf('o1', 'Org Une'), conf('o2', 'Org Deux')].filter(c => !where.organizationId || where.organizationId.in.includes(c.organizationId)))
})

describe('/conformite — écran SoA en lecture seule (Lecteur, Métier)', () => {
  it('option éteinte dans l’organisation active : redirection inchangée', async () => {
    ctx.options = { o1: false, o2: false }
    for (const r of ['LECTEUR', 'METIER']) {
      ctx.instance = r; ctx.effectif = r
      await expect(ConformiteGlobalPage()).rejects.toThrow('redirect:/dashboard')
    }
    expect(ctx.findMany).not.toHaveBeenCalled()
  })

  it('option active : liens CSV/PDF/PPTX de la SoA, rien d’autre de la conformité', async () => {
    for (const r of ['LECTEUR', 'METIER']) {
      ctx.instance = r; ctx.effectif = r
      const { unmount } = render(await ConformiteGlobalPage())
      expect(screen.getByRole('heading', { level: 1 }).textContent).toContain(fr.conformiteGlobal.soaSeuleTitle)
      const hrefs = screen.getAllByRole('link').map(a => a.getAttribute('href'))
      expect(hrefs).toEqual([
        '/api/organizations/o1/conformite/soa?referentiel=ISO27001',
        '/api/organizations/o1/conformite/soa?referentiel=ISO27001&format=pdf',
        '/api/organizations/o1/conformite/soa?referentiel=ISO27001&format=pptx',
      ])
      expect(screen.queryByTestId('gauges')).toBeNull()
      expect(screen.queryByTestId('trend')).toBeNull()
      expect(ctx.heatmap).not.toHaveBeenCalled()
      expect(screen.queryByText(fr.conformiteGlobal.editSocle)).toBeNull()
      expect(document.body.textContent).not.toMatch(/%/)
      unmount()
    }
  })

  it('isolation : seules les organisations où la SoA lui est ouverte sont lues (autre organisation = rien)', async () => {
    render(await ConformiteGlobalPage())
    expect(ctx.findMany).toHaveBeenCalledTimes(1)
    expect(ctx.findMany.mock.calls[0][0].where).toEqual({ organizationId: { in: ['o1'] } })
    expect(document.body.textContent).toContain('Org Une')
    expect(document.body.textContent).not.toContain('Org Deux')
  })

  it('rôle effectif par organisation : Lecteur de o1, Métier de o2 avec option éteinte → o2 exclu', async () => {
    ctx.effectifs = { o2: 'METIER' }
    render(await ConformiteGlobalPage())
    expect(ctx.findMany.mock.calls[0][0].where).toEqual({ organizationId: { in: ['o1'] } })
  })

  it('périmètre vide : jamais toutes les organisations, seulement l’organisation active', async () => {
    ctx.visibles = []
    render(await ConformiteGlobalPage())
    expect(ctx.findMany.mock.calls[0][0].where).toEqual({ organizationId: { in: ['o1'] } })
  })

  it('aucune SoA à télécharger : message vide, aucun lien', async () => {
    ctx.findMany.mockResolvedValue([])
    render(await ConformiteGlobalPage())
    expect(screen.queryAllByRole('link')).toHaveLength(0)
    expect(document.body.textContent).toContain(fr.conformiteGlobal.soaSeuleEmpty)
  })

  it('rôles qui lisent la conformité : écran complet inchangé (heatmap), option ou non', async () => {
    ctx.instance = 'ANALYSTE'; ctx.effectif = 'ANALYSTE'
    render(await ConformiteGlobalPage())
    expect(ctx.heatmap).toHaveBeenCalled()
    expect(ctx.findMany.mock.calls[0][0].where).toEqual({ organizationId: { in: ['o1', 'o2'] } })
  })
})
