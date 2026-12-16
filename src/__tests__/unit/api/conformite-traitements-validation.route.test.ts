/**
 * Recette 2026-12-16, C-5 : un traitement d'écart « Dérogation » ou « Acceptation » n'est plus actif d'office.
 *  • DEROGATION → crée une VRAIE demande de dérogation (workflow configuré, registre /derogations), échéance
 *    obligatoire sous le plafond ; le traitement est lié (derogationId) et EN_ATTENTE_VALIDATION.
 *  • ACCEPTATION_RISQUE avec le quatre yeux actif → demande de double validation, traitement EN_ATTENTE_VALIDATION.
 *  • PATCH ne permet pas de forcer le statut ACTIVE ; GET dérive le statut d'une dérogation liée.
 * Également : POST /api/derogations garde l'échéance demandée (dureeJours) pour la proposer au valideur.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest'

const ctx = vi.hoisted(() => ({ role: 'CONFORMITE', cfg: {} as Record<string, unknown> }))
vi.mock('next-auth', () => ({ getServerSession: vi.fn(async () => ({ user: { id: 'u1', role: ctx.role } })) }))
vi.mock('@/lib/auth', () => ({ authOptions: {} }))
const db = vi.hoisted(() => {
  const d = {
    derogation: { create: vi.fn() },
    conformiteTraitement: { create: vi.fn(), findMany: vi.fn(), findFirst: vi.fn(), update: vi.fn() },
    $transaction: vi.fn(),
  }
  d.$transaction.mockImplementation(async (fn: (tx: unknown) => unknown) => fn(d))
  return d
})
const creerDemande = vi.hoisted(() => vi.fn())
vi.mock('@/lib/prisma', () => ({ prisma: db }))
vi.mock('@/lib/double-validation.server', () => ({ creerDemande, journaliserDemande: vi.fn() }))
vi.mock('@/lib/org-context.server', () => ({
  getAnalyseScope: vi.fn(async () => ({ role: ctx.role, activeOrgId: 'org1', scope: { isSuperAdmin: false, visibleOrgIds: ['org1'] } })),
  roleSurRessource: vi.fn(async () => ctx.role),
  getEffectiveRoleForOrg: vi.fn(async () => ctx.role),
}))
vi.mock('@/lib/org-config.server', () => ({ getOrgConfig: vi.fn(async () => ctx.cfg), optionsStructure: vi.fn(async () => ({})) }))
vi.mock('@/lib/logger', () => ({ auditLog: vi.fn(), getClientIp: vi.fn(() => '') }))

import { GET, POST } from '@/app/api/organizations/[orgId]/conformite/traitements/route'
import { PATCH } from '@/app/api/organizations/[orgId]/conformite/traitements/[id]/route'
import { POST as postDerogation } from '@/app/api/derogations/route'

const req = (body: unknown = {}, url = 'http://x/') => ({ json: async () => body, headers: new Headers(), nextUrl: new URL(url), url }) as never
const route = (p: Record<string, string> = {}) => ({ params: Promise.resolve({ orgId: 'org1', ...p }) }) as never
const jours = (n: number) => new Date(Date.now() + n * 86_400_000).toISOString().slice(0, 10)
const corpsDerog = { referentiel: 'ISO27001', entite: '', type: 'DEROGATION', intitule: 'Dérogation 5.15', refs: ['5.15'], description: 'Contrainte éditeur', mesuresCompensatoires: 'Revue mensuelle', echeance: jours(90) }

beforeEach(() => {
  vi.clearAllMocks()
  ctx.role = 'CONFORMITE'
  ctx.cfg = { derogationsActive: true, derogationWorkflow: 'RSSI_METIER', derogationDureeMaxJours: 365, derogationDureeDefautJours: 180, quatreYeuxNiveau: 'ACTIF', quatreYeuxActions: [] }
  db.derogation.create.mockImplementation(async (a: { data: Record<string, unknown> }) => ({ id: 'dg1', ...a.data }))
  db.conformiteTraitement.create.mockImplementation(async (a: { data: Record<string, unknown> }) => ({ id: 't1', ...a.data }))
  creerDemande.mockResolvedValue({ demande: { id: 'dv1', libelle: 'x' }, existante: false })
})

describe('POST traitements — DEROGATION : vraie demande de dérogation', () => {
  it('crée une Derogation DEMANDEE (échéance proposée) et un traitement lié en attente de validation', async () => {
    const res = await POST(req(corpsDerog), route())
    expect(res.status).toBe(201)
    const dg = db.derogation.create.mock.calls[0][0].data
    expect(dg).toMatchObject({ organizationId: 'org1', analyseId: null, portee: 'CONTROLE', referentiel: 'ISO27001', ref: '5.15', statut: 'DEMANDEE', motif: 'Contrainte éditeur', mesuresCompensatoires: 'Revue mensuelle', demandeurId: 'u1' })
    expect((dg.dateFin as Date).toISOString().slice(0, 10)).toBe(jours(90))
    expect(dg.dateDebut).toBeUndefined()
    expect(db.conformiteTraitement.create.mock.calls[0][0].data).toMatchObject({ type: 'DEROGATION', statut: 'EN_ATTENTE_VALIDATION', derogationId: 'dg1' })
  })
  it('échéance obligatoire et plafonnée ; justification et mesures compensatoires requises ; une seule exigence', async () => {
    const { echeance: _e, ...sansEcheance } = corpsDerog
    void _e
    expect((await POST(req(sansEcheance), route())).status).toBe(400)
    expect((await POST(req({ ...corpsDerog, echeance: jours(400) }), route())).status).toBe(400)
    expect((await POST(req({ ...corpsDerog, mesuresCompensatoires: '' }), route())).status).toBe(400)
    expect((await POST(req({ ...corpsDerog, refs: ['5.15', '5.16'] }), route())).status).toBe(400)
    expect(db.derogation.create).not.toHaveBeenCalled()
    expect(db.conformiteTraitement.create).not.toHaveBeenCalled()
  })
  it('module dérogations désactivé : 403', async () => {
    ctx.cfg = { ...ctx.cfg, derogationsActive: false }
    expect((await POST(req(corpsDerog), route())).status).toBe(403)
  })
})

describe('POST traitements — ACCEPTATION_RISQUE et quatre yeux', () => {
  const corpsAcc = { referentiel: 'ISO27001', entite: '', type: 'ACCEPTATION_RISQUE', intitule: 'Acceptation 5.15', refs: ['5.15'] }
  it('quatre yeux ACTIF : traitement en attente + demande de double validation', async () => {
    expect((await POST(req(corpsAcc), route())).status).toBe(201)
    expect(db.conformiteTraitement.create.mock.calls[0][0].data.statut).toBe('EN_ATTENTE_VALIDATION')
    expect(creerDemande.mock.calls[0][0]).toMatchObject({ organizationId: 'org1', type: 'ACCEPTATION_ECART_CONFORMITE', cibleId: 't1', demandeurId: 'u1' })
  })
  it('quatre yeux DESACTIVE : active d’emblée, sans demande (comportement inchangé)', async () => {
    ctx.cfg = { ...ctx.cfg, quatreYeuxNiveau: 'DESACTIVE' }
    expect((await POST(req(corpsAcc), route())).status).toBe(201)
    expect(db.conformiteTraitement.create.mock.calls[0][0].data.statut).toBe('ACTIVE')
    expect(creerDemande).not.toHaveBeenCalled()
  })
})

describe('PATCH / GET traitements', () => {
  it('PATCH ne force pas ACTIVE sur une acceptation en attente (400), ni le statut d’une dérogation liée', async () => {
    db.conformiteTraitement.findFirst.mockResolvedValueOnce({ id: 't1', refs: ['5.15'], type: 'ACCEPTATION_RISQUE', statut: 'EN_ATTENTE_VALIDATION', derogationId: null })
    expect((await PATCH(req({ statut: 'ACTIVE' }), route({ id: 't1' }))).status).toBe(400)
    db.conformiteTraitement.findFirst.mockResolvedValueOnce({ id: 't2', refs: ['5.15'], type: 'DEROGATION', statut: 'EN_ATTENTE_VALIDATION', derogationId: 'dg1' })
    expect((await PATCH(req({ statut: 'CLOTURE' }), route({ id: 't2' }))).status).toBe(400)
    db.conformiteTraitement.findFirst.mockResolvedValueOnce({ id: 't2', refs: ['5.15'], type: 'DEROGATION', statut: 'EN_ATTENTE_VALIDATION', derogationId: 'dg1' })
    expect((await PATCH(req({ addRef: '5.16' }), route({ id: 't2' }))).status).toBe(400)
    expect(db.conformiteTraitement.update).not.toHaveBeenCalled()
  })
  it('GET : statut dérivé de la dérogation liée ; traitement antérieur inchangé', async () => {
    db.conformiteTraitement.findMany.mockResolvedValue([
      { id: 't1', type: 'DEROGATION', statut: 'EN_ATTENTE_VALIDATION', derogationId: 'dg1', derogation: { statut: 'ACTIVE', dateFin: new Date(Date.now() + 86_400_000) } },
      { id: 't0', type: 'DEROGATION', statut: 'ACTIVE', derogationId: null, derogation: null },
    ])
    const j = await (await GET(req({}, 'http://x/?referentiel=ISO27001'), route())).json()
    expect(j.traitements.map((x: { statut: string }) => x.statut)).toEqual(['ACTIVE', 'ACTIVE'])
    expect(j.traitements[0].derogation).toBeUndefined()
    expect(j.traitements[0].derogationStatut).toBe('ACTIVE')
  })
})

describe('POST /api/derogations — échéance demandée proposée au valideur', () => {
  it('workflow avec revue : dateFin = échéance demandée (dureeJours plafonnée), sans date de début', async () => {
    ctx.role = 'METIER'
    const res = await postDerogation(req({ portee: 'CONTROLE', referentiel: 'ISO27001', ref: '5.15', intitule: 'i', motif: 'm', mesuresCompensatoires: 'mc', dureeJours: 60 }), route())
    expect(res.status).toBe(201)
    const data = db.derogation.create.mock.calls[0][0].data
    expect(data.statut).toBe('DEMANDEE')
    expect((data.dateFin as Date).toISOString().slice(0, 10)).toBe(jours(60))
    expect(data.dateDebut).toBeUndefined()
  })
})
