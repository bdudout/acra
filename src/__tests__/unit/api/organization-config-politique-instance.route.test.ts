// Recette 2026-12-16 : sous une politique d'instance qui force un module (FORCE_OFF / FORCE_ON), l'API de configuration
// d'organisation refuse l'écriture contradictoire de son toggle (409 module_impose_instance), comme l'écran qui le
// verrouille. Écriture conforme ou module délégué (PER_ORG) : acceptée. Option adminValideurRisquesActive écrite.
import { beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('next-auth', () => ({ getServerSession: vi.fn(async () => ({ user: { id: 'adm', role: 'ADMIN' } })) }))
vi.mock('@/lib/auth', () => ({ authOptions: {} }))
vi.mock('@/lib/prisma', () => ({
  prisma: {
    organizationConfig: { upsert: vi.fn(async ({ create }) => create), findUnique: vi.fn() },
    configuration: { findUnique: vi.fn() },
  },
}))
vi.mock('@/lib/org-context.server', () => ({ getAnalyseScope: vi.fn(async () => ({ activeOrgId: 'orgA', role: 'ADMIN' })) }))
vi.mock('@/lib/org-config.server', async () => {
  const { prisma } = await import('@/lib/prisma')
  return { getOrgConfig: vi.fn(), upsertOrgConfig: (id: string, data: object) => prisma.organizationConfig.upsert({ where: { id }, create: { id, ...data }, update: data } as never) }
})
vi.mock('@/lib/logger', () => ({ auditLog: vi.fn() }))
vi.mock('@/lib/rate-limit', () => ({ LIMIT_SEARCH: { limit: 60, windowMs: 60_000 }, LIMIT_API_WRITE: { limit: 30, windowMs: 60_000 }, rateLimit: vi.fn(() => ({ allowed: true })), rateLimitHeaders: vi.fn() }))

import { PUT } from '@/app/api/admin/organization-config/route'
import { prisma } from '@/lib/prisma'

const put = (body: unknown) => PUT(new Request('http://localhost/api/admin/organization-config', {
  method: 'PUT', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body),
}) as never, { params: Promise.resolve({}) })

beforeEach(() => vi.clearAllMocks())

describe('PUT /api/admin/organization-config — politique d’instance', () => {
  it('FORCE_OFF : activer le module → 409 module_impose_instance, rien n’est écrit', async () => {
    vi.mocked(prisma.configuration.findUnique).mockResolvedValue({ modulesPolicy: { incidents: 'FORCE_OFF' } } as never)
    const res = await put({ incidentsActive: true })
    expect(res.status).toBe(409)
    expect(await res.json()).toEqual({ error: 'module_impose_instance', module: 'incidents' })
    expect(prisma.organizationConfig.upsert).not.toHaveBeenCalled()
  })
  it('FORCE_OFF sur la nouvelle option adminValideurRisques : 409', async () => {
    vi.mocked(prisma.configuration.findUnique).mockResolvedValue({ modulesPolicy: { adminValideurRisques: 'FORCE_OFF' } } as never)
    expect((await put({ adminValideurRisquesActive: true })).status).toBe(409)
    expect(prisma.organizationConfig.upsert).not.toHaveBeenCalled()
  })
  it('PER_ORG : l’ADMIN active l’option adminValideurRisquesActive (200, écrite)', async () => {
    vi.mocked(prisma.configuration.findUnique).mockResolvedValue({ modulesPolicy: {} } as never)
    const res = await put({ adminValideurRisquesActive: true })
    expect(res.status).toBe(200)
    expect(prisma.organizationConfig.upsert).toHaveBeenCalledWith(expect.objectContaining({ create: expect.objectContaining({ adminValideurRisquesActive: true }) }))
  })
})
