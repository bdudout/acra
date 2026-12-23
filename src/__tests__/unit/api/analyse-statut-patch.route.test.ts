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
vi.mock('@/lib/prisma', () => ({ prisma: {
  analyse: { findFirst: vi.fn(), update: vi.fn(async () => ({ id: 'a' })) },
  revisionAnalyse: { create: vi.fn(async () => ({ id: 'r1' })) },
  $transaction: vi.fn(async (ops: unknown[]) => Promise.all(ops)),
} }))
// B2 (2026-12-23) : un autre valideur éligible existe dans l'organisation → le quatre yeux s'applique en entier.
vi.mock('@/lib/qualite-liste.server', () => ({ membresOrganisation: vi.fn(async () => [{ userId: 'auteur', role: 'ANALYSTE' }, { userId: 'rssi0', role: 'RSSI' }]) }))
vi.mock('@/lib/org-context.server', () => ({
  analyseAccessWhere: vi.fn(async () => ({})),
  getEffectiveRoleForOrg: m.role, countOrgMembers: vi.fn(async () => 3),
}))
vi.mock('@/lib/org-config.server', () => ({
  getOrgConfig: vi.fn(async () => ({ gelApresAcceptationActive: false })),
  optionsStructure: vi.fn(async () => ({ petiteStructure: false })),
}))
vi.mock('@/lib/rate-limit', () => ({ rateLimit: vi.fn(async () => ({ allowed: true, remaining: 9, resetAt: 0 })), rateLimitHeaders: () => ({}), LIMIT_API_WRITE: { limit: 100, windowMs: 1 } }))
vi.mock('@/lib/logger', () => ({ auditLog: vi.fn(async () => {}), getClientIp: vi.fn(() => '') }))

import { PATCH } from '@/app/api/analyses/[id]/route'
import { POST as REVISER } from '@/app/api/analyses/[id]/revisions/route'
import { prisma } from '@/lib/prisma'
import { auditLog } from '@/lib/logger'

const APPROUVEE = {
  id: 'a', nom: 'RCA-02', userId: 'auteur', organizationId: 'org1', statut: 'APPROUVE', deletedAt: null,
  approbateurId: 'rssi0', approuveLe: new Date('2026-12-15'), versionMajeure: 1, versionMineure: 0, risquesResiduelsStatut: null,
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
  it('BAL-OBS-1 : APPROUVE → TERMINE par un LECTEUR (EDITION) ou l\'auteur ANALYSTE : 403 statut_approuvee_reserve, rien écrit', async () => {
    for (const [id, role] of [['lecteur', 'LECTEUR'], ['auteur', 'ANALYSTE']]) {
      vi.clearAllMocks()
      vi.mocked(prisma.analyse.findFirst).mockResolvedValue(APPROUVEE as never)
      as(id, role)
      const res = await patch({ statut: 'TERMINE' })
      expect(res.status).toBe(403)
      expect((await res.json()).error).toBe('statut_approuvee_reserve')
      expect(prisma.analyse.update).not.toHaveBeenCalled()
      expect(auditLog).not.toHaveBeenCalled()
    }
  })
  it('APPROUVE → TERMINE par un approbateur (RSSI) : permis et journalisé (ANALYSE_STATUS_CHANGED)', async () => {
    as('rssi1', 'RSSI')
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

describe('PATCH statut — archivage d\'une analyse approuvée (N-1)', () => {
  it('LECTEUR avec partage EDITION : APPROUVE → ARCHIVE refusé (403), rien écrit ni journalisé', async () => {
    as('lecteur', 'LECTEUR')
    const res = await patch({ statut: 'ARCHIVE' })
    expect(res.status).toBe(403)
    expect((await res.json()).error).toBe('statut_approuvee_reserve')
    expect(prisma.analyse.update).not.toHaveBeenCalled()
    expect(auditLog).not.toHaveBeenCalled()
  })
  it('LECTEUR avec partage EDITION : TERMINE (approuvée) → ARCHIVE refusé (403)', async () => {
    vi.mocked(prisma.analyse.findFirst).mockResolvedValue({ ...APPROUVEE, statut: 'TERMINE' } as never)
    as('lecteur', 'LECTEUR')
    expect((await patch({ statut: 'ARCHIVE' })).status).toBe(403)
    expect(prisma.analyse.update).not.toHaveBeenCalled()
  })
  it('propriétaire ANALYSTE : archivage d\'une analyse approuvée refusé (403)', async () => {
    as('auteur', 'ANALYSTE')
    expect((await patch({ statut: 'ARCHIVE' })).status).toBe(403)
  })
  it('RSSI (approbateur) et ADMIN : archivage permis et journalisé', async () => {
    for (const [id, role] of [['rssi1', 'RSSI'], ['adm', 'ADMIN']]) {
      vi.clearAllMocks()
      vi.mocked(prisma.analyse.findFirst).mockResolvedValue(APPROUVEE as never)
      as(id, role)
      const res = await patch({ statut: 'ARCHIVE' })
      expect(res.status).toBe(200)
      expect(vi.mocked(prisma.analyse.update).mock.calls[0][0].data).toMatchObject({ statut: 'ARCHIVE' })
      expect(auditLog).toHaveBeenCalledWith('ANALYSE_STATUS_CHANGED', expect.objectContaining({ userId: id, details: expect.objectContaining({ de: 'APPROUVE', vers: 'ARCHIVE' }) }))
    }
  })
  it('analyse non approuvée : l\'éditeur archive toujours', async () => {
    vi.mocked(prisma.analyse.findFirst).mockResolvedValue({ ...APPROUVEE, statut: 'EN_COURS', approbateurId: null, approuveLe: null } as never)
    as('lecteur', 'LECTEUR')
    expect((await patch({ statut: 'ARCHIVE' })).status).toBe(200)
  })
})

describe('POST /revisions — nouvelle version d\'une analyse approuvée réservée aux approbateurs', () => {
  const reviser = () => REVISER({ json: async () => ({ cycle: 'OPERATIONNEL' }) } as never, { params: Promise.resolve({ id: 'a' }) })
  it('LECTEUR avec partage EDITION ou propriétaire ANALYSTE : 403, approbation conservée', async () => {
    for (const [id, role] of [['lecteur', 'LECTEUR'], ['auteur', 'ANALYSTE']]) {
      as(id, role)
      const res = await reviser()
      expect(res.status).toBe(403)
      expect((await res.json()).error).toBe('statut_approuvee_reserve')
    }
    expect(prisma.analyse.update).not.toHaveBeenCalled()
    expect(prisma.revisionAnalyse.create).not.toHaveBeenCalled()
  })
  it('RSSI (approbateur) : nouvelle version, statut EN_COURS, approbation effacée', async () => {
    as('rssi1', 'RSSI')
    const res = await reviser()
    expect(res.status).toBe(200)
    expect(vi.mocked(prisma.analyse.update).mock.calls[0][0].data).toMatchObject({ statut: 'EN_COURS', approbateurId: null, approuveLe: null })
  })
  it('A1 (rejeu v2) : RISK_MANAGER sans partage rouvre → 200, visibleApres false, aucun partage créé (droits inchangés)', async () => {
    as('rm', 'RISK_MANAGER')
    const res = await reviser()
    expect(res.status).toBe(200)
    expect(await res.json()).toMatchObject({ version: '1.1', visibleApres: false })
    expect(vi.mocked(prisma.$transaction).mock.calls[0][0]).toHaveLength(2)
  })
  it('A1 : qui voit encore la version (partage APPROBATION, ADMIN) → visibleApres true', async () => {
    as('rssi1', 'RSSI')
    expect(await (await reviser()).json()).toMatchObject({ visibleApres: true })
    as('adm', 'ADMIN')
    expect(await (await reviser()).json()).toMatchObject({ visibleApres: true })
  })
  it('analyse non approuvée : l\'éditeur (LECTEUR avec partage EDITION) ouvre une version comme avant', async () => {
    vi.mocked(prisma.analyse.findFirst).mockResolvedValue({ ...APPROUVEE, statut: 'EN_COURS', approbateurId: null, approuveLe: null } as never)
    as('lecteur', 'LECTEUR')
    expect((await reviser()).status).toBe(200)
  })
  it('analyse non approuvée : un simple lecteur (partage LECTURE) reste refusé', async () => {
    vi.mocked(prisma.analyse.findFirst).mockResolvedValue({ ...APPROUVEE, statut: 'EN_COURS', approuveLe: null, accesUtilisateurs: [{ userId: 'lect2', permission: 'LECTURE' }] } as never)
    as('lect2', 'LECTEUR')
    expect((await reviser()).status).toBe(403)
  })
})

// ─── A7 (arbitrage 1.0.6) : qui a pu approuver peut marquer terminée, annuler ou archiver, sans partage d'édition ──
import { optionsStructure, getOrgConfig } from '@/lib/org-config.server'
const SANS_PARTAGE = { ...APPROUVEE, accesUtilisateurs: [] }
describe('PATCH statut — A7 : approbateur par son rôle, sans partage', () => {
  beforeEach(() => { vi.mocked(prisma.analyse.findFirst).mockResolvedValue(SANS_PARTAGE as never) })
  it('RISK_MANAGER et RSSI sans partage : APPROUVE → TERMINE permis (200) et journalisé', async () => {
    for (const [id, role] of [['rm', 'RISK_MANAGER'], ['rssi', 'RSSI']]) {
      vi.mocked(prisma.analyse.update).mockClear()
      as(id, role)
      const res = await patch({ statut: 'TERMINE' })
      expect(res.status).toBe(200)
      expect(vi.mocked(prisma.analyse.update).mock.calls[0][0].data).toMatchObject({ statut: 'TERMINE' })
    }
  })
  it('RISK_MANAGER sans partage : annulation et archivage permis', async () => {
    as('rm', 'RISK_MANAGER')
    expect((await patch({ statut: 'EN_COURS' })).status).toBe(200)
    expect(auditLog).toHaveBeenCalledWith('ANALYSE_APPROVAL_REVOKED', expect.anything())
    expect((await patch({ statut: 'ARCHIVE' })).status).toBe(200)
  })
  it('RISK_MANAGER sans partage : aucun droit d\'édition gagné (nom refusé, archivage d\'une analyse en cours refusé)', async () => {
    vi.mocked(prisma.analyse.findFirst).mockResolvedValue({ ...SANS_PARTAGE, statut: 'EN_COURS', approuveLe: null, approbateurId: null } as never)
    as('rm', 'RISK_MANAGER')
    expect((await patch({ nom: 'X' })).status).toBe(403)
    expect((await patch({ statut: 'ARCHIVE' })).status).toBe(403)
    expect(prisma.analyse.update).not.toHaveBeenCalled()
  })
  it('statut + autre champ : le droit d\'édition reste exigé pour l\'autre champ', async () => {
    as('rm', 'RISK_MANAGER')
    expect((await patch({ statut: 'TERMINE', meteoProjet: 'SOLEIL' })).status).toBe(403)
    expect(prisma.analyse.update).not.toHaveBeenCalled()
  })
  it('LECTEUR, AUDITEUR, CONTROLEUR sans partage : toujours refusé', async () => {
    for (const role of ['LECTEUR', 'AUDITEUR', 'CONTROLEUR']) {
      as('x', role)
      expect((await patch({ statut: 'TERMINE' })).status).toBe(403)
    }
    expect(prisma.analyse.update).not.toHaveBeenCalled()
  })
  it('RISK_MANAGER auteur de l\'analyse : refusé (il n\'a pas pu l\'approuver)', async () => {
    as('auteur', 'RISK_MANAGER')
    expect((await patch({ statut: 'TERMINE' })).status).toBe(403)
  })
  it('ADMIN auteur : refusé si l\'auto-approbation est interdite, permis sinon (même règle que /approbation)', async () => {
    as('auteur', 'ADMIN')
    vi.mocked(optionsStructure).mockResolvedValueOnce({ petiteStructure: false, interdireAutoApprobation: true } as never)
    expect((await patch({ statut: 'TERMINE' })).status).toBe(403)
    vi.mocked(optionsStructure).mockResolvedValueOnce({ petiteStructure: false, interdireAutoApprobation: false } as never)
    expect((await patch({ statut: 'TERMINE' })).status).toBe(200)
  })
  it('analyse gelée : le gel s\'applique toujours (403 ANALYSE_GELEE)', async () => {
    vi.mocked(prisma.analyse.findFirst).mockResolvedValue({ ...SANS_PARTAGE, risquesResiduelsStatut: 'ACCEPTES' } as never)
    vi.mocked(getOrgConfig).mockResolvedValue({ gelApresAcceptationActive: true } as never)
    as('rm', 'RISK_MANAGER')
    const res = await patch({ statut: 'TERMINE' })
    expect(res.status).toBe(403)
    expect((await res.json()).error).toBe('ANALYSE_GELEE')
    vi.mocked(getOrgConfig).mockResolvedValue({ gelApresAcceptationActive: false } as never)
  })
})
