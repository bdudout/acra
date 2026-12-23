// SMTP : STARTTLS exigé par défaut (sinon un intermédiaire réseau peut faire passer codes et liens en clair).
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const h = vi.hoisted(() => ({ createTransport: vi.fn() }))
vi.mock('nodemailer', () => ({ default: { createTransport: h.createTransport } }))
vi.mock('@/lib/prisma', () => ({ prisma: {} }))

import { sendEmail, type SmtpSettings } from '@/lib/email'

const S: SmtpSettings = { enabled: true, host: 'smtp.ex.fr', port: 587, secure: false, username: null, password: null, fromAddress: 'a@ex.fr', fromName: null }
const options = async (s: SmtpSettings = S) => {
  await sendEmail({ to: 'b@ex.fr', subject: 's' }, s)
  return h.createTransport.mock.calls.at(-1)![0]
}

beforeEach(() => { h.createTransport.mockReset().mockReturnValue({ sendMail: vi.fn(async () => ({ messageId: 'm' })) }) })
afterEach(() => vi.unstubAllEnvs())

describe('sendEmail : TLS', () => {
  it('port STARTTLS : TLS exigé par défaut, y compris avec une variable vide (compose)', async () => {
    expect((await options()).requireTLS).toBe(true)
    vi.stubEnv('SMTP_ALLOW_PLAINTEXT', '')
    expect((await options()).requireTLS).toBe(true)
    vi.stubEnv('SMTP_ALLOW_PLAINTEXT', '0')
    expect((await options()).requireTLS).toBe(true)
  })
  it('SMTP_ALLOW_PLAINTEXT=1 : relais interne sans TLS accepté', async () => {
    vi.stubEnv('SMTP_ALLOW_PLAINTEXT', '1')
    expect((await options()).requireTLS).toBe(false)
  })
  it('TLS implicite (465) : inchangé', async () => {
    expect((await options({ ...S, port: 465, secure: true })).secure).toBe(true)
  })
})
