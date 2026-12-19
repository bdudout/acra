// Donnée golden (G2d) : au plus une demande EN_ATTENTE par (organisation, type, cible). L'index unique partiel ferme la
// course ; l'insertion se fait en ON CONFLICT DO NOTHING (aucune P2002, la transaction appelante n'est pas avortée) puis
// relit la demande gagnante.
import { describe, it, expect, vi, beforeEach } from 'vitest'

vi.mock('@/lib/prisma', () => {
  const prisma: Record<string, unknown> = {
    incident: { findFirst: vi.fn(), updateMany: vi.fn(async () => ({ count: 1 })) },
    demandeValidation: { findFirst: vi.fn(), create: vi.fn(), createManyAndReturn: vi.fn() },
  }
  prisma.$transaction = vi.fn(async (fn: (tx: unknown) => unknown) => fn(prisma))
  return { prisma }
})
vi.mock('@/lib/org-config.server', () => ({ getOrgConfig: vi.fn() }))
vi.mock('@/lib/org-context.server', () => ({ roleSurRessource: vi.fn() }))
vi.mock('@/lib/logger', () => ({ auditLog: vi.fn(async () => {}) }))
vi.mock('@/lib/configuration-server', () => ({ getEffectiveScaleConfig: vi.fn(async () => null) }))

import { creerDemande, signalerDonnee } from '@/lib/double-validation.server'
import { prisma } from '@/lib/prisma'
import { auditLog } from '@/lib/logger'

type Fn = ReturnType<typeof vi.fn>
const db = prisma as unknown as { incident: { findFirst: Fn; updateMany: Fn }; demandeValidation: { findFirst: Fn; create: Fn; createManyAndReturn: Fn } }
const entree = { organizationId: 'org1', type: 'VALIDATION_4_YEUX' as const, cibleId: 'c1', libelle: 'L', demandeurId: 'u1', demandeurRole: 'ANALYSTE' }

beforeEach(() => { vi.clearAllMocks() })

describe('creerDemande — sans doublon', () => {
  it('insère en ignorant le conflit d’unicité (skipDuplicates), jamais par create', async () => {
    db.demandeValidation.findFirst.mockResolvedValue(null)
    db.demandeValidation.createManyAndReturn.mockResolvedValue([{ id: 'd1', libelle: 'L' }])
    expect(await creerDemande(entree)).toEqual({ demande: { id: 'd1', libelle: 'L' }, existante: false })
    expect(db.demandeValidation.createManyAndReturn).toHaveBeenCalledWith(expect.objectContaining({ skipDuplicates: true }))
    expect(db.demandeValidation.create).not.toHaveBeenCalled()
    expect(auditLog).toHaveBeenCalledTimes(1)
  })
  it('course perdue (insertion ignorée) → renvoie la demande gagnante, existante, sans journal', async () => {
    db.demandeValidation.findFirst.mockResolvedValueOnce(null).mockResolvedValueOnce({ id: 'gagnante', libelle: 'L' })
    db.demandeValidation.createManyAndReturn.mockResolvedValue([])
    expect(await creerDemande(entree)).toEqual({ demande: { id: 'gagnante', libelle: 'L' }, existante: true })
    expect(db.demandeValidation.findFirst).toHaveBeenLastCalledWith(expect.objectContaining({ where: { organizationId: 'org1', type: 'VALIDATION_4_YEUX', cibleId: 'c1', statut: 'EN_ATTENTE' } }))
    expect(auditLog).not.toHaveBeenCalled()
  })
})

describe('signalerDonnee — sans doublon', () => {
  const signal = { organizationId: 'org1', cibleId: 'i1', payload: { cibleType: 'INCIDENT', motif: 'INEXACTE' }, demandeurId: 'u1', demandeurRole: 'ANALYSTE' }
  beforeEach(() => {
    db.incident.findFirst.mockResolvedValue({ id: 'i1', intitule: 'Incident', statutQualite: 'VALIDE', qualiteValideurIds: [], declarantId: null, doraClasseMajeurLe: null })
  })
  it('course perdue → demande gagnante renvoyée, drapeau non réécrit, pas de journal', async () => {
    db.demandeValidation.findFirst.mockResolvedValueOnce(null).mockResolvedValueOnce({ id: 'gagnante' })
    db.demandeValidation.createManyAndReturn.mockResolvedValue([])
    const r = await signalerDonnee(signal)
    expect(r).toEqual({ ok: true, demande: { id: 'gagnante' }, existante: true })
    expect(db.incident.updateMany).not.toHaveBeenCalled()
    expect(auditLog).not.toHaveBeenCalled()
  })
  it('insertion réussie → drapeau « contestée » posé', async () => {
    db.demandeValidation.findFirst.mockResolvedValue(null)
    db.demandeValidation.createManyAndReturn.mockResolvedValue([{ id: 'd2' }])
    const r = await signalerDonnee(signal)
    expect(r).toEqual({ ok: true, demande: { id: 'd2' }, existante: false })
    expect(db.incident.updateMany).toHaveBeenCalledWith(expect.objectContaining({ data: { contestee: true } }))
  })
})
