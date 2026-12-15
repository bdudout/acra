// Suppression de son propre compte : les clés d'API créées par le compte sont révoquées DANS la transaction, avant la
// suppression de l'utilisateur (`createdBy` n'est pas une clé étrangère : sans cela, elles survivraient au compte).
import { beforeEach, describe, expect, it, vi } from 'vitest'

const ordre: string[] = []
const tx = vi.hoisted(() => ({
  analyse: { deleteMany: vi.fn(async () => ({ count: 0 })) },
  organization: { delete: vi.fn(async () => ({})) },
  apiKey: { updateMany: vi.fn(async (_a: unknown) => ({ count: 1 })) },
  user: { delete: vi.fn(async () => ({})) },
}))
vi.mock('next-auth', () => ({ getServerSession: vi.fn(async () => ({ user: { id: 'u1', role: 'ANALYSTE' } })) }))
vi.mock('@/lib/auth', () => ({ authOptions: {} }))
vi.mock('@/lib/demo-server', () => ({ isDemoInstance: vi.fn(async () => true) }))
vi.mock('@/lib/logger', () => ({ auditLog: vi.fn(), getClientIp: () => '' }))
vi.mock('@/lib/rate-limit', async (orig) => ({ ...(await orig<typeof import('@/lib/rate-limit')>()), rateLimit: vi.fn(async () => ({ allowed: true, remaining: 1, resetAt: 0 })) }))
vi.mock('@/lib/prisma', () => ({
  prisma: {
    passwordPolicy: { findUnique: vi.fn(async () => ({ selfServiceAccountDeletion: true })) },
    user: { findUnique: vi.fn(async () => ({ passwordHash: null })) },
    orgMembership: { findMany: vi.fn(async () => []) },
    analyse: { count: vi.fn(async () => 0) },
    apiKey: { updateMany: vi.fn(async () => ({ count: 0 })) },
    $transaction: vi.fn(async (cb: (t: typeof tx) => unknown) => cb(tx)),
  },
}))

import { DELETE } from '@/app/api/account/delete/route'

beforeEach(() => {
  vi.clearAllMocks(); ordre.length = 0
  tx.apiKey.updateMany.mockImplementation(async () => { ordre.push('revoke'); return { count: 1 } })
  tx.user.delete.mockImplementation(async () => { ordre.push('delete'); return {} })
})

describe('DELETE /api/account/delete — clés d’API', () => {
  it('révoque les clés du compte dans la transaction, avant la suppression du compte', async () => {
    const res = await DELETE(new Request('http://x/api/account/delete', { method: 'DELETE', body: '{}' }) as never, { params: Promise.resolve({}) })
    expect(res.status).toBe(200)
    expect(tx.apiKey.updateMany).toHaveBeenCalledWith({ where: { createdBy: 'u1', revokedAt: null }, data: { revokedAt: expect.any(Date) } })
    expect(ordre).toEqual(['revoke', 'delete'])
  })
})
