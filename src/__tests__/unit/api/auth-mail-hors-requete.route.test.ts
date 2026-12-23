// Énumération des comptes par le temps de réponse (CWE-208) : tout ce qui dépend du compte se fait APRÈS la réponse.
import { beforeEach, describe, expect, it, vi } from 'vitest'

const h = vi.hoisted(() => ({
  apres: [] as Array<() => unknown>, findUser: vi.fn(), sendEmail: vi.fn(async () => ({ ok: true })), defi: vi.fn(async () => ({ ok: true })), audit: vi.fn(async () => {}),
}))
vi.mock('next/server', async orig => ({ ...(await orig<object>()), after: (f: () => unknown) => { h.apres.push(f) } }))
vi.mock('@/lib/prisma', () => ({
  prisma: {
    user: { findUnique: h.findUser, update: vi.fn() },
    passwordPolicy: { findUnique: vi.fn(async () => ({ passwordResetMode: 'EMAIL' })) },
    passwordResetToken: { updateMany: vi.fn(), create: vi.fn() },
    $transaction: vi.fn(async () => []),
  },
}))
vi.mock('@/lib/logger', async orig => ({ ...(await orig<object>()), auditLog: h.audit }))
vi.mock('@/lib/email', () => ({ sendEmail: h.sendEmail }))
vi.mock('@/lib/demo-server', () => ({ isDemoInstance: vi.fn(async () => false) }))
vi.mock('@/lib/mfa-service', () => ({ createAndSendChallenge: h.defi, verifyChallenge: vi.fn() }))

import { NextRequest } from 'next/server'
import { POST as oubli } from '@/app/api/auth/forgot-password/route'
import { POST as verif } from '@/app/api/auth/verify-email/route'
import { configureRateLimitStore, InMemoryRateLimitStore } from '@/lib/rate-limit'

const req = (corps: unknown, ip?: string) => new NextRequest('http://localhost/x', { method: 'POST', body: JSON.stringify(corps), headers: ip ? { 'x-forwarded-for': ip } : {} })
const vider = async () => { const l = h.apres.splice(0); for (const f of l) await f() }
const renvoi = (email: string, ip?: string) => verif(req({ email, action: 'resend' }, ip))

beforeEach(() => {
  h.apres.length = 0
  for (const m of [h.findUser, h.sendEmail, h.defi]) m.mockClear()
  h.findUser.mockResolvedValue({ id: 'u', email: 'a@ex.fr', isActive: true, emailVerified: null, emailVerificationRequired: true })
  configureRateLimitStore(new InMemoryRateLimitStore())
  vi.stubEnv('NEXTAUTH_URL', 'https://acra.ex.fr')
})

describe('mot de passe oublié', () => {
  it('répond sans lire le compte ni envoyer ; l’envoi suit la réponse', async () => {
    const r = await oubli(req({ email: 'a@ex.fr' }, '1.1.1.1'))
    expect(await r.json()).toEqual({ ok: true })
    expect(h.findUser).not.toHaveBeenCalled()
    await vider()
    expect(h.sendEmail).toHaveBeenCalledTimes(1)
  })
  it('limite par destinataire (3) quelle que soit l’IP', async () => {
    for (let i = 0; i < 5; i++) await oubli(req({ email: 'A@ex.fr' }, `1.1.1.${i}`))
    await vider()
    expect(h.sendEmail).toHaveBeenCalledTimes(3)
  })
  it('limite par IP (20) sur des adresses différentes, même corps de réponse', async () => {
    let dernier: Response | undefined
    for (let i = 0; i < 25; i++) dernier = await oubli(req({ email: `a${i}@ex.fr` }, '2.2.2.2'))
    expect(await dernier!.json()).toEqual({ ok: true })
    expect(h.apres).toHaveLength(20)
  })
  it('IP inconnue (pas de proxy) : la limite par IP ne bloque pas tout le monde', async () => {
    for (let i = 0; i < 25; i++) await oubli(req({ email: `a${i}@ex.fr` }))
    expect(h.apres).toHaveLength(25)
  })
  it('un échec d’envoi est journalisé, sans exception', async () => {
    h.sendEmail.mockResolvedValueOnce({ ok: false } as never)
    await oubli(req({ email: 'a@ex.fr' }, '1.1.1.1'))
    await vider()
    expect(h.audit).toHaveBeenCalledWith('PASSWORD_RESET_REQUEST_FAILED', expect.anything())
  })
})

describe('renvoi du code de vérification', () => {
  it('répond sans lire le compte ni envoyer ; l’envoi suit la réponse', async () => {
    const r = await renvoi('a@ex.fr', '1.1.1.1')
    expect(r.status).toBe(200)
    expect(h.findUser).not.toHaveBeenCalled()
    await vider()
    expect(h.defi).toHaveBeenCalledTimes(1)
  })
  it('compte absent : même réponse, aucun envoi', async () => {
    h.findUser.mockResolvedValue(null)
    const r = await renvoi('x@ex.fr', '1.1.1.1')
    expect(await r.json()).toEqual({ ok: true })
    await vider()
    expect(h.defi).not.toHaveBeenCalled()
  })
  it('limites par destinataire (3) et par IP (5)', async () => {
    for (let i = 0; i < 3; i++) expect((await renvoi('a@ex.fr', `3.3.3.${i}`)).status).toBe(200)
    expect((await renvoi('a@ex.fr', '3.3.3.9')).status).toBe(429)
    for (let i = 0; i < 5; i++) expect((await renvoi(`b${i}@ex.fr`, '4.4.4.4')).status).toBe(200)
    expect((await renvoi('c@ex.fr', '4.4.4.4')).status).toBe(429)
  })
})
