// @vitest-environment node
// Donnée golden (G2d) : PATCH processus et risque du registre — un champ métier modifié fait redescendre une donnée
// validée en BROUILLON ; le corps réel de l'UI renvoyé à l'identique ne change rien (ni défaut écrasé, ni redescente) ;
// écriture conditionnée au statut qualité lu (409 conflit_concurrent sinon).
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { NextRequest } from 'next/server'

const m = vi.hoisted(() => ({
  session: vi.fn(), scope: vi.fn(), role: vi.fn(), cfg: vi.fn(), audit: vi.fn(),
  procFind: vi.fn(), procUpdateMany: vi.fn(), procUnique: vi.fn(), procMany: vi.fn(),
  riskFind: vi.fn(), riskUpdateMany: vi.fn(), riskUnique: vi.fn(), creer: vi.fn(),
}))
vi.mock('next-auth', () => ({ getServerSession: m.session }))
vi.mock('@/lib/auth', () => ({ authOptions: {} }))
vi.mock('@/lib/org-context.server', () => ({ getAnalyseScope: m.scope, roleSurRessource: m.role }))
vi.mock('@/lib/org-config.server', () => ({ getOrgConfig: m.cfg }))
vi.mock('@/lib/logger', () => ({ auditLog: m.audit, getClientIp: () => '127.0.0.1' }))
vi.mock('@/lib/entites.server', () => ({ entiteIdPourTexte: vi.fn(async () => null) }))
vi.mock('@/lib/double-validation.server', () => ({ creerDemande: m.creer, demanderAcceptationRegistre: m.creer, annulerDemandesRegistreObsoletes: vi.fn(async () => 0) }))
vi.mock('@/lib/prisma', () => ({ prisma: {
  processus: { findFirst: m.procFind, updateMany: m.procUpdateMany, findUnique: m.procUnique, findMany: m.procMany },
  riskItem: { findFirst: m.riskFind, updateMany: m.riskUpdateMany, findUnique: m.riskUnique },
} }))
import { PATCH as patchProcessus } from '@/app/api/processus/[id]/route'
import { PATCH as patchRisque } from '@/app/api/risk-items/[id]/route'

const req = (url: string, body: object) => new NextRequest(url, { method: 'PATCH', body: JSON.stringify(body), headers: { 'content-type': 'application/json' } })
const qualite = { statutQualite: 'VALIDE', qualiteValideurIds: ['v1'], qualiteValideLe: new Date('2026-11-01'), contestee: false }

const proc = { id: 'p1', organizationId: 'org1', nom: 'Paie', description: 'Traitement mensuel', proprietaire: 'DRH', criticite: 3, criticiteDora: 'IMPORTANTE', rtoMinutes: 240, rpoMinutes: 60, toleranceImpactMinutes: 480, parentId: null, ordre: 2, actif: true, derniereRevue: null, ...qualite }
// Corps réel de ProcessusManager (sans description, ordre, actif).
const corpsProc = { nom: 'Paie', parentId: null, proprietaire: 'DRH', criticite: 3, criticiteDora: 'IMPORTANTE', rtoMinutes: 240, rpoMinutes: 60, toleranceImpactMinutes: 480, derniereRevue: '' }

const risk = { id: 'r1', organizationId: 'org1', intitule: 'Fraude', description: 'Fraude au président', taxonomieCode: 'FRAUDE', familleRisqueTic: null, processusId: null, entite: null, entiteId: null, proprietaire: 'RSSI', graviteInherente: 3, vraisemblanceInherente: 2, graviteResiduelle: 2, vraisemblanceResiduelle: 2, statut: 'EVALUE', provenance: 'ACRA', ...qualite }
// Corps réel de RegistreRisques.submit (sans description ni provenance).
const corpsRisk = { intitule: 'Fraude', taxonomieCode: 'FRAUDE', familleRisqueTic: null, processusId: null, entite: null, proprietaire: 'RSSI', statut: 'EVALUE', graviteInherente: 3, vraisemblanceInherente: 2, graviteResiduelle: 2, vraisemblanceResiduelle: 2 }

beforeEach(() => {
  vi.clearAllMocks()
  m.session.mockResolvedValue({ user: { id: 'u1', role: 'ADMIN' } })
  m.scope.mockResolvedValue({ role: 'ADMIN', activeOrgId: 'org1', scope: { visibleOrgIds: ['org1'], isSuperAdmin: false } })
  m.role.mockResolvedValue('ADMIN')
  m.cfg.mockResolvedValue({})
  m.procFind.mockResolvedValue(proc); m.procUpdateMany.mockResolvedValue({ count: 1 }); m.procUnique.mockResolvedValue(proc); m.procMany.mockResolvedValue([])
  m.riskFind.mockResolvedValue(risk); m.riskUpdateMany.mockResolvedValue({ count: 1 }); m.riskUnique.mockResolvedValue(risk)
})

describe('PATCH /api/processus/[id]', () => {
  const patch = (body: object) => patchProcessus(req('http://x/api/processus/p1', body), { params: Promise.resolve({ id: 'p1' }) })
  it('corps réel de l’UI, mêmes valeurs → statut inchangé, description/ordre/actif ni comparés ni écrasés', async () => {
    expect((await patch(corpsProc))!.status).toBe(200)
    const { where, data } = m.procUpdateMany.mock.calls[0][0]
    expect(data).not.toHaveProperty('statutQualite')
    expect(data).not.toHaveProperty('description'); expect(data).not.toHaveProperty('ordre'); expect(data).not.toHaveProperty('actif')
    expect(where).toEqual({ id: 'p1', organizationId: 'org1', statutQualite: 'VALIDE' })
  })
  it('processus validé, criticité modifiée → BROUILLON, valideurs vidés', async () => {
    expect((await patch({ ...corpsProc, criticite: 4 }))!.status).toBe(200)
    expect(m.procUpdateMany.mock.calls[0][0].data).toMatchObject({ criticite: 4, statutQualite: 'BROUILLON', qualiteValideurIds: [], qualiteValideLe: null })
  })
  it('statut qualité changé entre lecture et écriture → 409 conflit_concurrent', async () => {
    m.procUpdateMany.mockResolvedValue({ count: 0 })
    const res = await patch({ ...corpsProc, criticite: 4 })
    expect(res!.status).toBe(409)
    expect(await res!.json()).toEqual({ error: 'conflit_concurrent' })
  })
})

describe('PATCH /api/risk-items/[id]', () => {
  const patch = (body: object) => patchRisque(req('http://x/api/risk-items/r1', body), { params: Promise.resolve({ id: 'r1' }) })
  it('corps réel de l’UI, mêmes valeurs → statut inchangé, description et provenance non écrasées', async () => {
    expect((await patch(corpsRisk))!.status).toBe(200)
    const { where, data } = m.riskUpdateMany.mock.calls[0][0]
    expect(data).not.toHaveProperty('statutQualite')
    expect(data).not.toHaveProperty('description'); expect(data).not.toHaveProperty('provenance')
    expect(where).toEqual({ id: 'r1', organizationId: 'org1', statutQualite: 'VALIDE' })
  })
  it('risque validé, vraisemblance résiduelle modifiée → BROUILLON', async () => {
    expect((await patch({ ...corpsRisk, vraisemblanceResiduelle: 3 }))!.status).toBe(200)
    expect(m.riskUpdateMany.mock.calls[0][0].data).toMatchObject({ vraisemblanceResiduelle: 3, statutQualite: 'BROUILLON', qualiteValideurIds: [] })
  })
  it('écriture concurrente → 409 conflit_concurrent', async () => {
    m.riskUpdateMany.mockResolvedValue({ count: 0 })
    expect((await patch({ ...corpsRisk, vraisemblanceResiduelle: 3 }))!.status).toBe(409)
  })
  it('demande d’acceptation tranchée entre-temps (conflit_concurrent levé par creerDemande) → 409, pas 500', async () => {
    m.cfg.mockResolvedValue({ quatreYeuxNiveau: 'ACTIF', quatreYeuxActions: [], appetitRisque: { seuilGlobal: 1, parCategorie: {} } })
    m.riskUnique.mockResolvedValue({ statut: 'EVALUE', intitule: 'Fraude' })
    m.creer.mockRejectedValue(Object.assign(new Error('x'), { code: 'conflit_concurrent' }))
    const res = await patch({ ...corpsRisk, statut: 'ACCEPTE' })
    expect(res!.status).toBe(409)
    expect(await res!.json()).toEqual({ error: 'conflit_concurrent' })
  })
})
