// Recette 2026-12-16 (rejeu droits, observation 1) : POST /api/controles/[id]/executions applique la même règle de
// visibilité que GET /api/controles — un METIER non responsable du contrôle n'exécute pas (404), la 2e ligne oui.
import { beforeEach, describe, expect, it, vi } from 'vitest'

const m = vi.hoisted(() => ({ session: vi.fn(), role: vi.fn(), acces: vi.fn(), findFirst: vi.fn(), tx: vi.fn() }))
vi.mock('next-auth', () => ({ getServerSession: m.session }))
vi.mock('@/lib/auth', () => ({ authOptions: {} }))
vi.mock('@/lib/prisma', () => ({ prisma: { controle: { findFirst: m.findFirst }, $transaction: m.tx } }))
vi.mock('@/lib/org-context.server', () => ({
  getAnalyseScope: vi.fn(async () => ({ scope: { isSuperAdmin: false, visibleOrgIds: ['org1'] } })),
  roleSurRessource: m.role,
}))
vi.mock('@/lib/org-config.server', () => ({ getOrgConfig: vi.fn(async () => ({ controlePermanentActive: true, registreRisquesActive: false })) }))
vi.mock('@/lib/acces-resultats.server', () => ({ accesResultats: m.acces }))
vi.mock('@/lib/rate-limit', () => ({ rateLimit: vi.fn(async () => ({ allowed: true, remaining: 9, resetAt: 0 })), rateLimitHeaders: () => ({}), LIMIT_API_WRITE: { limit: 100, windowMs: 1 } }))
vi.mock('@/lib/logger', () => ({ auditLog: vi.fn(async () => {}), getClientIp: vi.fn(() => '') }))

import { POST } from '@/app/api/controles/[id]/executions/route'

const CONTROLE = { id: 'c1', organizationId: 'org1', intitule: 'Revue des accès', actif: true, riskItemId: null, responsable: null as string | null }
const post = () => POST({ json: async () => ({ resultat: 'CONFORME', dateRealisation: '2026-12-16' }), headers: new Headers() } as never, { params: Promise.resolve({ id: 'c1' }) })
const as = (role: string, acces: { tout: boolean; concerne: (r: string | null | undefined) => boolean }) => {
  m.session.mockResolvedValue({ user: { id: 'u1', role } }); m.role.mockResolvedValue(role); m.acces.mockResolvedValue(acces)
}
const moi = { tout: false, concerne: (r: string | null | undefined) => r === 'Marie Métier' }
const tout = { tout: true, concerne: () => true }

beforeEach(() => {
  vi.clearAllMocks()
  m.findFirst.mockResolvedValue(CONTROLE)
  m.tx.mockImplementation(async (fn: (tx: unknown) => unknown) => fn({
    controleExecution: { create: vi.fn(async () => ({ id: 'e1' })) },
    controle: { update: vi.fn(async () => ({})) },
  }))
})

describe('POST /api/controles/[id]/executions — périmètre de la 1re ligne', () => {
  it('METIER non responsable (contrôle sans responsable) : 404, aucune exécution', async () => {
    as('METIER', moi)
    expect((await post()).status).toBe(404)
    expect(m.tx).not.toHaveBeenCalled()
  })
  it('METIER responsable d\'un autre contrôle : 404', async () => {
    m.findFirst.mockResolvedValue({ ...CONTROLE, responsable: 'Autre' })
    as('METIER', moi)
    expect((await post()).status).toBe(404)
  })
  it('METIER responsable du contrôle : 201', async () => {
    m.findFirst.mockResolvedValue({ ...CONTROLE, responsable: 'Marie Métier' })
    as('METIER', moi)
    expect((await post()).status).toBe(201)
  })
  it('CONTROLEUR et ADMIN (lecture globale) : 201 sur un contrôle sans responsable', async () => {
    for (const role of ['CONTROLEUR', 'ADMIN']) {
      as(role, tout)
      expect((await post()).status).toBe(201)
    }
  })
  it('AUDITEUR : 403 (rôle), inchangé', async () => {
    as('AUDITEUR', tout)
    expect((await post()).status).toBe(403)
  })
})
