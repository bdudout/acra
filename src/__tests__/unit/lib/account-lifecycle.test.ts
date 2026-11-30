import { describe, it, expect } from 'vitest'
import { shouldDeactivateForInactivity, type InactivityCandidate } from '@/lib/account-lifecycle'

const NOW = new Date('2026-06-10T00:00:00Z')
const daysAgo = (d: number) => new Date(NOW.getTime() - d * 24 * 60 * 60 * 1000)

function user(over: Partial<InactivityCandidate> = {}): InactivityCandidate {
  return { id: 'u1', role: 'ANALYSTE', isActive: true, lastLoginAt: daysAgo(10), createdAt: daysAgo(400), ...over }
}

describe('shouldDeactivateForInactivity (#12)', () => {
  it('désactive un compte inactif au-delà du seuil', () => {
    expect(shouldDeactivateForInactivity(user({ lastLoginAt: daysAgo(200) }), 180, NOW)).toBe(true)
  })

  it('ne désactive pas un compte récemment connecté', () => {
    expect(shouldDeactivateForInactivity(user({ lastLoginAt: daysAgo(30) }), 180, NOW)).toBe(false)
  })

  it('exempte les ADMIN', () => {
    expect(shouldDeactivateForInactivity(user({ role: 'ADMIN', lastLoginAt: daysAgo(500) }), 180, NOW)).toBe(false)
  })

  it('désactivé si la fonctionnalité est off (0)', () => {
    expect(shouldDeactivateForInactivity(user({ lastLoginAt: daysAgo(500) }), 0, NOW)).toBe(false)
  })

  it('ignore les comptes déjà inactifs', () => {
    expect(shouldDeactivateForInactivity(user({ isActive: false, lastLoginAt: daysAgo(500) }), 180, NOW)).toBe(false)
  })

  it('utilise createdAt si jamais connecté (lastLoginAt null)', () => {
    expect(shouldDeactivateForInactivity(user({ lastLoginAt: null, createdAt: daysAgo(200) }), 180, NOW)).toBe(true)
    expect(shouldDeactivateForInactivity(user({ lastLoginAt: null, createdAt: daysAgo(30) }), 180, NOW)).toBe(false)
  })
})

describe('deactivateInactiveAccounts — révocation des clés d’API (MCP-11)', () => {
  it('révoque les clés d’API des comptes désactivés', async () => {
    const { vi } = await import('vitest')
    const db = {
      passwordPolicy: { findUnique: vi.fn(async () => ({ inactivityDaysLimit: 30 })) },
      user: { findMany: vi.fn(async () => [{ id: 'u1' }, { id: 'u2' }]), updateMany: vi.fn(async () => ({ count: 2 })) },
      apiKey: { updateMany: vi.fn(async () => ({ count: 3 })) },
    }
    vi.resetModules()
    vi.doMock('@/lib/prisma', () => ({ prisma: db }))
    const { deactivateInactiveAccounts } = await import('@/lib/account-lifecycle')
    expect(await deactivateInactiveAccounts()).toBe(2)
    expect(db.user.updateMany).toHaveBeenCalledWith({ where: { id: { in: ['u1', 'u2'] }, isActive: true }, data: { isActive: false } })
    const rev = (db.apiKey.updateMany.mock.calls[0] as unknown as [{ where: unknown; data: { revokedAt: Date } }])[0]
    expect(rev.where).toEqual({ createdBy: { in: ['u1', 'u2'] }, revokedAt: null })
    expect(rev.data.revokedAt).toBeInstanceOf(Date)
    vi.doUnmock('@/lib/prisma')
  })
})
