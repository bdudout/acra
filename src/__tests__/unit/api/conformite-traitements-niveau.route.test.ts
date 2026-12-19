/**
 * Rejeu recette 2026-12-16, C-5 (KO 6-a) : en `conformiteNiveau = ANALYSE`, l'écran de conformité organisationnelle
 * est fermé ; l'API des traitements d'écart doit refuser la création ET la modification (409, code traduit
 * `conformite_org_indisponible`). Les niveaux ORGANISATION et ENTITE restent autorisés.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { traitementsConformiteIndisponibles } from '@/lib/conformite-traitement'
import { API_ERROR_CODES } from '@/lib/api-error'

const ctx = vi.hoisted(() => ({ cfg: {} as Record<string, unknown> }))
vi.mock('next-auth', () => ({ getServerSession: vi.fn(async () => ({ user: { id: 'u1', role: 'CONFORMITE' } })) }))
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
vi.mock('@/lib/prisma', () => ({ prisma: db }))
vi.mock('@/lib/double-validation.server', () => ({ creerDemande: vi.fn(), journaliserDemande: vi.fn() }))
vi.mock('@/lib/org-context.server', () => ({
  getAnalyseScope: vi.fn(async () => ({ role: 'CONFORMITE', activeOrgId: 'org1', scope: { isSuperAdmin: false, visibleOrgIds: ['org1'] } })),
  roleSurRessource: vi.fn(async () => 'CONFORMITE'),
  getEffectiveRoleForOrg: vi.fn(async () => 'CONFORMITE'),
}))
vi.mock('@/lib/org-config.server', () => ({ getOrgConfig: vi.fn(async () => ctx.cfg), optionsStructure: vi.fn(async () => ({})) }))
vi.mock('@/lib/logger', () => ({ auditLog: vi.fn(), getClientIp: vi.fn(() => '') }))

import { POST } from '@/app/api/organizations/[orgId]/conformite/traitements/route'
import { PATCH } from '@/app/api/organizations/[orgId]/conformite/traitements/[id]/route'

const req = (body: unknown = {}) => ({ json: async () => body, headers: new Headers(), nextUrl: new URL('http://x/'), url: 'http://x/' }) as never
const route = (p: Record<string, string> = {}) => ({ params: Promise.resolve({ orgId: 'org1', ...p }) }) as never
const jours = (n: number) => new Date(Date.now() + n * 86_400_000).toISOString().slice(0, 10)
const corpsDerog = { referentiel: 'ISO27001', entite: '', type: 'DEROGATION', intitule: 'Dérogation 5.18', refs: ['5.18'], description: 'Contrainte', mesuresCompensatoires: 'Revue', echeance: jours(90) }
const corpsPlan = { referentiel: 'ISO27001', entite: '', type: 'PLAN_ACTION', intitule: 'Plan 5.18', refs: ['5.18'] }

beforeEach(() => {
  vi.clearAllMocks()
  ctx.cfg = { conformiteActive: true, conformiteNiveau: 'ANALYSE', derogationsActive: true, derogationWorkflow: 'RSSI', derogationDureeMaxJours: 365, quatreYeuxNiveau: 'INACTIF', quatreYeuxActions: [] }
  db.derogation.create.mockImplementation(async (a: { data: Record<string, unknown> }) => ({ id: 'dg1', ...a.data }))
  db.conformiteTraitement.create.mockImplementation(async (a: { data: Record<string, unknown> }) => ({ id: 't1', ...a.data }))
  db.conformiteTraitement.findFirst.mockResolvedValue({ id: 't1', refs: ['5.18'], type: 'PLAN_ACTION', statut: 'EN_COURS', derogationId: null })
  db.conformiteTraitement.update.mockImplementation(async (a: { data: Record<string, unknown> }) => ({ id: 't1', ...a.data }))
})

describe('traitementsConformiteIndisponibles (pur)', () => {
  it('refuse au niveau ANALYSE et quand la conformité est désactivée ; autorise ORGANISATION et ENTITE', () => {
    expect(traitementsConformiteIndisponibles({ conformiteActive: true, conformiteNiveau: 'ANALYSE' })).toBe('conformite_org_indisponible')
    expect(traitementsConformiteIndisponibles({ conformiteActive: false, conformiteNiveau: 'ORGANISATION' })).toBe('conformite_org_indisponible')
    expect(traitementsConformiteIndisponibles({ conformiteActive: true, conformiteNiveau: 'ORGANISATION' })).toBeNull()
    expect(traitementsConformiteIndisponibles({ conformiteActive: true, conformiteNiveau: 'ENTITE' })).toBeNull()
  })
  it('le code est traduit par t.apiErrors', () => {
    expect(API_ERROR_CODES).toContain('conformite_org_indisponible')
  })
})

describe('POST traitements — niveau ANALYSE', () => {
  it('refuse une dérogation (409) sans rien écrire', async () => {
    const res = await POST(req(corpsDerog), route())
    expect(res.status).toBe(409)
    expect((await res.json()).error).toBe('conformite_org_indisponible')
    expect(db.derogation.create).not.toHaveBeenCalled()
    expect(db.conformiteTraitement.create).not.toHaveBeenCalled()
  })
  it('refuse aussi un plan d\'action', async () => {
    expect((await POST(req(corpsPlan), route())).status).toBe(409)
    expect(db.conformiteTraitement.create).not.toHaveBeenCalled()
  })
  it.each(['ORGANISATION', 'ENTITE'])('niveau %s : création autorisée (201)', async niveau => {
    ctx.cfg.conformiteNiveau = niveau
    expect((await POST(req(corpsPlan), route())).status).toBe(201)
  })
})

describe('PATCH traitement — niveau ANALYSE', () => {
  it('refuse la modification (409) sans rien écrire', async () => {
    const res = await PATCH(req({ intitule: 'Nouveau' }), route({ id: 't1' }))
    expect(res.status).toBe(409)
    expect((await res.json()).error).toBe('conformite_org_indisponible')
    expect(db.conformiteTraitement.update).not.toHaveBeenCalled()
  })
  it('niveau ORGANISATION : modification autorisée', async () => {
    ctx.cfg.conformiteNiveau = 'ORGANISATION'
    expect((await PATCH(req({ intitule: 'Nouveau' }), route({ id: 't1' }))).status).toBe(200)
  })
})
