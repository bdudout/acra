// Recette 2026-12-16 : GET /api/admin/users renvoie le rôle d'ORGANISATION (orgRole, OrgMembership.role) de chaque
// compte dans le périmètre géré, base des statistiques de l'écran ; les appartenances brutes ne sont pas exposées.
import { describe, it, expect, vi } from 'vitest'

vi.mock('next-auth', () => ({ getServerSession: vi.fn(async () => ({ user: { id: 'adm', role: 'ADMIN' } })) }))
vi.mock('@/lib/auth', () => ({ authOptions: {} }))
vi.mock('@/lib/prisma', () => ({
  prisma: {
    user: {
      findMany: vi.fn(async () => [
        { id: 'u1', email: 'a@ex.fr', name: null, role: 'ANALYSTE', isActive: true, createdAt: new Date(0), _count: { analyses: 0 }, memberships: [{ organizationId: 'orgZ', role: 'LECTEUR' }, { organizationId: 'orgA', role: 'ADMIN' }] },
        { id: 'u2', email: 'b@ex.fr', name: null, role: 'RSSI', isActive: true, createdAt: new Date(0), _count: { analyses: 0 }, memberships: [{ organizationId: 'orgA', role: 'ANALYSTE' }] },
      ]),
    },
  },
}))
vi.mock('@/lib/org-context.server', () => ({
  getAnalyseScope: vi.fn(async () => ({ scope: { isSuperAdmin: false, visibleOrgIds: ['orgA'] }, activeOrgId: 'orgA' })),
  getAdminScope: vi.fn(async () => ({ all: false, orgIds: ['orgA'], activeOrgId: 'orgA' })),
  getAccessibleOrgIds: vi.fn(async () => ({ all: false, ids: ['orgA'] })),
  getEffectiveRoleForOrg: vi.fn(async () => 'ADMIN'),
}))
vi.mock('@/lib/logger', () => ({ auditLog: vi.fn(), getClientIp: vi.fn(() => '') }))
vi.mock('@/lib/email', () => ({ sendEmail: vi.fn(async () => ({ ok: true })) }))
vi.mock('@/lib/email-html', () => ({ emailLayout: vi.fn(() => '') }))
vi.mock('@/lib/account-lifecycle', () => ({ deactivateInactiveAccounts: vi.fn() }))
vi.mock('@/lib/rate-limit', () => ({ rateLimit: vi.fn(async () => ({ allowed: true })), rateLimitHeaders: vi.fn(() => ({})), LIMIT_API_WRITE: { limit: 100, windowMs: 60_000 }, LIMIT_SEARCH: { limit: 100, windowMs: 60_000 } }))

import { GET } from '@/app/api/admin/users/route'

describe('GET /api/admin/users — rôle d’organisation', () => {
  it('orgRole = rôle d’appartenance dans l’organisation gérée, pas User.role ; memberships non exposées', async () => {
    const res = await GET(new Request('http://localhost/api/admin/users') as never, { params: Promise.resolve({}) })
    expect(res.status).toBe(200)
    const { users } = await res.json() as { users: Record<string, unknown>[] }
    expect(users.map(u => [u.id, u.role, u.orgRole])).toEqual([['u1', 'ANALYSTE', 'ADMIN'], ['u2', 'RSSI', 'ANALYSTE']])
    expect(users[0]).not.toHaveProperty('memberships')
  })
})
