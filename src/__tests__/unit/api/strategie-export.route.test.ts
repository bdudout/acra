// Lot S4 : GET /api/strategies/[id]/export?format=pptx|pdf — droits (peutVoirStrategie), module actif, isolation
// entre organisations, format, actions chargées avec la visibilité du demandeur, en-têtes, journalisation d'audit.
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { NextRequest } from 'next/server'

type Row = Record<string, unknown>
const db = vi.hoisted(() => ({ strategies: [] as Row[], axes: [] as Row[], objectifs: [] as Row[], rattachements: [] as Row[], evolutions: [] as Row[], users: [] as Row[] }))
const session = vi.hoisted(() => ({ role: 'RSSI' }))
const cfg = vi.hoisted(() => ({ strategieActive: true, strategieCadreFige: true }))
const gather = vi.hoisted(() => vi.fn())
const audit = vi.hoisted(() => vi.fn())
const pdf = vi.hoisted(() => vi.fn(async () => Buffer.from('%PDF-1.4 test')))

const match = (r: Row, where: Row = {}): boolean => Object.entries(where).every(([k, v]) => {
  if (k === 'axe' && v && typeof v === 'object') {
    const axe = db.axes.find(a => a.id === r.axeId)
    return !!axe && match(axe, v as Row)
  }
  if (v && typeof v === 'object' && Array.isArray((v as { in?: unknown }).in)) return ((v as { in: unknown[] }).in).includes(r[k])
  return r[k] === v
})
vi.mock('@/lib/prisma', () => {
  const model = (list: () => Row[]) => ({
    findFirst: vi.fn(async ({ where }: { where: Row }) => list().find(r => match(r, where)) ?? null),
    findMany: vi.fn(async ({ where, take }: { where?: Row; take?: number } = {}) => list().filter(r => match(r, where ?? {})).slice(0, take ?? Infinity)),
  })
  return { prisma: {
    strategie: model(() => db.strategies), axeStrategique: model(() => db.axes), objectifStrategique: model(() => db.objectifs),
    rattachementStrategique: model(() => db.rattachements), strategieEvolution: model(() => db.evolutions), user: model(() => db.users),
  } }
})
vi.mock('next-auth', () => ({ getServerSession: vi.fn(async () => ({ user: { id: 'u1', role: session.role } })) }))
vi.mock('@/lib/auth', () => ({ authOptions: {} }))
vi.mock('@/lib/org-context.server', () => ({
  getAnalyseScope: vi.fn(async () => ({ activeOrgId: 'o1', role: session.role, scope: { visibleOrgIds: ['o1'], isSuperAdmin: false } })),
}))
vi.mock('@/lib/org-config.server', () => ({ getOrgConfig: vi.fn(async () => ({ ...cfg, incidentsActive: true, controlePermanentActive: false, auditInterneActive: true, registreRisquesActive: true, conformiteActive: true })) }))
vi.mock('@/lib/action-items.server', () => ({ gatherActionItems: gather }))
vi.mock('@/lib/rate-limit', () => ({ rateLimit: vi.fn(async () => ({ allowed: true, remaining: 10, resetAt: 0 })), rateLimitHeaders: vi.fn(() => ({})), LIMIT_API_WRITE: { limit: 60, windowMs: 60000 }, LIMIT_EXPORT: { limit: 20, windowMs: 3600000 } }))
vi.mock('@/lib/logger', () => ({ auditLog: audit, getClientIp: () => '127.0.0.1' }))
vi.mock('@/lib/pdf-runtime', () => ({ loadPdfRuntime: vi.fn(() => ({ renderStrategiePDF: pdf })) }))
vi.mock('@react-pdf/renderer', () => ({}))

import { GET as EXPORT } from '@/app/api/strategies/[id]/export/route'

const req = (q: string) => new NextRequest(`http://localhost/api/strategies/s1/export${q}`)
const ctx = (id: string) => ({ params: Promise.resolve({ id }) })

beforeEach(() => {
  vi.clearAllMocks()
  for (const l of Object.values(db)) l.length = 0
  session.role = 'RSSI'; cfg.strategieActive = true
  db.strategies.push(
    { id: 's1', organizationId: 'o1', titre: 'Stratégie cyber 2027', type: 'CYBER', statut: 'VALIDEE', version: 2, periodeDebut: new Date('2027-01-01'), periodeFin: new Date('2027-12-31'), valideeLe: new Date('2027-01-10'), valideePar: 'u9', referenceInterne: 'CC-1', identifiantsExternes: null, description: null },
    { id: 'sX', organizationId: 'o2', titre: 'Autre', type: 'IT', statut: 'BROUILLON', version: 1 },
  )
  db.axes.push({ id: 'a1', strategieId: 's1', ordre: 0, titre: 'Protéger', createdAt: new Date() })
  db.objectifs.push({ id: 'ob1', axeId: 'a1', titre: 'MFA', indicateur: null, cible: '100 %', echeance: new Date('2027-06-30'), createdAt: new Date() })
  db.rattachements.push({ id: 'r1', axeId: 'a1', sourceType: 'AUDIT', sourceId: 'c1', createdAt: new Date() })
  db.evolutions.push({ id: 'e1', strategieId: 's1', organizationId: 'o1', type: 'AJOUT_RATTACHEMENT', justification: 'Revue annuelle', createdAt: new Date('2027-02-01') })
  db.users.push({ id: 'u9', name: 'Alice Martin', email: 'a@x.fr' })
  gather.mockResolvedValue([{ source: 'AUDIT', sourceId: 'c1', titre: 'Revue des accès', statut: 'EN_COURS', echeance: new Date('2027-03-01'), porteur: 'DSI' }])
})

describe('GET /api/strategies/[id]/export', () => {
  it('PPTX : en-têtes (type, nom de fichier sûr, no-store), actions avec la visibilité du demandeur, audit EXPORT', async () => {
    const res = await EXPORT(req('?format=pptx&lang=fr'), ctx('s1'))
    expect(res.status).toBe(200)
    expect(res.headers.get('content-type')).toBe('application/vnd.openxmlformats-officedocument.presentationml.presentation')
    expect(res.headers.get('content-disposition')).toBe('attachment; filename="strategie-cyber-2027-v2.pptx"')
    expect(res.headers.get('cache-control')).toBe('no-store')
    const buf = Buffer.from(await res.arrayBuffer())
    expect(buf.length).toBeGreaterThan(1000)
    expect(gather).toHaveBeenCalledWith('o1', expect.objectContaining({ auditInterneActive: true, controlePermanentActive: false }), expect.objectContaining({ userId: 'u1', role: 'RSSI' }))
    expect(audit).toHaveBeenCalledWith('EXPORT', expect.objectContaining({ organizationId: 'o1', targetType: 'strategie', targetId: 's1', details: expect.objectContaining({ format: 'pptx' }) }))
  }, 30000)
  it('PDF : rendu par le gabarit compilé, en-têtes PDF', async () => {
    const res = await EXPORT(req('?format=pdf'), ctx('s1'))
    expect(res.status).toBe(200)
    expect(res.headers.get('content-type')).toBe('application/pdf')
    expect(res.headers.get('content-disposition')).toBe('attachment; filename="strategie-cyber-2027-v2.pdf"')
    expect(pdf).toHaveBeenCalledWith(expect.objectContaining({ titre: 'Stratégie cyber 2027', validation: expect.stringContaining('Alice Martin') }), expect.any(Object))
  })
  it('format invalide ou absent : 400', async () => {
    expect((await EXPORT(req('?format=docx'), ctx('s1'))).status).toBe(400)
    expect((await EXPORT(req(''), ctx('s1'))).status).toBe(400)
    expect(audit).not.toHaveBeenCalled()
  })
  it('rôle sans lecture (LECTEUR) : 403', async () => {
    session.role = 'LECTEUR'
    expect((await EXPORT(req('?format=pptx'), ctx('s1'))).status).toBe(403)
    expect(gather).not.toHaveBeenCalled()
  })
  it('stratégie d’une autre organisation : 404, rien chargé ni journalisé', async () => {
    const res = await EXPORT(req('?format=pptx'), ctx('sX'))
    expect(res.status).toBe(404)
    expect(gather).not.toHaveBeenCalled()
    expect(audit).not.toHaveBeenCalled()
  })
  it('module inactif : 404 module_inactif', async () => {
    cfg.strategieActive = false
    const res = await EXPORT(req('?format=pdf'), ctx('s1'))
    expect(res.status).toBe(404)
    expect((await res.json()).error).toBe('module_inactif')
  })
})
