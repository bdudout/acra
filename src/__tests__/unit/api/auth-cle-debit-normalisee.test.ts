// Limite de débit par e-mail : les variantes d'écriture d'une même adresse partagent UN compteur (CWE-307).
import { beforeEach, describe, expect, it, vi } from 'vitest'

const h = vi.hoisted(() => ({ compare: vi.fn(async (p: string) => p === 'bon'), envoi: vi.fn(), politique: {} as Record<string, unknown> }))
vi.mock('@auth/prisma-adapter', () => ({ PrismaAdapter: () => ({}) }))
vi.mock('bcryptjs', () => ({ default: { compare: h.compare } }))
vi.mock('@/lib/prisma', () => ({
  prisma: {
    passwordPolicy: { findUnique: vi.fn(async () => ({ id: 'global', maxFailedAttempts: 0, lockoutDurationMinutes: 15, ...h.politique })) },
    user: { findUnique: vi.fn(async () => ({ id: 'u1', email: 'a@ex.fr', role: 'ADMIN', passwordHash: 'H', isActive: true })), update: vi.fn(async () => ({})) },
  },
}))
vi.mock('@/lib/login-ip-guard', () => ({ loginIpBloquee: vi.fn(async () => false), enregistrerEchecConnexionIp: vi.fn(async () => {}) }))
vi.mock('@/lib/logger', () => ({ auditLog: vi.fn(async () => {}) }))
vi.mock('@/lib/demo-server', () => ({ touchOrgActivityForUser: vi.fn(async () => {}), isDemoInstance: vi.fn(async () => false) }))
vi.mock('@/lib/mfa-service', () => ({ createAndSendChallenge: h.envoi, verifyChallenge: vi.fn() }))
vi.mock('@/lib/trusted-device.server', () => ({ hasValidTrustedDevice: vi.fn(async () => false) }))
vi.mock('@/lib/sso.server', () => ({ ssoSignInDecision: vi.fn(), donneesCompteSso: vi.fn(), syncSsoRoleFromClaims: vi.fn() }))

import { authOptions } from '@/lib/auth'
import { configureRateLimitStore, InMemoryRateLimitStore } from '@/lib/rate-limit'

type Authorize = (c: Record<string, unknown>, req?: unknown) => Promise<unknown>
const authorize = (authOptions.providers[0] as unknown as { options: { authorize: Authorize } }).options.authorize

beforeEach(() => { h.compare.mockClear(); h.envoi.mockReset(); h.politique = {}; configureRateLimitStore(new InMemoryRateLimitStore()) })

describe('authorize : adresse normalisée une fois', () => {
  it('espaces et casse ne donnent pas d’essais supplémentaires', async () => {
    const variantes = ['a@ex.fr', ' a@ex.fr', 'a@ex.fr ', ' A@ex.fr ', '\ta@EX.fr', '  a@ex.fr']
    let bloques = 0
    for (let i = 0; i < 60; i++) {
      await authorize({ email: variantes[i % 6], password: 'faux' }, { headers: {} }).catch(e => { if (e.message === 'TOO_MANY_ATTEMPTS') bloques++ })
    }
    expect(h.compare).toHaveBeenCalledTimes(10)
    expect(bloques).toBe(50)
  })
  it('adresse vide après normalisation ou d’un autre type : refus simple', async () => {
    expect(await authorize({ email: '   ', password: 'x' }, { headers: {} })).toBeNull()
    expect(await authorize({ email: ['a@ex.fr'], password: 'x' }, { headers: {} })).toBeNull()
    expect(h.compare).not.toHaveBeenCalled()
  })
  it('plafond d’envois MFA atteint : TOO_MANY_ATTEMPTS', async () => {
    h.politique = { mfaEnabled: true, mfaPendingConfirmation: false, mfaScope: 'ALL', mfaMethodEmail: true }
    h.envoi.mockResolvedValue({ ok: false, limited: true, error: 'too_many_sends' })
    await expect(authorize({ email: 'a@ex.fr', password: 'bon' }, { headers: {} })).rejects.toThrow('TOO_MANY_ATTEMPTS')
  })
})
