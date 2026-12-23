// @vitest-environment node
/** Toute route qui produit un fichier est limitée en débit (LIMIT_EXPORT) — audit 2026-12-23, constat 8. */
import { readFileSync, readdirSync, statSync } from 'node:fs'
import path from 'node:path'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { NextRequest } from 'next/server'

const m = vi.hoisted(() => ({ rl: vi.fn(), render: vi.fn(), vue: vi.fn(), risques: vi.fn(), incidents: vi.fn(), autres: vi.fn() }))
vi.mock('next-auth', () => ({ getServerSession: vi.fn(async () => ({ user: { id: 'u', role: 'SUPER_ADMIN' } })) }))
vi.mock('@/lib/auth', () => ({ authOptions: {} }))
vi.mock('@/lib/rate-limit', async io => ({ ...(await io<typeof import('@/lib/rate-limit')>()), rateLimit: m.rl }))
vi.mock('@/lib/org-context.server', () => ({
  getAnalyseScope: vi.fn(async () => ({ role: 'ADMIN', activeOrgId: 'o', scope: { isSuperAdmin: true, visibleOrgIds: ['o'] } })),
  getAdminScope: vi.fn(async () => ({ all: true, orgIds: [] })),
  getEffectiveRoleForOrg: vi.fn(async () => 'ADMIN'),
}))
vi.mock('@/lib/org-config.server', () => ({ getOrgConfig: vi.fn(async () => ({ registreRisquesActive: true, appetenceActive: true, incidentsActive: true, rapportsGrcActive: true, reglementaireActive: true })) }))
vi.mock('@/lib/rapport-model', async io => ({ ...(await io<object>()), accesModuleRapports: () => true, accesEditionRapport: () => true }))
vi.mock('@/lib/prisma', () => ({ prisma: { rapportEdition: { findFirst: async () => ({ id: 'x', code: 'C' }) }, riskItem: { findMany: m.risques }, incident: { findMany: m.incidents, findUnique: m.autres }, auditLog: { findMany: m.autres },
  organization: { findUnique: m.autres }, auditConstat: { findMany: m.autres }, traitement: { findMany: m.autres }, analysisImport: { findFirst: m.autres } } }))
vi.mock('@/lib/controle-reseau.server', () => ({ chargerReseau: m.autres }))
vi.mock('@/lib/registre-tic.server', () => ({ chargerArrangementsTic: m.autres }))
vi.mock('@/lib/tier-registry.server', () => ({ tierContext: async () => ({ ctx: { userId: 'u', orgId: 'o', role: 'ADMIN', scope: {} } }), resolveTierIdInput: vi.fn() }))
vi.mock('@/lib/incident-access.server', () => ({ peutQualifier: () => true, loadIncidentInScope: async () => ({ userRole: 'ADMIN', secondeLigneActive: true }) }))
vi.mock('@/lib/api-auth.server', () => ({ authenticateApiRequest: async () => ({ ok: true, organizationId: 'o', keyId: 'u' }) }))
vi.mock('@/lib/projet-vue.server', () => ({ chargerVueProjet: m.vue }))
vi.mock('@/lib/pdf-runtime', () => ({ loadPdfRuntime: m.render }))

const api = path.resolve('src/app/api')
const CORRIGEES = [
  'organizations/[orgId]/conformite/soa', 'risk-items/export', 'rapports/[id]/export', 'projets/[id]/export',
  'reglementaire/rapport-controle-interne', 'appetence/export', 'appetit/ras', 'comites/pack', 'incidents/export',
  'admin/audit-log/export', 'admin/organizations/[id]/export', 'controles/reseau/export', 'reglementaire/dora', 'reglementaire/dora-its',
  'reglementaire/registre-tic', 'reglementaire/suivi-regulateur', 'ropa/export', 'tier-registry/export',
  'incidents/[id]/declaration', 'v2/analysis-imports/[id]',
]
/** Restitution d'un fichier déjà stocké : aucune génération. */
const TELECHARGEMENTS = ['documents/[id]/download', 'analyses/[id]/fichiers/[docId]', 'audit/missions/[id]/rapports/[rapportId]', 'controles/campagnes/[id]/rapports/[rapportId]']

const routes = (dir: string): string[] => readdirSync(dir).flatMap(n => {
  const p = path.join(dir, n)
  return statSync(p).isDirectory() ? routes(p) : n === 'route.ts' ? [p] : []
})

beforeEach(() => { vi.clearAllMocks(); m.rl.mockResolvedValue({ allowed: false, remaining: 0, resetAt: Date.now() + 1000 }) })

describe('limite de débit des exports', () => {
  it('balayage : toute route produisant un fichier applique la limite des exports', () => {
    const sans = routes(api).filter(p => {
      const src = readFileSync(p, 'utf8')
      if (!/Content-Disposition/i.test(src) && !/\/export\/route\.ts$/.test(p)) return false
      return !/refusDebitExport\(|LIMIT_EXPORT\.limit|rateLimit\(`export:/.test(src)
    }).map(p => path.relative(api, path.dirname(p))).sort()
    expect(sans).toEqual([...TELECHARGEMENTS].sort())
  })

  it.each(CORRIGEES)('%s : 429 au-delà de la limite, sans rien charger ni générer', async route => {
    const { GET } = await import(path.join(api, route, 'route.ts')) as { GET: (r: NextRequest, c: unknown) => Promise<Response> }
    const res = await GET(new NextRequest('http://localhost/x?referentiel=ISO27001&format=csv&regime=DORA&stage=INITIAL'), { params: Promise.resolve({ id: 'x', orgId: 'o' }) })
    expect(res.status).toBe(429)
    expect(await res.json()).toEqual({ error: 'rate_limited' })
    expect(res.headers.get('Retry-After')).toBeTruthy()
    expect(m.rl).toHaveBeenCalledWith(expect.stringMatching(/^export-[a-z0-9-]+:(apikey:)?u$/), 20, 3_600_000)
    for (const f of [m.render, m.vue, m.risques, m.incidents, m.autres]) expect(f).not.toHaveBeenCalled()
  })

  it('la consultation à l’écran (JSON) des registres n’est pas décomptée', async () => {
    m.incidents.mockResolvedValue([])
    const { GET } = await import('@/app/api/reglementaire/dora/route')
    expect((await GET(new NextRequest('http://localhost/x'))).status).toBe(200)
    expect(m.rl).not.toHaveBeenCalled()
  })
})
