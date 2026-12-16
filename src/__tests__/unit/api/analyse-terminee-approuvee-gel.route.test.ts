// @vitest-environment node
// KO-A (recette v2 2026-12-16, bloquant release) : une analyse approuvée passée TERMINE (ou ARCHIVE) restait modifiable
// par son auteur (PUT atelier = 200 effaçant risques et mesures, PATCH nom = 200). Elle doit rester figée
// (403 ANALYSE_APPROUVEE) sur toutes les routes d'écriture du contenu ; seule la nouvelle version la rouvre.
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { NextRequest } from 'next/server'

const m = vi.hoisted(() => ({ find: vi.fn(), update: vi.fn(), updateMany: vi.fn(), session: vi.fn() }))
vi.mock('next-auth', () => ({ getServerSession: m.session }))
vi.mock('@/lib/auth', () => ({ authOptions: {} }))
vi.mock('@/lib/prisma', () => ({ prisma: {
  analyse: { findFirst: m.find, update: m.update, updateMany: m.updateMany, findUnique: vi.fn(async () => ({ revisionAtelier5: 1 })) },
  cadrage: { upsert: vi.fn() }, risque: { deleteMany: vi.fn(), upsert: vi.fn() }, mesure: { deleteMany: vi.fn(), createMany: vi.fn() },
  $transaction: vi.fn(async (ops: unknown) => (typeof ops === 'function' ? (ops as (tx: unknown) => unknown)({}) : Promise.all(ops as unknown[]))),
} }))
vi.mock('@/lib/org-context.server', () => ({ analyseAccessWhere: vi.fn(async () => ({})), getEffectiveRoleForOrg: vi.fn(async () => 'ANALYSTE') }))
vi.mock('@/lib/org-config.server', () => ({ getOrgConfig: vi.fn(async () => ({ gelApresAcceptationActive: false })), optionsStructure: vi.fn(async () => ({ petiteStructure: false })) }))
vi.mock('@/lib/rate-limit', () => ({ rateLimit: vi.fn(async () => ({ allowed: true, remaining: 9, resetAt: 0 })), rateLimitHeaders: () => ({}), LIMIT_API_WRITE: { limit: 100, windowMs: 1 } }))
vi.mock('@/lib/demo-server', () => ({ touchOrgActivity: vi.fn(async () => {}) }))
vi.mock('@/lib/logger', () => ({ auditLog: vi.fn(async () => {}), getClientIp: vi.fn(() => '') }))

import { PUT } from '@/app/api/analyses/[id]/workshop/[num]/route'
import { PATCH } from '@/app/api/analyses/[id]/route'
import { guardDirectRisk } from '@/lib/analyse-direct-risk.server'

const BASE = {
  id: 'a1', nom: 'V2A-04', userId: 'auteur', organizationId: 'org1', methode: 'ISO_31000', deletedAt: null,
  risquesResiduelsStatut: null, accesUtilisateurs: [], atelierCourant: 5,
}
const put = () => PUT(new NextRequest('http://x', { method: 'PUT', body: JSON.stringify({ risques: [], mesures: [] }) }), { params: Promise.resolve({ id: 'a1', num: '5' }) })
const patch = (body: unknown) => PATCH({ json: async () => body } as never, { params: Promise.resolve({ id: 'a1' }) })

beforeEach(() => {
  vi.clearAllMocks()
  m.session.mockResolvedValue({ user: { id: 'auteur', role: 'ANALYSTE' } })
  m.updateMany.mockResolvedValue({ count: 1 })
})

describe('KO-A : analyse approuvée puis TERMINE / ARCHIVE, auteur ANALYSTE', () => {
  for (const statut of ['TERMINE', 'ARCHIVE']) {
    it(`${statut} approuvée : PUT atelier 5 → 403 ANALYSE_APPROUVEE, rien écrit`, async () => {
      m.find.mockResolvedValue({ ...BASE, statut, approuveLe: new Date('2026-12-15') })
      const res = await put()
      expect(res.status).toBe(403)
      expect(await res.json()).toEqual({ error: 'ANALYSE_APPROUVEE' })
      expect(m.updateMany).not.toHaveBeenCalled()
    })
    it(`${statut} approuvée : PATCH nom → 403 ANALYSE_APPROUVEE`, async () => {
      m.find.mockResolvedValue({ ...BASE, statut, approuveLe: new Date('2026-12-15') })
      const res = await patch({ nom: 'renommée' })
      expect(res.status).toBe(403)
      expect(await res.json()).toEqual({ error: 'ANALYSE_APPROUVEE' })
      expect(m.update).not.toHaveBeenCalled()
    })
    it(`${statut} approuvée : saisie directe (risques, mesures, imports) → 403 ANALYSE_APPROUVEE`, async () => {
      m.find.mockResolvedValue({ ...BASE, statut, approuveLe: new Date('2026-12-15') })
      expect(await guardDirectRisk('a1', 'auteur', 'ANALYSTE')).toEqual({ ok: false, status: 403, error: 'ANALYSE_APPROUVEE' })
    })
  }

  it('SOUMIS : saisie directe refusée (403 ANALYSE_SOUMISE)', async () => {
    m.find.mockResolvedValue({ ...BASE, statut: 'SOUMIS', approuveLe: null })
    expect(await guardDirectRisk('a1', 'auteur', 'ANALYSTE')).toEqual({ ok: false, status: 403, error: 'ANALYSE_SOUMISE' })
  })

  it('TERMINE jamais approuvée (données antérieures) : reste modifiable', async () => {
    m.find.mockResolvedValue({ ...BASE, statut: 'TERMINE', approuveLe: null })
    expect((await guardDirectRisk('a1', 'auteur', 'ANALYSTE')).ok).toBe(true)
    m.update.mockResolvedValue({ id: 'a1' })
    expect((await patch({ nom: 'renommée' })).status).toBe(200)
  })

  it('suivi des plans d\'action après approbation : la garde peut être appelée hors contenu', async () => {
    m.find.mockResolvedValue({ ...BASE, statut: 'TERMINE', approuveLe: new Date('2026-12-15') })
    expect((await guardDirectRisk('a1', 'auteur', 'ANALYSTE', { contenu: false })).ok).toBe(true)
  })
})
