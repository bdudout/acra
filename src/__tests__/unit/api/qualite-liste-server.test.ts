// Audit UX 2026-12-15, B1 : état qualité d'une liste (demande en attente, motif de masquage de « Demander la
// validation ») calculé en un nombre FIXE de requêtes, quel que soit le nombre de lignes (pas de N+1).
import { beforeEach, describe, expect, it, vi } from 'vitest'

const h = vi.hoisted(() => ({
  prisma: {
    organization: { findUnique: vi.fn() },
    orgMembership: { findMany: vi.fn() },
    demandeValidation: { findMany: vi.fn() },
    user: { findMany: vi.fn(async () => [] as { id: string }[]) },
    processus: { findMany: vi.fn(async () => [] as unknown[]) },
    risque: { findMany: vi.fn(async () => [] as unknown[]) },
  },
}))
vi.mock('@/lib/prisma', () => ({ prisma: h.prisma }))
vi.mock('@/lib/configuration-server', () => ({ getEffectiveScaleConfig: vi.fn(async () => null) }))

import { qualiteListe } from '@/lib/qualite-liste.server'

const ACTIF = { quatreYeuxNiveau: 'ACTIF', quatreYeuxActions: [], secondeLigneActive: false, validationAnalyseSystematique: false }

beforeEach(() => {
  vi.clearAllMocks()
  h.prisma.organization.findUnique.mockResolvedValue({ path: '/g/f/' })
  h.prisma.orgMembership.findMany.mockResolvedValue([
    { userId: 'rssi', role: 'RSSI', scope: 'NODE', organization: { path: '/g/f/' } },
    { userId: 'adm', role: 'ADMIN', scope: 'NODE', organization: { path: '/g/f/' } },
  ])
  h.prisma.demandeValidation.findMany.mockResolvedValue([{ cibleId: 'r2' }])
})

describe('qualiteListe', () => {
  it('quatre yeux désactivé : motif quatre_yeux_inactif, aucune lecture des membres', async () => {
    const m = await qualiteListe({ orgId: 'o', cfg: { ...ACTIF, quatreYeuxNiveau: 'DESACTIVE' }, cibleType: 'RISK_ITEM', userId: 'rssi', items: [{ id: 'r1' }, { id: 'r2' }] })
    expect(m.get('r1')).toEqual({ validationEnAttente: false, blocageDemande: 'quatre_yeux_inactif' })
    expect(m.get('r2')).toEqual({ validationEnAttente: true, blocageDemande: 'quatre_yeux_inactif' })
    expect(h.prisma.orgMembership.findMany).not.toHaveBeenCalled()
  })
  it('seul RSSI (demandeur) + ADMIN : aucun valideur ; requêtes en nombre fixe', async () => {
    const items = Array.from({ length: 30 }, (_, i) => ({ id: `r${i}` }))
    const m = await qualiteListe({ orgId: 'o', cfg: ACTIF, cibleType: 'RISK_ITEM', userId: 'rssi', items })
    expect(m.get('r5')?.blocageDemande).toBe('aucun_valideur')
    expect(h.prisma.demandeValidation.findMany).toHaveBeenCalledTimes(1)
    expect(h.prisma.demandeValidation.findMany).toHaveBeenCalledWith(expect.objectContaining({ where: expect.objectContaining({ organizationId: 'o', type: 'VALIDATION_4_YEUX', statut: 'EN_ATTENTE' }) }))
    expect(h.prisma.orgMembership.findMany).toHaveBeenCalledTimes(1)
  })
  it('un autre RM : demande possible ; auteur exclu ligne par ligne', async () => {
    h.prisma.orgMembership.findMany.mockResolvedValue([
      { userId: 'rssi', role: 'RSSI', scope: 'NODE', organization: { path: '/g/f/' } },
      { userId: 'rm', role: 'RISK_MANAGER', scope: 'SUBTREE', organization: { path: '/g/' } },
    ])
    const m = await qualiteListe({ orgId: 'o', cfg: ACTIF, cibleType: 'ANALYSE', userId: 'rssi', items: [{ id: 'a1' }, { id: 'a2', auteurId: 'rm' }] })
    expect(m.get('a1')?.blocageDemande).toBeNull()
    expect(m.get('a2')?.blocageDemande).toBe('aucun_valideur')
  })
  it('B-K8 : un SUPER_ADMIN d’instance non membre ne compte pas comme valideur (ADMIN seul demandeur → aucun valideur)', async () => {
    h.prisma.orgMembership.findMany.mockResolvedValue([{ userId: 'adm', role: 'ADMIN', scope: 'NODE', organization: { path: '/g/f/' } }])
    h.prisma.user.findMany.mockResolvedValue([{ id: 'sa' }])
    const m = await qualiteListe({ orgId: 'o', cfg: ACTIF, cibleType: 'PROCESSUS', userId: 'adm', items: [{ id: 'p1' }] })
    expect(m.get('p1')?.blocageDemande).toBe('aucun_valideur')
  })
  it('B-K8 : processus critique (quatre yeux exigé) et un seul ADMIN → second_valideur_absent ; processus non critique → demande possible', async () => {
    h.prisma.orgMembership.findMany.mockResolvedValue([
      { userId: 'ana', role: 'ANALYSTE', scope: 'NODE', organization: { path: '/g/f/' } },
      { userId: 'adm', role: 'ADMIN', scope: 'NODE', organization: { path: '/g/f/' } },
    ])
    h.prisma.processus.findMany.mockResolvedValue([
      { id: 'p1', statutQualite: 'BROUILLON', qualiteValideurIds: [], criticiteDora: 'CRITIQUE' },
      { id: 'p2', statutQualite: 'BROUILLON', qualiteValideurIds: [], criticiteDora: null },
    ])
    const m = await qualiteListe({ orgId: 'o', cfg: ACTIF, cibleType: 'PROCESSUS', userId: 'ana', items: [{ id: 'p1' }, { id: 'p2' }] })
    expect(m.get('p1')?.blocageDemande).toBe('second_valideur_absent')
    expect(m.get('p2')?.blocageDemande).toBeNull()
    expect(h.prisma.processus.findMany).toHaveBeenCalledTimes(1)
  })
  it('liste vide : aucune requête', async () => {
    const m = await qualiteListe({ orgId: 'o', cfg: ACTIF, cibleType: 'INCIDENT', userId: 'u', items: [] })
    expect(m.size).toBe(0)
    expect(h.prisma.demandeValidation.findMany).not.toHaveBeenCalled()
  })
})
