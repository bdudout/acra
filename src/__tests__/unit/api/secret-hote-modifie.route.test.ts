// Changer l'hôte SMTP ou SIEM en gardant « [CONFIGURED] » enverrait le secret stocké à un nouveau serveur.
import { beforeEach, describe, expect, it, vi } from 'vitest'

const m = vi.hoisted(() => ({
  smtp: { findUnique: vi.fn(), upsert: vi.fn() }, siem: { findUnique: vi.fn(), upsert: vi.fn() },
}))
vi.mock('@/lib/prisma', () => ({ prisma: { sMTPConfig: m.smtp, siemConfig: m.siem } }))
vi.mock('@/lib/route-guard.server', () => ({ requireInstanceAdmin: async () => ({ error: null, session: { user: { id: 'u', role: 'SUPER_ADMIN' } } }) }))
vi.mock('@/lib/logger', () => ({ auditLog: vi.fn(async () => {}), getClientIp: () => 'ip' }))
vi.mock('@/lib/siem.server', () => ({ invalidateSiemCache: vi.fn() }))

import { PUT as putSmtp } from '@/app/api/admin/smtp-config/route'
import { PUT as putSiem } from '@/app/api/admin/siem-config/route'
import { encryptSecret } from '@/lib/secret-crypto'

const req = (b: unknown) => new Request('http://x', { method: 'PUT', body: JSON.stringify(b) }) as never
beforeEach(() => {
  process.env.SECRETS_ENCRYPTION_KEY = 'cle-de-test-suffisamment-longue'
  for (const t of [m.smtp, m.siem]) { t.upsert.mockReset().mockImplementation(async (a: { update: object }) => a.update) }
  m.smtp.findUnique.mockResolvedValue({ host: 'smtp.ex.fr', password: encryptSecret('pw') })
  m.siem.findUnique.mockResolvedValue({ endpoint: 'https://siem.ex.fr/in', authHeader: encryptSecret('Bearer x') })
})

describe.each([
  ['SMTP', putSmtp, m.smtp, (h: string, s?: string) => ({ host: h, password: s })],
  ['SIEM', putSiem, m.siem, (h: string, s?: string) => ({ enabled: true, endpoint: `https://${h}/in`, authHeader: s })],
] as const)('%s : hôte modifié', (nom, put, table, corps) => {
  const hote = nom === 'SMTP' ? 'smtp.ex.fr' : 'siem.ex.fr'
  it('secret non ressaisi → 400 codé, rien n’est écrit', async () => {
    for (const s of ['[CONFIGURED]', undefined]) {
      const res = await put(req(corps('pirate.ex', s)))
      expect(res.status).toBe(400)
      expect((await res.json()).code).toBe('SECRET_A_RESSAISIR')
    }
    expect(table.upsert).not.toHaveBeenCalled()
  })
  it('secret ressaisi, ou même hôte → enregistré', async () => {
    expect((await put(req(corps('nouveau.ex', 'neuf')))).status).toBe(200)
    expect((await put(req(corps(hote, '[CONFIGURED]')))).status).toBe(200)
  })
})
