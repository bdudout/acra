// D14f — option « bloquer l'approbation d'une analyse tant que la validation globale RM / RSSI n'est pas faite »
// (désactivée par défaut) ; code d'erreur stable `validation_globale_requise`.
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { OPTIONS_GOLDEN_DEFAUT } from '@/lib/options-golden'

const m = vi.hoisted(() => ({ cfg: vi.fn(), demande: vi.fn() }))
vi.mock('@/lib/org-config.server', () => ({ optionsStructure: vi.fn(async () => ({ petiteStructure: false })), getOrgConfig: m.cfg }))
vi.mock('@/lib/double-validation.server', () => ({ creerDemande: vi.fn(), journaliserDemande: vi.fn() }))
vi.mock('@/lib/configuration-server', () => ({ getEffectiveScaleConfig: vi.fn(async () => null) }))
vi.mock('next-auth', () => ({ getServerSession: vi.fn(async () => ({ user: { id: 'approbateur', role: 'ANALYSTE' } })) }))
vi.mock('@/lib/auth', () => ({ authOptions: {} }))
vi.mock('@/lib/prisma', () => {
  const prisma: Record<string, unknown> = {
    analyse: { findFirst: vi.fn(), update: vi.fn(), findUniqueOrThrow: vi.fn() }, risque: { findMany: vi.fn(async () => []) },
    demandeValidation: { findFirst: m.demande }, $queryRaw: vi.fn(async () => []),
  }
  prisma.$transaction = vi.fn(async (fn: (tx: unknown) => unknown) => fn(prisma))
  return { prisma }
})
vi.mock('@/lib/org-context.server', () => ({
  analyseAccessWhere: vi.fn(async () => ({})), countOrgMembers: vi.fn(async () => 3), getEffectiveRoleForOrg: vi.fn(async () => 'RISK_MANAGER'),
}))
vi.mock('@/lib/logger', () => ({ auditLog: vi.fn(async () => {}), getClientIp: vi.fn(() => '') }))

import { POST } from '@/app/api/analyses/[id]/approbation/route'
import { prisma } from '@/lib/prisma'

const req = (body: unknown) => ({ json: async () => body }) as never
const params = { params: Promise.resolve({ id: 'a1' }) }
const SOUMIS_LE = new Date('2026-11-10T08:00:00Z')

beforeEach(() => {
  vi.clearAllMocks()
  vi.mocked(prisma.analyse.findFirst).mockResolvedValue({ id: 'a1', nom: 'A', statut: 'SOUMIS', userId: 'auteur', organizationId: 'orgX', deletedAt: null, accesUtilisateurs: [], soumisLe: SOUMIS_LE } as never)
  vi.mocked(prisma.analyse.update).mockResolvedValue({ id: 'a1', statut: 'APPROUVE' } as never)
  m.cfg.mockResolvedValue({ optionsGolden: { ...OPTIONS_GOLDEN_DEFAUT, approbationApresValidationGlobale: true } })
})

describe('APPROUVER — D14f', () => {
  // Demandes de validation globale de l'analyse, filtrées comme le ferait la base (comportement, pas forme du where).
  const demandes = (liste: { statut: string; createdAt: Date; decideLe?: Date | null }[]) => m.demande.mockImplementation(async (a: { where: Record<string, unknown> }) => {
    const w = a.where as { cibleId?: string; statut?: string; createdAt?: { gte: Date }; OR?: { createdAt?: { gte: Date }; decideLe?: { gte: Date } }[] }
    if (w.cibleId !== 'a1') return null
    const ok = liste.filter(d => (!w.statut || d.statut === w.statut) && (!w.createdAt || d.createdAt >= w.createdAt.gte) && (!w.OR || w.OR.some(c =>
      (c.createdAt && d.createdAt >= c.createdAt.gte) || (c.decideLe && d.decideLe && d.decideLe >= c.decideLe.gte))))
    return ok.sort((x, y) => +y.createdAt - +x.createdAt)[0] ?? null
  })
  const AVANT = new Date('2026-11-01T08:00:00Z')
  const APRES = new Date('2026-11-12T08:00:00Z')

  it('option active, validation globale en attente → 409 validation_globale_requise, rien n\'est écrit', async () => {
    demandes([{ statut: 'EN_ATTENTE', createdAt: APRES }])
    const res = await POST(req({ action: 'APPROUVER' }), params)
    expect(res.status).toBe(409)
    expect(await res.json()).toEqual({ error: 'validation_globale_requise' })
    expect(prisma.analyse.update).not.toHaveBeenCalled()
  })
  it('soumettre → rejeter → resoumettre (demande EN_ATTENTE reprise, créée AVANT la nouvelle soumission) → approuver = 409', async () => {
    demandes([{ statut: 'EN_ATTENTE', createdAt: AVANT }])
    expect((await POST(req({ action: 'APPROUVER' }), params)).status).toBe(409)
  })
  it('validation rejetée depuis la soumission → 409 ; approuvée (décidée) depuis la soumission → 200', async () => {
    demandes([{ statut: 'REJETEE', createdAt: AVANT, decideLe: APRES }])
    expect((await POST(req({ action: 'APPROUVER' }), params)).status).toBe(409)
    demandes([{ statut: 'APPROUVEE', createdAt: AVANT, decideLe: APRES }])
    expect((await POST(req({ action: 'APPROUVER' }), params)).status).toBe(200)
  })
  it('aucune demande (validation non requise) ou seulement d\'anciens cycles tranchés → 200', async () => {
    demandes([])
    expect((await POST(req({ action: 'APPROUVER' }), params)).status).toBe(200)
    demandes([{ statut: 'REJETEE', createdAt: AVANT, decideLe: AVANT }])
    expect((await POST(req({ action: 'APPROUVER' }), params)).status).toBe(200)
  })
  it('autre analyse : sa demande en attente ne bloque pas celle-ci', async () => {
    m.demande.mockImplementation(async (a: { where: { cibleId?: string } }) => (a.where.cibleId === 'autre' ? { statut: 'EN_ATTENTE' } : null))
    expect((await POST(req({ action: 'APPROUVER' }), params)).status).toBe(200)
  })
  it('option désactivée (défaut) : aucune lecture des demandes, approbation possible', async () => {
    m.cfg.mockResolvedValue({ optionsGolden: OPTIONS_GOLDEN_DEFAUT })
    demandes([{ statut: 'EN_ATTENTE', createdAt: APRES }])
    expect((await POST(req({ action: 'APPROUVER' }), params)).status).toBe(200)
    expect(m.demande).not.toHaveBeenCalled()
  })
})
