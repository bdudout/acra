// validationsAFaire (« Mes actions » et récapitulatif e-mail) : une demande VALIDATION_4_YEUX sur une analyse non
// validable (EN_COURS, REJETE, ARCHIVE) n'est pas décidable (le serveur répondrait ANALYSE_NON_SOUMISE) → jamais listée,
// même règle que GET /api/validations (motifNonDecidable + statut lu par demandesVisibles, KO-O7a).
import { beforeEach, describe, expect, it, vi } from 'vitest'

const h = vi.hoisted(() => {
  const base = { organizationId: 'orgA', statut: 'EN_ATTENTE', libelle: 'L', createdAt: new Date('2026-11-01'), decideLe: null, motifDecision: null, valideurId: null, demandeurId: 'u9' }
  const d = (id: string, cibleId: string) => ({ ...base, id, type: 'VALIDATION_4_YEUX', cibleId, payload: { cibleType: 'ANALYSE', etape: 1 } })
  const demandes = [d('d-soumis', 'aSoumis'), d('d-encours', 'aEnCours'), d('d-rejete', 'aRejete'), d('d-archive', 'aArchive'), d('d-approuve', 'aApprouve'),
    { ...base, id: 'd-tic', type: 'SUPPRESSION_CONTRAT_TIC', cibleId: 'c1', payload: {} }]
  const an = (id: string, statut: string) => ({ id, organizationId: 'orgA', userId: 'u2', statut, deletedAt: null, accesUtilisateurs: [{ userId: 'u1', permission: 'LECTURE' }] })
  const prisma = {
    demandeValidation: { findMany: vi.fn(async () => demandes) },
    risque: { findMany: vi.fn(async () => []) },
    analyse: { findMany: vi.fn(async () => [an('aSoumis', 'SOUMIS'), an('aEnCours', 'EN_COURS'), an('aRejete', 'REJETE'), an('aArchive', 'ARCHIVE'), an('aApprouve', 'APPROUVE')]) },
  }
  return { prisma }
})

vi.mock('@/lib/prisma', () => ({ prisma: h.prisma }))
vi.mock('@/lib/org-config.server', () => ({ getOrgConfig: vi.fn(async () => ({ quatreYeuxNiveau: 'ACTIF', quatreYeuxActions: [] })) }))
vi.mock('@/lib/org-context.server', () => ({ roleSurRessource: vi.fn(async () => 'RISK_MANAGER') }))
vi.mock('@/lib/double-validation.server', () => ({
  peutTrancher: vi.fn(async () => true),
  etatsCiblesQualite: vi.fn(async (_t: string, ids: string[]) => new Map(ids.map(id => [id, { quatreYeuxRequis: true, dejaComptes: [] as string[] }]))),
}))

import { validationsAFaire } from '@/lib/validations-a-faire.server'

beforeEach(() => vi.clearAllMocks())

describe('validationsAFaire — demandes non décidables (statut de l’analyse)', () => {
  it('analyse EN_COURS, REJETE ou ARCHIVE : demande absente ; SOUMIS, APPROUVE et hors analyse : présentes', async () => {
    const ids = (await validationsAFaire('u1', 'RISK_MANAGER', ['orgA'])).map(v => v.id).sort()
    expect(ids).toEqual(['d-approuve', 'd-soumis', 'd-tic'])
  })
  it('analyses lues en une seule requête (statut repris de la lecture de visibilité)', async () => {
    await validationsAFaire('u1', 'RISK_MANAGER', ['orgA'])
    expect(h.prisma.analyse.findMany).toHaveBeenCalledTimes(1)
  })
})
