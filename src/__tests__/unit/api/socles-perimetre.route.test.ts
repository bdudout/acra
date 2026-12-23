// @vitest-environment node
// Audit 2026-12-23, constat 12 : un socle n'est proposé (et hérité) que s'il est hors corbeille et dans le périmètre de
// l'organisation active : elle-même, ses filiales visibles ou ses organisations mères — jamais un autre client.
import { beforeEach, expect, it, vi } from 'vitest'

const m = vi.hoisted(() => ({ find: vi.fn(async (..._a: unknown[]) => []), first: vi.fn(async (..._a: unknown[]) => null), scope: vi.fn(), org: vi.fn() }))
const SCOPE = { visibleOrgIds: ['fille', 'petite-fille'], isSuperAdmin: false }
vi.mock('next-auth', () => ({ getServerSession: vi.fn(async () => ({ user: { id: 'u1', role: 'ANALYSTE' } })) }))
vi.mock('@/lib/auth', () => ({ authOptions: {} }))
vi.mock('@/lib/prisma', () => ({ prisma: { analyse: { findMany: m.find, findFirst: m.first, create: vi.fn() }, organization: { findUnique: m.org } } }))
vi.mock('@/lib/org-context.server', () => ({ getAnalyseScope: m.scope, analyseAccessWhere: vi.fn(), getEffectiveRoleForOrg: vi.fn() }))
vi.mock('@/lib/analyse-create-guard.server', () => ({ checkAnalyseCreation: vi.fn(async () => ({ ok: true, organizationId: 'fille', scope: { role: 'ANALYSTE', activeOrgId: 'fille', scope: SCOPE } })) }))
vi.mock('@/lib/org-config.server', () => ({ getOrgConfig: vi.fn(async () => ({ patternsArchiMax: 3 })) }))
vi.mock('@/lib/interfaces-config.server', () => ({ getActiveMethodes: vi.fn(async () => ['EBIOS_RM']) }))
vi.mock('@/lib/projet360.server', () => ({ populateProjet360: vi.fn() }))
vi.mock('@/lib/analyses-summary.server', () => ({ withRiskSummary: vi.fn() }))
vi.mock('@/lib/logger', () => ({ auditLog: vi.fn(), getClientIp: vi.fn() }))
vi.mock('@/lib/i18n', () => ({ getServerLocale: vi.fn(), getServerT: vi.fn() }))

import { GET } from '@/app/api/analyses/socles/route'
import { POST } from '@/app/api/analyses/route'
import { NextRequest } from 'next/server'

const attendu = {
  isSocle: true, deletedAt: null, organizationId: { in: ['fille', 'petite-fille', 'mere'] },
  OR: [{ userId: 'u1' }, { accesUtilisateurs: { some: { userId: 'u1' } } }],
}
beforeEach(() => {
  vi.clearAllMocks()
  m.scope.mockResolvedValue({ role: 'ANALYSTE', activeOrgId: 'fille', scope: SCOPE })
  m.org.mockResolvedValue({ path: '/mere/fille/' })
})

it('GET /api/analyses/socles : corbeille et autres organisations exclues, organisation mère admise', async () => {
  expect((await GET(new NextRequest('http://x'))).status).toBe(200)
  expect((m.find.mock.calls[0][0] as { where: object }).where).toEqual(attendu)
})
it('POST /api/analyses : même règle pour le socle hérité, 404 sinon', async () => {
  const id = 'cjld2cjxh0000qzrmn831i7rn'
  const res = await POST(new NextRequest('http://x', { method: 'POST', body: JSON.stringify({ nom: 'X', socleId: id }) }))
  expect(res.status).toBe(404)
  expect((m.first.mock.calls[0][0] as { where: object }).where).toEqual({ ...attendu, id })
})
it('aucune organisation active : aucun socle', async () => {
  m.scope.mockResolvedValue({ role: 'ANALYSTE', activeOrgId: null, scope: { visibleOrgIds: [], isSuperAdmin: false } })
  await GET(new NextRequest('http://x'))
  expect((m.find.mock.calls[0][0] as { where: object }).where).toMatchObject({ organizationId: { in: [] } })
})
