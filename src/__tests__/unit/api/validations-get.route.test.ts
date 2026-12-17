// Lot G2c-3 (relecture) : GET /api/validations ne montre une demande qualité portant sur une analyse (ou un de ses
// risques) qu'à qui peut voir cette analyse (canViewAnalyse, rôle effectif dans l'org) ou à son demandeur.
import { beforeEach, describe, expect, it, vi } from 'vitest'

const h = vi.hoisted(() => {
  const base = { organizationId: 'orgA', statut: 'EN_ATTENTE', libelle: 'L', createdAt: new Date('2026-11-01'), decideLe: null, motifDecision: null, valideurId: null, demandeurId: 'u9' }
  const demandes = [
    { ...base, id: 'd1', type: 'VALIDATION_4_YEUX', cibleId: 'aVisible', payload: { cibleType: 'ANALYSE', etape: 1 } },
    { ...base, id: 'd2', type: 'VALIDATION_4_YEUX', cibleId: 'aCachee', payload: { cibleType: 'ANALYSE', etape: 1 } },
    { ...base, id: 'd3', type: 'REVUE_DONNEE', cibleId: 'rCache', payload: { cibleType: 'RISQUE', motif: 'AUTRE' } },
    { ...base, id: 'd4', type: 'REVUE_DONNEE', cibleId: 'rCache', payload: { cibleType: 'RISQUE', motif: 'DOUBLON' }, demandeurId: 'u1' },
    { ...base, id: 'd5', type: 'SUPPRESSION_CONTRAT_TIC', cibleId: 'c1', payload: {} },
    { ...base, id: 'd6', type: 'VALIDATION_4_YEUX', cibleId: 'i1', payload: { cibleType: 'INCIDENT', etape: 1 } },
    { ...base, id: 'd7', type: 'VALIDATION_4_YEUX', cibleId: 'aDisparue', payload: { cibleType: 'ANALYSE', etape: 1 } },
  ]
  const prisma = {
    demandeValidation: { findMany: vi.fn(async () => demandes) },
    user: { findMany: vi.fn(async () => []) },
    risque: { findMany: vi.fn(async () => [{ id: 'rCache', analyseId: 'aCachee' }]) },
    analyse: { findMany: vi.fn(async () => [
      { id: 'aVisible', organizationId: 'orgA', userId: 'u1', statut: 'SOUMIS', accesUtilisateurs: [] },
      { id: 'aCachee', organizationId: 'orgA', userId: 'u2', statut: 'EN_COURS', accesUtilisateurs: [] },
    ]) },
  }
  const getOrgConfig = vi.fn(async () => ({ quatreYeuxNiveau: 'DESACTIVE', quatreYeuxActions: [] as string[] }))
  // Périmètre réel par objet (B-K6) : par défaut, quatre yeux requis si l'action est couverte, aucun valideur compté.
  const etatsCiblesQualite = vi.fn(async (_t: string, ids: string[], _o: string, cfg: { quatreYeuxNiveau: string; quatreYeuxActions: string[] }) =>
    new Map(ids.map(id => [id, { quatreYeuxRequis: cfg.quatreYeuxNiveau === 'ACTIF' || (cfg.quatreYeuxNiveau === 'LIMITE' && cfg.quatreYeuxActions.includes('INCIDENT') && id === 'i1'), dejaComptes: [] as string[] }])))
  return { prisma, getOrgConfig, etatsCiblesQualite }
})

vi.mock('next-auth', () => ({ getServerSession: vi.fn(async () => ({ user: { id: 'u1', role: 'ANALYSTE' } })) }))
vi.mock('@/lib/auth', () => ({ authOptions: {} }))
vi.mock('@/lib/prisma', () => ({ prisma: h.prisma }))
vi.mock('@/lib/org-config.server', () => ({ getOrgConfig: h.getOrgConfig }))
vi.mock('@/lib/org-context.server', () => ({
  getAnalyseScope: vi.fn(async () => ({ scope: { visibleOrgIds: ['orgA'], isSuperAdmin: false } })),
  roleSurRessource: vi.fn(async () => 'ANALYSTE'),
}))
// Ce test porte sur la visibilité des ANALYSES (demandesVisibles) ; le droit de trancher (SEC-5) a son propre test.
vi.mock('@/lib/double-validation.server', () => ({ peutTrancher: vi.fn(async () => false), peutTrancherLot: vi.fn(async (ds: unknown[]) => ds.map(() => true)), etatsCiblesQualite: h.etatsCiblesQualite }))

import { GET } from '@/app/api/validations/route'

beforeEach(() => vi.clearAllMocks())

describe('GET /api/validations — demandes qualité sur une analyse', () => {
  it('masque les demandes sur une analyse invisible (ou ses risques), sauf pour leur demandeur', async () => {
    const res = await GET()
    expect(res.status).toBe(200)
    const ids = (await res.json()).demandes.map((d: { id: string }) => d.id)
    expect(ids).toEqual(['d1', 'd4', 'd5', 'd6'])
    // Analyses concernées chargées en une seule requête.
    expect(h.prisma.analyse.findMany).toHaveBeenCalledTimes(1)
    expect(h.prisma.analyse.findMany).toHaveBeenCalledWith(expect.objectContaining({ where: { id: { in: expect.arrayContaining(['aVisible', 'aCachee', 'aDisparue']) } } }))
  })
})

describe('GET /api/validations — étapes calculées et périmètre du quatre yeux (audit UX B1)', () => {
  it('quatre yeux désactivé : 1 étape, quatreYeux=false ; configuration lue une fois par organisation', async () => {
    const lignes = (await (await GET()).json()).demandes as { id: string; etape: number | null; etapes: number | null; quatreYeux: boolean | null }[]
    expect(lignes.find(l => l.id === 'd6')).toMatchObject({ etape: 1, etapes: 1, quatreYeux: false })
    expect(lignes.find(l => l.id === 'd5')).toMatchObject({ etapes: null, quatreYeux: null })
    expect(h.getOrgConfig).toHaveBeenCalledTimes(1)
  })
  it('quatre yeux limité aux incidents : incident en 2 étapes, analyse hors périmètre', async () => {
    h.getOrgConfig.mockResolvedValueOnce({ quatreYeuxNiveau: 'LIMITE', quatreYeuxActions: ['INCIDENT'] })
    const lignes = (await (await GET()).json()).demandes as { id: string; etapes: number | null; quatreYeux: boolean | null }[]
    expect(lignes.find(l => l.id === 'd6')).toMatchObject({ etapes: 2, quatreYeux: true })
    expect(lignes.find(l => l.id === 'd1')).toMatchObject({ etapes: 1, quatreYeux: false })
  })
})

describe('GET /api/validations — recette 2026-12-16 B-K6 / D-6', () => {
  it('objet couvert mais quatre yeux NON exigé pour lui (risque dans l’appétit) : 1 étape, pas « Étape 1/2 »', async () => {
    h.getOrgConfig.mockResolvedValueOnce({ quatreYeuxNiveau: 'LIMITE', quatreYeuxActions: ['INCIDENT'] })
    h.etatsCiblesQualite.mockImplementation(async (_t: string, ids: string[]) => new Map(ids.map(id => [id, { quatreYeuxRequis: false, dejaComptes: [] }])))
    const lignes = (await (await GET()).json()).demandes as { id: string; etapes: number | null; quatreYeux: boolean | null }[]
    expect(lignes.find(l => l.id === 'd6')).toMatchObject({ etapes: 1, quatreYeux: true })
  })
  it('valideur de l’étape 1 sur l’étape 2 : « Approuver » non proposé, motif valideur_deja_compte, non compté « en attente »', async () => {
    h.getOrgConfig.mockResolvedValueOnce({ quatreYeuxNiveau: 'ACTIF', quatreYeuxActions: [] })
    h.etatsCiblesQualite.mockImplementation(async (_t: string, ids: string[]) => new Map(ids.map(id => [id, { quatreYeuxRequis: true, dejaComptes: id === 'i1' ? ['u1'] : [] }])))
    const json = await (await GET()).json()
    const d6 = (json.demandes as { id: string; peutDecider: boolean; motifNonDecidable: string | null }[]).find(l => l.id === 'd6')
    expect(d6).toMatchObject({ peutDecider: false, motifNonDecidable: 'valideur_deja_compte' })
    expect((json.demandes as { id: string; peutDecider: boolean }[]).find(l => l.id === 'd1')?.peutDecider).toBe(true)
  })
})

describe('GET /api/validations — recette 2026-12-16 KO-O7a : analyse non validable', () => {
  it.each([
    ['EN_COURS', false, 'ANALYSE_NON_SOUMISE'],
    ['SOUMIS', true, null],
    ['APPROUVE', true, null],
    ['TERMINE', true, null],
    ['REJETE', false, 'ANALYSE_NON_SOUMISE'],
    ['ARCHIVE', false, 'ANALYSE_NON_SOUMISE'],
  ])('analyse %s : peutDecider=%s, motif %s', async (statut, peut, motif) => {
    h.etatsCiblesQualite.mockImplementation(async (_t: string, ids: string[]) => new Map(ids.map(id => [id, { quatreYeuxRequis: false, dejaComptes: [] }])))
    h.prisma.analyse.findMany.mockImplementation(async () => [
      { id: 'aVisible', organizationId: 'orgA', userId: 'u1', statut, accesUtilisateurs: [] },
      { id: 'aCachee', organizationId: 'orgA', userId: 'u2', statut: 'EN_COURS', accesUtilisateurs: [] },
    ])
    const json = await (await GET()).json()
    const lignes = json.demandes as { id: string; peutDecider: boolean; motifNonDecidable: string | null }[]
    expect(lignes.find(l => l.id === 'd1')).toMatchObject({ peutDecider: peut, motifNonDecidable: motif })
    // Une demande hors analyse (incident) n'est pas touchée.
    expect(lignes.find(l => l.id === 'd6')).toMatchObject({ peutDecider: true, motifNonDecidable: null })
    expect(json.enAttente).toBe(lignes.filter(l => l.peutDecider).length)
  })
})

// Limites connues 1.0.6 : « Mes actions » et /validations comptent pareil — une REVUE_DONNEE sur une analyse non
// validable n'est pas proposée à la décision (même règle que VALIDATION_4_YEUX).
describe('GET /api/validations — REVUE_DONNEE sur une analyse non validable', () => {
  it.each([
    ['EN_COURS', false, 'ANALYSE_NON_SOUMISE'],
    ['SOUMIS', true, null],
    ['APPROUVE', true, null],
    ['REJETE', false, 'ANALYSE_NON_SOUMISE'],
    ['ARCHIVE', false, 'ANALYSE_NON_SOUMISE'],
  ])('analyse %s : peutDecider=%s, motif %s', async (statut, peut, motif) => {
    const base = { organizationId: 'orgA', statut: 'EN_ATTENTE', libelle: 'L', createdAt: new Date('2026-11-01'), decideLe: null, motifDecision: null, valideurId: null, demandeurId: 'u9' }
    h.prisma.demandeValidation.findMany.mockImplementationOnce(async () => [
      { ...base, id: 'rv', type: 'REVUE_DONNEE', cibleId: 'aVisible', payload: { cibleType: 'ANALYSE', motif: 'AUTRE' } },
      { ...base, id: 'd6', type: 'VALIDATION_4_YEUX', cibleId: 'i1', payload: { cibleType: 'INCIDENT', etape: 1 } },
    ] as never)
    h.prisma.analyse.findMany.mockImplementation(async () => [{ id: 'aVisible', organizationId: 'orgA', userId: 'u1', statut, accesUtilisateurs: [] }] as never)
    const json = await (await GET()).json()
    const lignes = json.demandes as { id: string; peutDecider: boolean; motifNonDecidable: string | null }[]
    expect(lignes.find(l => l.id === 'rv')).toMatchObject({ peutDecider: peut, motifNonDecidable: motif })
    expect(json.enAttente).toBe(lignes.filter(l => l.peutDecider).length)
  })
})
