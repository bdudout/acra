/**
 * Recette 2026-12-16 — PATCH /api/analyses/:id {statut}
 *  - KO-4 : un simple éditeur (LECTEUR avec partage EDITION) ne peut pas annuler une approbation ;
 *    l'annulation par un approbateur (RSSI) est journalisée.
 *  - KO-2 : EN_COURS → TERMINE (fin d'atelier) ne contourne plus la soumission.
 */
import { beforeEach, describe, it, expect, vi } from 'vitest'

const m = vi.hoisted(() => ({ session: vi.fn(), role: vi.fn() }))
vi.mock('next-auth', () => ({ getServerSession: m.session }))
vi.mock('@/lib/auth', () => ({ authOptions: {} }))
vi.mock('@/lib/prisma', () => ({ prisma: { analyse: { findFirst: vi.fn(), update: vi.fn(async () => ({ id: 'a' })) } } }))
vi.mock('@/lib/org-context.server', () => ({
  analyseAccessWhere: vi.fn(async () => ({})),
  getEffectiveRoleForOrg: m.role,
}))
vi.mock('@/lib/org-config.server', () => ({
  getOrgConfig: vi.fn(async () => ({ gelApresAcceptationActive: false })),
  optionsStructure: vi.fn(async () => ({ petiteStructure: false })),
}))
vi.mock('@/lib/rate-limit', () => ({ rateLimit: vi.fn(async () => ({ allowed: true, remaining: 9, resetAt: 0 })), rateLimitHeaders: () => ({}), LIMIT_API_WRITE: { limit: 100, windowMs: 1 } }))
vi.mock('@/lib/logger', () => ({ auditLog: vi.fn(async () => {}), getClientIp: vi.fn(() => '') }))

import { PATCH } from '@/app/api/analyses/[id]/route'
import { prisma } from '@/lib/prisma'
import { auditLog } from '@/lib/logger'

const APPROUVEE = {
  id: 'a', nom: 'RCA-02', userId: 'auteur', organizationId: 'org1', statut: 'APPROUVE', deletedAt: null,
  approbateurId: 'rssi0', approuveLe: new Date('2026-12-15'),
  accesUtilisateurs: [{ userId: 'lecteur', permission: 'EDITION' }, { userId: 'rssi1', permission: 'APPROBATION' }],
}
const patch = (body: unknown) => PATCH({ json: async () => body } as never, { params: Promise.resolve({ id: 'a' }) })
const as = (id: string, role: string) => { m.session.mockResolvedValue({ user: { id, role } }); m.role.mockResolvedValue(role) }

beforeEach(() => {
  vi.clearAllMocks()
  vi.mocked(prisma.analyse.findFirst).mockResolvedValue(APPROUVEE as never)
})

describe('PATCH statut — annulation d\'approbation (KO-4)', () => {
  it('LECTEUR avec partage EDITION : 403, approbation conservée, rien écrit', async () => {
    as('lecteur', 'LECTEUR')
    const res = await patch({ statut: 'EN_COURS' })
    expect(res.status).toBe(403)
    expect(prisma.analyse.update).not.toHaveBeenCalled()
  })
  it('propriétaire ANALYSTE : 403 également', async () => {
    as('auteur', 'ANALYSTE')
    expect((await patch({ statut: 'EN_COURS' })).status).toBe(403)
    expect(prisma.analyse.update).not.toHaveBeenCalled()
  })
  it('RSSI (partage APPROBATION) : annulation permise, approbation effacée et journalisée (ANALYSE_APPROVAL_REVOKED)', async () => {
    as('rssi1', 'RSSI')
    const res = await patch({ statut: 'EN_COURS' })
    expect(res.status).toBe(200)
    expect(vi.mocked(prisma.analyse.update).mock.calls[0][0].data).toMatchObject({ statut: 'EN_COURS', approbateurId: null, approuveLe: null })
    expect(auditLog).toHaveBeenCalledWith('ANALYSE_APPROVAL_REVOKED', expect.objectContaining({
      userId: 'rssi1', targetId: 'a', targetType: 'analyse',
      details: expect.objectContaining({ de: 'APPROUVE', vers: 'EN_COURS', approbateurPrecedent: 'rssi0' }),
    }))
  })
})

describe('PATCH statut — TERMINE (KO-2)', () => {
  it('EN_COURS → TERMINE : 400, aucune écriture', async () => {
    vi.mocked(prisma.analyse.findFirst).mockResolvedValue({ ...APPROUVEE, statut: 'EN_COURS', approbateurId: null, approuveLe: null } as never)
    as('auteur', 'ANALYSTE')
    const res = await patch({ statut: 'TERMINE' })
    expect(res.status).toBe(400)
    expect(prisma.analyse.update).not.toHaveBeenCalled()
  })
  it('SOUMIS → TERMINE par un éditeur : 400', async () => {
    vi.mocked(prisma.analyse.findFirst).mockResolvedValue({ ...APPROUVEE, statut: 'SOUMIS', approbateurId: null, approuveLe: null } as never)
    as('lecteur', 'LECTEUR')
    expect((await patch({ statut: 'TERMINE' })).status).toBe(400)
    expect(prisma.analyse.update).not.toHaveBeenCalled()
  })
  it('APPROUVE → TERMINE : permis et journalisé (ANALYSE_STATUS_CHANGED)', async () => {
    as('auteur', 'ANALYSTE')
    const res = await patch({ statut: 'TERMINE' })
    expect(res.status).toBe(200)
    expect(vi.mocked(prisma.analyse.update).mock.calls[0][0].data).toMatchObject({ statut: 'TERMINE' })
    expect(auditLog).toHaveBeenCalledWith('ANALYSE_STATUS_CHANGED', expect.objectContaining({ details: expect.objectContaining({ de: 'APPROUVE', vers: 'TERMINE' }) }))
  })
  it('un PATCH sans statut (nom) reste inchangé et non journalisé comme changement de statut', async () => {
    vi.mocked(prisma.analyse.findFirst).mockResolvedValue({ ...APPROUVEE, statut: 'EN_COURS' } as never)
    as('auteur', 'ANALYSTE')
    expect((await patch({ nom: 'Nouveau' })).status).toBe(200)
    expect(auditLog).not.toHaveBeenCalled()
  })
})
