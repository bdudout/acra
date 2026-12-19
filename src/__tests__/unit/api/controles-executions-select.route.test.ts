/** SGBD-1 : preuves / checklistResultats ne sont chargées que pour les 5 exécutions les plus récentes de chaque contrôle. */
import { beforeEach, describe, expect, it, vi } from 'vitest'

const db = vi.hoisted(() => ({
  controle: { findMany: vi.fn() },
  controleExecution: { findMany: vi.fn() },
  arrangementTic: { findMany: vi.fn() },
  analyse: { findMany: vi.fn() },
}))
vi.mock('next-auth', () => ({ getServerSession: vi.fn(async () => ({ user: { id: 'u1', role: 'RSSI' } })) }))
vi.mock('@/lib/auth', () => ({ authOptions: {} }))
vi.mock('@/lib/prisma', () => ({ prisma: db }))
vi.mock('@/lib/org-context.server', () => ({ getAnalyseScope: vi.fn(async () => ({ role: 'RSSI', activeOrgId: 'org1' })), getEffectiveRoleForOrg: vi.fn(async () => 'RSSI'), getAccessibleOrgIds: vi.fn(async () => ({ all: false, ids: ['org1'] })) }))
vi.mock('@/lib/org-config.server', () => ({ getOrgConfig: vi.fn(async () => ({ controlePermanentActive: true, champsPersonnalises: {} })) }))
vi.mock('@/lib/acces-resultats.server', () => ({ accesResultats: vi.fn(async () => ({ tout: true, concerne: () => true })) }))
vi.mock('@/lib/logger', () => ({ auditLog: vi.fn(), getClientIp: () => '' }))

import { GET } from '@/app/api/controles/route'

const exec = (i: number) => ({ id: `e${i}`, controleId: 'c1', resultat: 'CONFORME', dateRealisation: new Date(2026, 0, 30 - i), constat: null, independant: null, tailleTestee: null, anomaliesTrouvees: null })
const req = () => ({ json: async () => ({}), headers: new Headers(), nextUrl: new URL('http://x/api/controles'), url: 'http://x/api/controles' }) as never

beforeEach(() => {
  vi.clearAllMocks()
  db.arrangementTic.findMany.mockResolvedValue([]); db.analyse.findMany.mockResolvedValue([])
  db.controle.findMany.mockResolvedValue([{ id: 'c1', cle: false, modeControle: 'MANUEL', periodicite: 'MENSUEL', actif: true, createdAt: new Date(2025, 0, 1), conception: null, champs: {}, responsable: null, arrangementTicId: null, projetId: null, processus: null, riskItem: null, executions: Array.from({ length: 8 }, (_, i) => exec(i)) }])
  db.controleExecution.findMany.mockResolvedValue(Array.from({ length: 5 }, (_, i) => ({ id: `e${i}`, preuves: [{ nom: `p${i}` }], checklistResultats: [] })))
})

describe('GET /api/controles — chargement des preuves', () => {
  it('le select des exécutions de la liste exclut preuves et checklistResultats', async () => {
    await GET(req(), { params: Promise.resolve({}) } as never)
    const sel = db.controle.findMany.mock.calls[0][0].include.executions.select
    expect(sel.preuves).toBeUndefined(); expect(sel.checklistResultats).toBeUndefined()
    expect(sel.resultat).toBe(true); expect(sel.tailleTestee).toBe(true)
  })
  it('les preuves viennent d’une requête limitée aux 5 plus récentes et fusionnées, forme inchangée', async () => {
    const r = (await GET(req(), { params: Promise.resolve({}) } as never))!
    const arg = db.controleExecution.findMany.mock.calls[0][0]
    expect(arg.where.id.in).toEqual(['e0', 'e1', 'e2', 'e3', 'e4'])
    const c = (await r.json()).controles[0]
    expect(c.nbExecutions).toBe(8)
    expect(c.executions).toHaveLength(5)
    expect(c.executions[0].preuves).toEqual([{ nom: 'p0' }])
    expect(c.executions[0]).toHaveProperty('checklistResultats')
  })
})
