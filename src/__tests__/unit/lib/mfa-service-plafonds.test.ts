// Plafond d'essais MFA atomique (CWE-362/CWE-307) et compteurs par utilisateur, indépendants du défi courant.
import { beforeEach, describe, expect, it, vi } from 'vitest'

type Where = { id?: string; userId?: string; consumedAt?: null; attempts?: { lt: number } }
type Defi = { id: string; userId: string; codeHash: string; attempts: number; consumedAt: Date | null; expiresAt: Date }
const h = vi.hoisted(() => ({ defis: [] as unknown[], compare: vi.fn((code: string) => code === '111111'), sendEmail: vi.fn(async () => ({ ok: true })) }))
const defis = h.defis as Defi[]

vi.mock('@/lib/mfa', async orig => ({ ...(await orig<object>()), verifyCode: h.compare }))
vi.mock('@/lib/sms', () => ({ sendSms: vi.fn() }))
vi.mock('@/lib/email', () => ({ sendEmail: h.sendEmail }))
vi.mock('@/lib/prisma', () => {
  const trouve = (w: Where) => (h.defis as Defi[]).filter(d => (!w.id || d.id === w.id) && (!w.userId || d.userId === w.userId)
    && (w.consumedAt === undefined || d.consumedAt === null) && (!w.attempts || d.attempts < w.attempts.lt))
  return { prisma: { mfaChallenge: {
    // Lecture asynchrone : toutes les requêtes concurrentes voient le même compteur avant toute écriture.
    findFirst: vi.fn(async ({ where }: { where: Where }) => { const d = trouve(where).at(-1); return d ? { ...d } : null }),
    update: vi.fn(async ({ where }: { where: Where }) => { const d = trouve(where)[0]; d.attempts++; return { ...d } }),
    updateMany: vi.fn(async ({ where, data }: { where: Where; data: { attempts?: unknown; consumedAt?: Date } }) => {
      const l = trouve(where)
      for (const d of l) { if (data.attempts) d.attempts++; if (data.consumedAt) d.consumedAt = data.consumedAt }
      return { count: l.length }
    }),
    create: vi.fn(async ({ data }: { data: Partial<Defi> }) => { defis.push({ id: `d${defis.length}`, attempts: 0, consumedAt: null, ...data } as Defi) }),
  } } }
})

import { createAndSendChallenge, verifyChallenge, MFA_MAX_ENVOIS, MFA_MAX_ESSAIS_UTILISATEUR } from '@/lib/mfa-service'
import { configureRateLimitStore, InMemoryRateLimitStore } from '@/lib/rate-limit'

const envoyer = (userId = 'u') => createAndSendChallenge({ userId, channel: 'EMAIL', destination: 'a@ex.fr' })
const defi = (userId = 'u') => defis.push({ id: `d${defis.length}`, userId, codeHash: 'x', attempts: 0, consumedAt: null, expiresAt: new Date(Date.now() + 60_000) })

beforeEach(() => { defis.length = 0; h.compare.mockClear(); h.sendEmail.mockClear(); configureRateLimitStore(new InMemoryRateLimitStore()) })

describe('verifyChallenge : plafonds', () => {
  it('30 essais simultanés : au plus 5 comparaisons', async () => {
    defi()
    const r = await Promise.all(Array.from({ length: 30 }, () => verifyChallenge('u', '000000')))
    expect(h.compare).toHaveBeenCalledTimes(5)
    expect(r.filter(x => x.error === 'invalid')).toHaveLength(5)
  })
  it('le bon code au 5e essai passe encore, au 6e non', async () => {
    defi()
    for (let i = 0; i < 4; i++) await verifyChallenge('u', '000000')
    expect((await verifyChallenge('u', '111111')).ok).toBe(true)
    defis.length = 0; defi()
    for (let i = 0; i < 5; i++) await verifyChallenge('u', '000000')
    expect(await verifyChallenge('u', '111111')).toMatchObject({ ok: false, error: 'too_many_attempts' })
  })
  it('demander de nouveaux codes ne remet pas à zéro le compteur de l’utilisateur', async () => {
    for (let i = 0; i < MFA_MAX_ESSAIS_UTILISATEUR; i++) { if (i % 4 === 0) { defis.length = 0; defi() } await verifyChallenge('u', '000000') }
    defis.length = 0; defi()
    expect(await verifyChallenge('u', '111111')).toMatchObject({ ok: false, error: 'too_many_attempts' })
    defi('autre')
    expect((await verifyChallenge('autre', '111111')).ok).toBe(true)
  })
  it('une réussite remet les compteurs à zéro', async () => {
    for (let i = 0; i < MFA_MAX_ESSAIS_UTILISATEUR * 2; i++) { defi(); expect((await verifyChallenge('u', '111111')).ok).toBe(true) }
  })
})

describe('createAndSendChallenge : plafond d’envois par utilisateur', () => {
  it('refuse au-delà du plafond, sans envoyer', async () => {
    for (let i = 0; i < MFA_MAX_ENVOIS; i++) expect((await envoyer()).ok).toBe(true)
    expect(await envoyer()).toMatchObject({ ok: false, limited: true })
    expect(h.sendEmail).toHaveBeenCalledTimes(MFA_MAX_ENVOIS)
    expect((await envoyer('autre')).ok).toBe(true)
  })
})
