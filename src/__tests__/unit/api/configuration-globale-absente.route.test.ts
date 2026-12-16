/**
 * E-K3 (recette 2026-12-16) — installation neuve : la ligne `Configuration` « global »
 * n'existe pas. Chaque route d'instance qui écrit un réglage doit la créer (upsert
 * avec les échelles par défaut) au lieu d'échouer en 500 sur un `update`.
 * La lecture reste fonctionnelle sans ligne. Les droits (SUPER_ADMIN) sont inchangés.
 */
import { beforeEach, describe, it, expect, vi } from 'vitest'

const m = vi.hoisted(() => ({
  role: 'SUPER_ADMIN' as string,
  // Ligne absente : `update` échoue comme Prisma (P2025), `findUnique` renvoie null.
  update: vi.fn(async () => { throw Object.assign(new Error('Record to update not found.'), { code: 'P2025' }) }),
  findUnique: vi.fn(async () => null),
  upsert: vi.fn(async (a: { create: Record<string, unknown>; select?: Record<string, boolean> }) => a.create),
}))

vi.mock('next-auth', () => ({ getServerSession: vi.fn(async () => ({ user: { id: 'sa', role: m.role } })) }))
vi.mock('@/lib/auth', () => ({ authOptions: {} }))
vi.mock('@/lib/prisma', () => ({
  prisma: {
    configuration: { update: m.update, findUnique: m.findUnique, upsert: m.upsert },
    organization: { findMany: vi.fn(async () => []) },
  },
}))
vi.mock('@/lib/logger', () => ({ auditLog: vi.fn(), getClientIp: vi.fn(() => '') }))
vi.mock('@/lib/rate-limit', () => ({ rateLimit: vi.fn(async () => ({ allowed: true, remaining: 9, resetAt: 0 })), rateLimitHeaders: () => ({}), LIMIT_API_WRITE: { limit: 100, windowMs: 1 } }))
vi.mock('@/lib/org-context.server', () => ({ analyseAccessWhere: vi.fn(), getAnalyseScope: vi.fn(), getEffectiveRoleForOrg: vi.fn() }))
vi.mock('@/lib/org-config.server', () => ({ getOrgConfig: vi.fn() }))
vi.mock('@/lib/demo-server', () => ({
  isSignupOpen: vi.fn(async () => false),
  isDemoInstance: vi.fn(async () => true),
  getDemoConfig: vi.fn(async () => ({})),
  purgeExpiredDemoOrgs: vi.fn(),
}))

import * as apiMcp from '@/app/api/admin/api-mcp-config/route'
import * as branding from '@/app/api/admin/branding/route'
import * as modulesPolicy from '@/app/api/admin/modules-policy/route'
import * as publicSignup from '@/app/api/admin/public-signup/route'
import * as methodes from '@/app/api/admin/methodes-config/route'
import * as membership from '@/app/api/admin/membership-config/route'
import * as publicContent from '@/app/api/admin/public-content/route'
import * as demoConfig from '@/app/api/admin/demo-config/route'
import { buildDefaultConfig } from '@/lib/configuration-defaults'

const req = (body: unknown) => ({ json: async () => body, headers: new Headers() }) as never
type UpsertArg = { where: { id: string }; create: Record<string, unknown>; update: Record<string, unknown> }
const upsertArg = () => m.upsert.mock.calls[0][0] as unknown as UpsertArg

/** Vérifie qu'une écriture a créé la ligne avec les échelles par défaut et le réglage. */
function expectCreated(reglage: Record<string, unknown>) {
  expect(m.update).not.toHaveBeenCalled()
  expect(m.upsert).toHaveBeenCalledTimes(1)
  const a = upsertArg()
  expect(a.where).toEqual({ id: 'global' })
  expect(a.create.id).toBe('global')
  expect(a.create.echelleGravite).toEqual(buildDefaultConfig(4).echelleGravite)
  expect(a.create.echelleVraisemblance).toEqual(buildDefaultConfig(4).echelleVraisemblance)
  expect(a.create).toMatchObject(reglage)
  expect(a.update).toMatchObject(reglage)
}

beforeEach(() => { vi.clearAllMocks(); m.role = 'SUPER_ADMIN' })

describe('E-K3 — écriture d’un réglage d’instance sans ligne Configuration', () => {
  it('PUT /api/admin/api-mcp-config : active l’API et le MCP (200)', async () => {
    const res = await apiMcp.PUT(req({ apiEnabled: true, mcpEnabled: true }))
    expect(res.status).toBe(200)
    expect(await res.json()).toEqual({ apiEnabled: true, mcpEnabled: true })
    expectCreated({ apiEnabled: true, mcpEnabled: true })
  })

  it('PUT /api/admin/modules-policy : enregistre la politique des modules (200)', async () => {
    const res = await modulesPolicy.PUT(req({ modulesPolicy: {} }))
    expect(res.status).toBe(200)
    expectCreated({ modulesPolicy: {} })
  })

  it('PUT /api/admin/branding (200)', async () => {
    const res = await branding.PUT(req({ appName: 'ACME', appBaseline: '' }))
    expect(res.status).toBe(200)
    expectCreated({ appName: 'ACME', appBaseline: null })
  })

  it('PUT /api/admin/public-signup (200)', async () => {
    const res = await publicSignup.PUT(req({ publicSignupActive: true }))
    expect(res.status).toBe(200)
    expectCreated({ publicSignupActive: true })
  })

  it('PUT /api/admin/methodes-config (200)', async () => {
    const res = await methodes.PUT(req({ methodes: ['EBIOS_RM'] }))
    expect(res.status).toBe(200)
    expectCreated({ methodesActives: ['EBIOS_RM'] })
  })

  it('PUT /api/admin/membership-config (200)', async () => {
    const res = await membership.PUT(req({ mode: 'DIRECT' }))
    expect(res.status).toBe(200)
    expectCreated({ membershipMode: 'DIRECT' })
  })

  it('PUT /api/admin/public-content (200)', async () => {
    const res = await publicContent.PUT(req({ publicNotice: 'Bienvenue' }))
    expect(res.status).toBe(200)
    expectCreated({ publicNotice: 'Bienvenue' })
  })

  it('PUT /api/admin/demo-config (200)', async () => {
    const res = await demoConfig.PUT(req({ inactivityDays: 30, hardCapDays: 90, warningDays: 7, maxAnalysesPerOrg: 5, maxActiveOrgs: 50 }))
    expect(res.status).toBe(200)
    expect(m.update).not.toHaveBeenCalled()
    expect(upsertArg().where).toEqual({ id: 'global' })
    expect(upsertArg().create.echelleGravite).toEqual(buildDefaultConfig(4).echelleGravite)
    expect(upsertArg().update.demoConfig).toBeTruthy()
  })
})

describe('E-K3 — lecture sans ligne Configuration (défauts, pas de 500)', () => {
  it('GET des réglages d’instance renvoie 200 avec les défauts', async () => {
    const api = await apiMcp.GET()
    expect(api.status).toBe(200)
    expect(await api.json()).toEqual({ apiEnabled: false, mcpEnabled: false })
    expect((await modulesPolicy.GET()).status).toBe(200)
    expect((await branding.GET()).status).toBe(200)
    expect((await publicSignup.GET()).status).toBe(200)
    expect((await methodes.GET()).status).toBe(200)
    expect((await membership.GET()).status).toBe(200)
    expect((await publicContent.GET()).status).toBe(200)
    expect((await demoConfig.GET()).status).toBe(200)
  })
})

describe('E-K3 — droits inchangés : réservé au SUPER_ADMIN', () => {
  it('un ADMIN reçoit 403 et rien n’est écrit', async () => {
    m.role = 'ADMIN'
    expect((await apiMcp.PUT(req({ apiEnabled: true }))).status).toBe(403)
    expect((await modulesPolicy.PUT(req({ modulesPolicy: {} }))).status).toBe(403)
    expect((await branding.PUT(req({ appName: 'x' }))).status).toBe(403)
    expect((await publicSignup.PUT(req({ publicSignupActive: true }))).status).toBe(403)
    expect((await methodes.PUT(req({ methodes: ['EBIOS_RM'] }))).status).toBe(403)
    expect((await membership.PUT(req({ mode: 'DIRECT' }))).status).toBe(403)
    expect((await publicContent.PUT(req({ publicNotice: 'x' }))).status).toBe(403)
    expect((await demoConfig.PUT(req({}))).status).toBe(403)
    expect(m.upsert).not.toHaveBeenCalled()
    expect(m.update).not.toHaveBeenCalled()
  })
})
