/**
 * Recette 2026-12-16 (B-K5, C-KO-2) — matrice RBAC des écritures de 1ʳᵉ ligne : l'AUDITEUR (3ᵉ ligne) et la
 * DIRECTION_METIER reçoivent 403 sur le registre des risques (création, cotation/clôture, suppression), la mesure
 * d'un KRI, la demande de dérogation et l'exécution d'un contrôle. Les rôles opérationnels passent la garde
 * (la requête atteint la validation du corps → 400, ou la suppression → 200). Rôle = rôle effectif dans l'organisation.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest'

const ctx = vi.hoisted(() => ({ role: 'ANALYSTE' }))
vi.mock('next-auth', () => ({ getServerSession: vi.fn(async () => ({ user: { id: 'u1', role: ctx.role } })) }))
vi.mock('@/lib/auth', () => ({ authOptions: {} }))
const db = vi.hoisted(() => ({
  riskItem: { findFirst: vi.fn(), delete: vi.fn(), create: vi.fn(), updateMany: vi.fn(), findUnique: vi.fn() },
  kri: { findFirst: vi.fn() },
  controle: { findFirst: vi.fn() },
  derogation: { create: vi.fn() },
  processus: { findFirst: vi.fn() },
  // Résolution de l'utilisateur pour la visibilité d'un contrôle (1re ligne : responsable seulement).
  user: { findUnique: vi.fn(async () => ({ name: 'Responsable C', email: 'u1@x.test' })) },
}))
vi.mock('@/lib/prisma', () => ({ prisma: db }))
vi.mock('@/lib/org-context.server', () => ({
  getAnalyseScope: vi.fn(async () => ({ role: ctx.role, activeOrgId: 'org1', scope: { isSuperAdmin: false, visibleOrgIds: ['org1'] } })),
  roleSurRessource: vi.fn(async () => ctx.role),
  getEffectiveRoleForOrg: vi.fn(async () => ctx.role),
}))
vi.mock('@/lib/org-config.server', () => ({
  getOrgConfig: vi.fn(async () => ({
    registreRisquesActive: true, kriActive: true, derogationsActive: true, controlePermanentActive: true,
    appetitRisque: null, derogationWorkflow: 'STANDARD', derogationDureeMaxJours: 365, derogationDureeDefautJours: 90,
  })),
  optionsStructure: vi.fn(async () => ({})),
}))
vi.mock('@/lib/logger', () => ({ auditLog: vi.fn(), getClientIp: vi.fn(() => '') }))

import { POST as postRisque } from '@/app/api/risk-items/route'
import { PATCH as patchRisque, DELETE as deleteRisque } from '@/app/api/risk-items/[id]/route'
import { POST as postMesure } from '@/app/api/kri/[id]/mesures/route'
import { POST as postDerogation } from '@/app/api/derogations/route'
import { POST as postExecution } from '@/app/api/controles/[id]/executions/route'

// Corps vide : la garde de rôle passe avant la validation (→ 400 si le rôle est autorisé).
const req = (body: unknown = {}) => ({ json: async () => body, headers: new Headers(), nextUrl: new URL('http://x/'), url: 'http://x/' }) as never
const route = { params: Promise.resolve({ id: 'x1' }) } as never

const ECRITURES = [
  ['POST /api/risk-items (créer)', () => postRisque(req(), route), 400],
  ['PATCH /api/risk-items/[id] (coter, clôturer)', () => patchRisque(req({ statut: 'CLOTURE' }), route), 400],
  ['DELETE /api/risk-items/[id]', () => deleteRisque(req(), route), 200],
  ['POST /api/kri/[id]/mesures', () => postMesure(req(), route), 400],
  ['POST /api/derogations', () => postDerogation(req({ portee: 'RISQUE' }), route), 400],
  ['POST /api/controles/[id]/executions', () => postExecution(req(), route), 400],
] as const

beforeEach(() => {
  vi.clearAllMocks()
  db.riskItem.findFirst.mockResolvedValue({ id: 'x1', organizationId: 'org1' })
  db.riskItem.delete.mockResolvedValue({ id: 'x1' })
  db.kri.findFirst.mockResolvedValue({ id: 'x1', organizationId: 'org1' })
  // Contrôle retiré du plan : une exécution autorisée par le rôle s'arrête sur `controle_inactif` (400). L'utilisateur en
  // est responsable, pour que la 1re ligne le voie (règle de la liste ; hors périmètre : controles-executions-droit).
  db.controle.findFirst.mockResolvedValue({ id: 'x1', organizationId: 'org1', intitule: 'C', actif: false, riskItemId: null, responsable: 'Responsable C' })
})

describe.each(['AUDITEUR', 'DIRECTION_METIER', 'LECTEUR'])('%s → 403 sur les écritures de 1ʳᵉ ligne', role => {
  it.each(ECRITURES)('%s', async (_nom, appel) => {
    ctx.role = role
    const res = await appel()
    expect(res.status).toBe(403)
    expect(db.riskItem.delete).not.toHaveBeenCalled()
    expect(db.riskItem.create).not.toHaveBeenCalled()
    expect(db.derogation.create).not.toHaveBeenCalled()
  })
})

describe.each(['ANALYSTE', 'METIER', 'CONTROLEUR', 'RISK_MANAGER', 'ADMIN'])('%s passe la garde de rôle', role => {
  it.each(ECRITURES)('%s', async (_nom, appel, attendu) => {
    ctx.role = role
    expect((await appel()).status).toBe(attendu)
  })
})
