// Recette 2026-12-16 (K9) : le verrouillage de compte ne doit pas révéler si une adresse existe. Adresse inconnue,
// mauvais mot de passe d'un compte existant ou compte suspendu (mot de passe faux) : même réponse, même nombre d'échecs
// avant verrouillage, et une comparaison bcrypt toujours faite (délai uniforme).
import { beforeEach, describe, expect, it, vi } from 'vitest'

const h = vi.hoisted(() => ({
  users: new Map<string, Record<string, unknown>>(),
  compare: vi.fn(async (pwd: string, hash: string) => hash === 'HASH_OK' && pwd === 'bon'),
}))

vi.mock('@auth/prisma-adapter', () => ({ PrismaAdapter: () => ({}) }))
vi.mock('bcryptjs', () => ({ default: { compare: h.compare } }))
vi.mock('@/lib/prisma', () => ({
  prisma: {
    passwordPolicy: { findUnique: vi.fn(async () => ({ id: 'global', maxFailedAttempts: 3, lockoutDurationMinutes: 15 })) },
    user: { findUnique: vi.fn(async ({ where }: { where: { email: string } }) => h.users.get(where.email) ?? null) },
  },
}))
vi.mock('@/lib/login-ip-guard', () => ({ loginIpBloquee: vi.fn(async () => false), enregistrerEchecConnexionIp: vi.fn(async () => {}) }))
vi.mock('@/lib/rate-limit', () => ({ rateLimit: vi.fn(async () => ({ allowed: true })) }))
vi.mock('@/lib/logger', () => ({ auditLog: vi.fn(async () => {}) }))
vi.mock('@/lib/demo-server', () => ({ touchOrgActivityForUser: vi.fn(), isDemoInstance: vi.fn(async () => false) }))
vi.mock('@/lib/mfa-service', () => ({ createAndSendChallenge: vi.fn(), verifyChallenge: vi.fn() }))
vi.mock('@/lib/trusted-device.server', () => ({ hasValidTrustedDevice: vi.fn(async () => false) }))
vi.mock('@/lib/sso.server', () => ({ ssoSignInDecision: vi.fn(), finalizeSsoProvisionedUser: vi.fn(), syncSsoRoleFromClaims: vi.fn() }))

import { authOptions } from '@/lib/auth'
import { __resetLockoutStore } from '@/lib/login-lockout'

type Authorize = (c: Record<string, string>, req?: unknown) => Promise<unknown>
const authorize = (authOptions.providers[0] as unknown as { options: { authorize: Authorize } }).options.authorize

/** Résultat observable d'une tentative : null (échec) ou code d'erreur levé. */
async function tenter(email: string, password = 'faux'): Promise<string> {
  try {
    const r = await authorize({ email, password }, { headers: {} })
    return r === null ? 'null' : 'ok'
  } catch (e) {
    return String((e as Error).message).split('::')[0]
  }
}

beforeEach(() => {
  __resetLockoutStore()
  h.compare.mockClear()
  h.users.clear()
  h.users.set('connu@ex.fr', { id: 'u1', email: 'connu@ex.fr', role: 'ANALYSTE', passwordHash: 'HASH_OK', isActive: true })
  h.users.set('suspendu@ex.fr', { id: 'u2', email: 'suspendu@ex.fr', role: 'ANALYSTE', passwordHash: 'HASH_OK', isActive: false })
})

describe('Verrouillage de compte : pas d’énumération des adresses', () => {
  it('adresse inconnue et adresse connue : même séquence de réponses jusqu’au verrouillage', async () => {
    const connu = [await tenter('connu@ex.fr'), await tenter('connu@ex.fr'), await tenter('connu@ex.fr'), await tenter('connu@ex.fr')]
    const inconnu = [await tenter('inconnu@ex.fr'), await tenter('inconnu@ex.fr'), await tenter('inconnu@ex.fr'), await tenter('inconnu@ex.fr')]
    expect(inconnu).toEqual(connu)
    expect(connu).toEqual(['null', 'null', 'ACCOUNT_LOCKED', 'ACCOUNT_LOCKED'])
  })
  it('adresse inconnue : une comparaison bcrypt est faite quand même (délai uniforme)', async () => {
    await tenter('inconnu@ex.fr')
    expect(h.compare).toHaveBeenCalledTimes(1)
  })
  it('compte suspendu avec un mauvais mot de passe : réponse d’un échec ordinaire (pas ACCOUNT_SUSPENDED)', async () => {
    expect(await tenter('suspendu@ex.fr')).toBe('null')
    expect(await tenter('suspendu@ex.fr', 'bon')).toBe('ACCOUNT_SUSPENDED')
  })
})
