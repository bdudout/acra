// Première connexion SSO jouée par le VRAI gestionnaire de next-auth : il émet `events.createUser` aussi lors d'une
// simple liaison. Un compte existant doit garder son rôle et son état ; seul un compte réellement créé est initialisé.
import { createRequire } from 'node:module'
import path from 'node:path'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const h = vi.hoisted(() => ({ createUser: vi.fn(), byEmail: vi.fn(), link: vi.fn(), update: vi.fn(async () => ({})), role: 'LECTEUR' }))
vi.mock('@auth/prisma-adapter', () => ({ PrismaAdapter: () => ({
  createUser: h.createUser, getUserByEmail: h.byEmail, linkAccount: h.link,
  getUserByAccount: vi.fn(async () => null), getUser: vi.fn(), updateUser: vi.fn(), getSessionAndUser: vi.fn(), createSession: vi.fn(), deleteSession: vi.fn(),
}) }))
vi.mock('@/lib/prisma', () => ({ prisma: {
  sSOConfig: { findUnique: vi.fn(async () => ({ enabled: true, protocol: 'OIDC', oidcIssuerUrl: 'https://acme.okta.com', oidcClientId: 'c', oidcClientSecret: 's', autoProvision: true, defaultRole: h.role })) },
  user: { update: h.update, updateMany: h.update },
} }))
vi.mock('@/lib/secret-crypto', () => ({ decryptSecret: (v: string) => v }))
vi.mock('@/lib/logger', () => ({ auditLog: vi.fn(async () => {}) }))
vi.mock('@/lib/demo-server', () => ({ touchOrgActivityForUser: vi.fn(), isDemoInstance: vi.fn() }))

import { authOptions } from '@/lib/auth'

const gestionnaire = createRequire(import.meta.url)(path.resolve('node_modules/next-auth/core/lib/callback-handler.js')).default as (p: object) => Promise<{ user: { id: string } }>
const connecter = () => gestionnaire({
  profile: { id: 'sub', email: 'a@acme.com', name: 'A', role: h.role },
  account: { type: 'oauth', provider: 'sso', providerAccountId: 'sub' },
  options: { adapter: authOptions.adapter, jwt: {}, events: authOptions.events ?? {}, session: { strategy: 'jwt', maxAge: 1 }, provider: { allowDangerousEmailAccountLinking: true } },
})

beforeEach(() => {
  for (const m of [h.createUser, h.byEmail, h.link, h.update]) m.mockClear()
  h.role = 'LECTEUR'
  h.createUser.mockImplementation(async (d: object) => ({ ...d, id: 'neuf' }))
})

describe('première connexion SSO', () => {
  it('liaison à un compte existant : ni rôle ni vérification modifiés', async () => {
    h.byEmail.mockResolvedValue({ id: 'rssi', role: 'RSSI', emailVerified: null })
    expect((await connecter()).user.id).toBe('rssi')
    expect(h.link).toHaveBeenCalledTimes(1)
    expect(h.createUser).not.toHaveBeenCalled()
    expect(h.update).not.toHaveBeenCalled()
  })
  it('création : rôle par défaut et e-mail vérifié posés dès la création', async () => {
    h.byEmail.mockResolvedValue(null)
    await connecter()
    expect(h.createUser).toHaveBeenCalledWith(expect.objectContaining({ email: 'a@acme.com', role: 'LECTEUR', emailVerified: expect.any(Date) }))
  })
  it('rôle par défaut non assignable (SUPER_ADMIN) : ANALYSTE', async () => {
    h.byEmail.mockResolvedValue(null)
    h.role = 'SUPER_ADMIN'
    await connecter()
    expect(h.createUser).toHaveBeenCalledWith(expect.objectContaining({ role: 'ANALYSTE' }))
  })
})
