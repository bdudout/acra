// Lot G2c-2 (D11/D12) : droit de trancher la validation qualité des risques (RM / RSSI, propriétaire de l'analyse exclu)
// et garde-fous d'exécution d'une VALIDATION_4_YEUX (cible RISQUE isolée refusée, analyse non soumise refusée).
import { describe, it, expect, vi, beforeEach } from 'vitest'

vi.mock('@/lib/prisma', () => {
  const prisma: Record<string, unknown> = {
    analyse: { findFirst: vi.fn() },
    risque: { findFirst: vi.fn(), updateMany: vi.fn(async () => ({ count: 1 })) },
    demandeValidation: { findUnique: vi.fn(), updateMany: vi.fn(async () => ({ count: 1 })), create: vi.fn(), count: vi.fn(async () => 0), findMany: vi.fn(async () => []) },
  }
  prisma.$transaction = vi.fn(async (fn: (tx: unknown) => unknown) => fn(prisma))
  return { prisma }
})
vi.mock('@/lib/org-config.server', () => ({ getOrgConfig: vi.fn(async () => ({ quatreYeuxNiveau: 'ACTIF', quatreYeuxActions: [], validationAnalyseSystematique: false })) }))
vi.mock('@/lib/org-context.server', () => ({ roleSurRessource: vi.fn(async () => 'RISK_MANAGER'), getEffectiveRoleForOrg: vi.fn(async () => 'RISK_MANAGER') }))
vi.mock('@/lib/logger', () => ({ auditLog: vi.fn(async () => {}) }))
vi.mock('@/lib/configuration-server', () => ({ getEffectiveScaleConfig: vi.fn(async () => null) }))

import { peutTrancher, trancherDemande } from '@/lib/double-validation.server'
import { prisma } from '@/lib/prisma'
import { getOrgConfig } from '@/lib/org-config.server'

type Mocked = { analyse: { findFirst: ReturnType<typeof vi.fn> }; risque: { findFirst: ReturnType<typeof vi.fn>; updateMany: ReturnType<typeof vi.fn> }; demandeValidation: { findUnique: ReturnType<typeof vi.fn> } }
const db = prisma as unknown as Mocked
const demande = (cibleType: string, cibleId = 'a1') => ({ type: 'VALIDATION_4_YEUX', organizationId: 'orgX', cibleId, payload: { cibleType } })

beforeEach(() => {
  vi.clearAllMocks()
  db.analyse.findFirst.mockResolvedValue({ userId: 'auteur' })
  db.risque.findFirst.mockResolvedValue({ analyse: { userId: 'auteur' } })
})

describe('peutTrancher — risques d’analyse (D11)', () => {
  it('ANALYSE : RM non propriétaire → oui ; RM propriétaire → non ; ADMIN → non', async () => {
    expect(await peutTrancher(demande('ANALYSE'), 'RISK_MANAGER', 'rm')).toBe(true)
    expect(await peutTrancher(demande('ANALYSE'), 'RSSI', 'rssi')).toBe(true)
    expect(await peutTrancher(demande('ANALYSE'), 'RISK_MANAGER', 'auteur')).toBe(false)
    expect(await peutTrancher(demande('ANALYSE'), 'ADMIN', 'admin')).toBe(false)
    expect(db.analyse.findFirst).toHaveBeenCalledWith(expect.objectContaining({ where: { id: 'a1', organizationId: 'orgX' } }))
  })
  it('analyse introuvable dans l’organisation → non', async () => {
    db.analyse.findFirst.mockResolvedValue(null)
    expect(await peutTrancher(demande('ANALYSE'), 'RISK_MANAGER', 'rm')).toBe(false)
  })
  it('signalement d’un RISQUE isolé : RM non propriétaire seulement', async () => {
    const revue = { ...demande('RISQUE', 'r1'), type: 'REVUE_DONNEE' }
    expect(await peutTrancher(revue, 'RISK_MANAGER', 'rm')).toBe(true)
    expect(await peutTrancher(revue, 'RISK_MANAGER', 'auteur')).toBe(false)
    expect(await peutTrancher(revue, 'ANALYSTE', 'x')).toBe(false)
  })
})

describe('peutTrancher — registre des risques (D12)', () => {
  it('RISK_ITEM : RSSI oui, ANALYSTE non, ADMIN non', async () => {
    expect(await peutTrancher(demande('RISK_ITEM', 'ri1'), 'RSSI', 'rssi')).toBe(true)
    expect(await peutTrancher(demande('RISK_ITEM', 'ri1'), 'ANALYSTE', 'an')).toBe(false)
    expect(await peutTrancher(demande('RISK_ITEM', 'ri1'), 'ADMIN', 'ad')).toBe(false)
  })
  it('option adminValideurRisquesActive : l’ADMIN tranche le registre et l’analyse (propriétaire toujours exclu)', async () => {
    vi.mocked(getOrgConfig).mockResolvedValue({ quatreYeuxNiveau: 'ACTIF', quatreYeuxActions: [], validationAnalyseSystematique: false, adminValideurRisquesActive: true } as never)
    expect(await peutTrancher(demande('RISK_ITEM', 'ri1'), 'ADMIN', 'ad')).toBe(true)
    expect(await peutTrancher(demande('ANALYSE'), 'ADMIN', 'ad')).toBe(true)
    expect(await peutTrancher(demande('ANALYSE'), 'ADMIN', 'auteur')).toBe(false)
    expect(await peutTrancher(demande('RISK_ITEM', 'ri1'), 'ANALYSTE', 'an')).toBe(false)
    vi.mocked(getOrgConfig).mockResolvedValue({ quatreYeuxNiveau: 'ACTIF', quatreYeuxActions: [], validationAnalyseSystematique: false } as never)
  })
})

describe('trancherDemande VALIDATION_4_YEUX — garde-fous d’exécution', () => {
  const base = { id: 'd1', organizationId: 'orgX', type: 'VALIDATION_4_YEUX', libelle: 'L', statut: 'EN_ATTENTE', demandeurId: 'auteur' }
  it('ancienne demande d’étape 1 sur un risque isolé → risque_analyse_valide_au_global', async () => {
    db.demandeValidation.findUnique.mockResolvedValue({ ...base, cibleId: 'r1', payload: { cibleType: 'RISQUE', etape: 1 } })
    expect(await trancherDemande({ demandeId: 'd1', userId: 'rm', instanceRole: 'RISK_MANAGER', decision: 'APPROUVER' }))
      .toEqual({ ok: false, status: 409, error: 'risque_analyse_valide_au_global' })
  })
  it('analyse non soumise → ANALYSE_NON_SOUMISE ; analyse gelée (APPROUVE) validable', async () => {
    db.demandeValidation.findUnique.mockResolvedValue({ ...base, cibleId: 'a1', payload: { cibleType: 'ANALYSE', etape: 1 } })
    db.analyse.findFirst.mockImplementation(async (a: { select: Record<string, unknown> }) => a.select.risques
      ? { id: 'a1', nom: 'A', userId: 'auteur', statut: 'EN_COURS', risques: [] } : { userId: 'auteur' })
    expect(await trancherDemande({ demandeId: 'd1', userId: 'rm', instanceRole: 'RISK_MANAGER', decision: 'APPROUVER' }))
      .toEqual({ ok: false, status: 409, error: 'ANALYSE_NON_SOUMISE' })
    db.analyse.findFirst.mockImplementation(async (a: { select: Record<string, unknown> }) => a.select.risques
      ? { id: 'a1', nom: 'A', userId: 'auteur', statut: 'APPROUVE', risques: [{ id: 'r1', statutQualite: 'BROUILLON', qualiteValideurIds: [], gravite: 1, vraisemblance: 1, reporteRegulateur: false }] } : { userId: 'auteur' })
    expect(await trancherDemande({ demandeId: 'd1', userId: 'rm', instanceRole: 'RISK_MANAGER', decision: 'APPROUVER' })).toEqual({ ok: true, statut: 'APPROUVEE' })
    // Verrou optimiste : statut ET cotation lus.
    expect(db.risque.updateMany).toHaveBeenCalledWith(expect.objectContaining({ where: expect.objectContaining({ id: 'r1', statutQualite: 'BROUILLON', gravite: 1, vraisemblance: 1 }) }))
  })
  it('cotation modifiée entre-temps → conflit_concurrent', async () => {
    db.demandeValidation.findUnique.mockResolvedValue({ ...base, cibleId: 'a1', payload: { cibleType: 'ANALYSE', etape: 1 } })
    db.analyse.findFirst.mockImplementation(async (a: { select: Record<string, unknown> }) => a.select.risques
      ? { id: 'a1', nom: 'A', userId: 'auteur', statut: 'SOUMIS', risques: [{ id: 'r1', statutQualite: 'BROUILLON', qualiteValideurIds: [], gravite: 1, vraisemblance: 1, reporteRegulateur: false }] } : { userId: 'auteur' })
    db.risque.updateMany.mockResolvedValueOnce({ count: 0 })
    expect(await trancherDemande({ demandeId: 'd1', userId: 'rm', instanceRole: 'RISK_MANAGER', decision: 'APPROUVER' }))
      .toEqual({ ok: false, status: 409, error: 'conflit_concurrent' })
  })
})

// ─── Arbitrage 1.0.6 (LOT 4) : N1 ≠ N2 côté serveur, option « même personne aux deux niveaux » ───
describe('trancherDemande VALIDATION_4_YEUX — étape 2 par la personne de l’étape 1 (appel direct à l’API)', () => {
  const base = { id: 'd2', organizationId: 'orgX', type: 'VALIDATION_4_YEUX', libelle: 'L', statut: 'EN_ATTENTE', demandeurId: 'auteur' }
  const analyseEtape1ParRm = () => db.analyse.findFirst.mockImplementation(async (a: { select: Record<string, unknown> }) => a.select.risques
    ? { id: 'a1', nom: 'A', userId: 'auteur', statut: 'SOUMIS', risques: [{ id: 'r1', statutQualite: 'VALIDE', qualiteValideurIds: ['rm'], gravite: 4, vraisemblance: 4, reporteRegulateur: false }] } : { userId: 'auteur' })
  beforeEach(() => { db.demandeValidation.findUnique.mockResolvedValue({ ...base, cibleId: 'a1', payload: { cibleType: 'ANALYSE', etape: 2 } }) })
  it('par défaut : 403 valideur_deja_compte, rien n’est écrit, la demande reste en attente', async () => {
    analyseEtape1ParRm()
    expect(await trancherDemande({ demandeId: 'd2', userId: 'rm', instanceRole: 'RISK_MANAGER', decision: 'APPROUVER' }))
      .toEqual({ ok: false, status: 403, error: 'valideur_deja_compte' })
    expect(db.risque.updateMany).not.toHaveBeenCalled()
  })
  it('option memeValideurDeuxNiveauxActive (organisation d’une personne) : l’étape 2 passe', async () => {
    vi.mocked(getOrgConfig).mockResolvedValue({ quatreYeuxNiveau: 'ACTIF', quatreYeuxActions: [], validationAnalyseSystematique: false, memeValideurDeuxNiveauxActive: true } as never)
    analyseEtape1ParRm()
    expect(await trancherDemande({ demandeId: 'd2', userId: 'rm', instanceRole: 'RISK_MANAGER', decision: 'APPROUVER' })).toEqual({ ok: true, statut: 'APPROUVEE' })
    expect(db.risque.updateMany).toHaveBeenCalledWith(expect.objectContaining({ data: expect.objectContaining({ statutQualite: 'VALIDE_4_YEUX', qualiteValideurIds: ['rm', 'rm'] }) }))
    vi.mocked(getOrgConfig).mockResolvedValue({ quatreYeuxNiveau: 'ACTIF', quatreYeuxActions: [], validationAnalyseSystematique: false } as never)
  })
  it('une autre personne valide l’étape 2 sans option : inchangé', async () => {
    analyseEtape1ParRm()
    vi.mocked((await import('@/lib/org-context.server')).getEffectiveRoleForOrg).mockResolvedValue('RSSI')
    expect(await trancherDemande({ demandeId: 'd2', userId: 'rssi', instanceRole: 'RSSI', decision: 'APPROUVER' })).toEqual({ ok: true, statut: 'APPROUVEE' })
  })
})
