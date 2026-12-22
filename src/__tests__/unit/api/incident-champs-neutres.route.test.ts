/** D14a — champs neutres de l'incident réglables par l'ADMIN (lib/options-golden) appliqués aux PATCH d'incident. */
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { NextRequest } from 'next/server'
import { OPTIONS_GOLDEN_DEFAUT } from '@/lib/options-golden'

const m = vi.hoisted(() => ({ session: vi.fn(), load: vi.fn(), update: vi.fn(), audit: vi.fn(), avant: vi.fn(), scope: vi.fn(), role: vi.fn(), cfg: vi.fn(), doraFind: vi.fn(), doraUpdate: vi.fn() }))
vi.mock('next-auth', () => ({ getServerSession: m.session }))
vi.mock('@/lib/auth', () => ({ authOptions: {} }))
vi.mock('@/lib/prisma', () => {
  const prisma: Record<string, unknown> = {
    incident: {
      updateMany: vi.fn(async (a: { data: object }) => { m.update(a); return { count: 1 } }),
      findFirst: vi.fn(async (a: { select?: object }) => (a.select ? m.doraFind(a) : m.avant(a))),
      findUniqueOrThrow: vi.fn(async () => ({ id: 'i1' })),
    },
    processus: { findFirst: vi.fn() }, riskItem: { findFirst: vi.fn() },
  }
  prisma.$transaction = vi.fn(async (fn: (tx: unknown) => unknown) => fn(prisma))
  return { prisma }
})
vi.mock('@/lib/logger', () => ({ auditLog: m.audit, getClientIp: () => '127.0.0.1' }))
vi.mock('@/lib/org-context.server', () => ({ getAnalyseScope: m.scope, roleSurRessource: m.role }))
vi.mock('@/lib/org-config.server', () => ({ getOrgConfig: m.cfg }))
vi.mock('@/lib/incident-access.server', () => ({ loadIncidentInScope: m.load, peutQualifier: () => true }))
import { PATCH } from '@/app/api/incidents/[id]/route'
import { PATCH as PATCH_DORA } from '@/app/api/reglementaire/dora/[id]/route'

const params = { params: Promise.resolve({ id: 'i1' }) }
const req = (url: string, body: unknown) => new NextRequest(url, { method: 'PATCH', body: JSON.stringify(body), headers: { 'content-type': 'application/json' } })
const charge = (optionsGolden?: unknown) => ({ userId: 'u1', userRole: 'RSSI', secondeLigneActive: true,
  incident: { id: 'i1', organizationId: 'o1', statut: 'QUALIFIE', declarantId: 'u0', intitule: 'Panne', pertes: [], recuperationsLignes: [], quasiIncident: false, champs: {}, taxonomieCode: 'CYBER' },
  incidentsConfig: {}, champsPersonnalises: {}, ...(optionsGolden ? { optionsGolden } : {}) })
const avant = { id: 'i1', organizationId: 'o1', statut: 'QUALIFIE', intitule: 'Panne', taxonomieCode: 'CYBER', impactEstime: 2, clotureLe: null, clotureCommentaire: null, statutQualite: 'VALIDE', qualiteValideurIds: ['v1'], doraCriteres: {} }

beforeEach(() => {
  vi.clearAllMocks()
  m.session.mockResolvedValue({ user: { id: 'u1', role: 'RSSI' } })
  m.load.mockResolvedValue(charge(OPTIONS_GOLDEN_DEFAUT))
  m.avant.mockResolvedValue(avant)
  m.scope.mockResolvedValue({ role: 'RSSI', activeOrgId: 'o1', scope: { visibleOrgIds: ['o1'], isSuperAdmin: false } })
  m.role.mockResolvedValue('RSSI')
  m.doraFind.mockResolvedValue({ id: 'i1', organizationId: 'o1', statutQualite: 'VALIDE', doraCriteres: {} })
})

describe('PATCH /api/incidents/[id] — D14a', () => {
  it('défaut : clôture d\'un incident validé → statut qualité inchangé', async () => {
    expect((await PATCH(req('http://x/api/incidents/i1', { statut: 'CLOTURE', clotureCommentaire: 'ok' }), params))!.status).toBe(200)
    expect(m.update.mock.calls[0][0].data).not.toHaveProperty('statutQualite')
  })
  it('défaut : gravité modifiée → BROUILLON', async () => {
    expect((await PATCH(req('http://x/api/incidents/i1', { impactEstime: 4 }), params))!.status).toBe(200)
    expect(m.update.mock.calls[0][0].data).toMatchObject({ statutQualite: 'BROUILLON' })
  })
  it('options sans groupe neutre : la clôture fait redescendre', async () => {
    m.load.mockResolvedValue(charge({ ...OPTIONS_GOLDEN_DEFAUT, champsNeutresIncident: [] }))
    await PATCH(req('http://x/api/incidents/i1', { statut: 'CLOTURE' }), params)
    expect(m.update.mock.calls[0][0].data).toMatchObject({ statutQualite: 'BROUILLON' })
  })
})

describe('PATCH /api/reglementaire/dora/[id] — classement majeur', () => {
  it('défaut : critères DORA modifiés → BROUILLON ; groupe CLASSEMENT_MAJEUR neutre → inchangé', async () => {
    m.cfg.mockResolvedValue({ reglementaireActive: true, optionsGolden: OPTIONS_GOLDEN_DEFAUT })
    await PATCH_DORA(req('http://x/api/reglementaire/dora/i1', { clientsAffectes: 10 }), params)
    expect(m.update.mock.calls[0][0].data).toMatchObject({ statutQualite: 'BROUILLON' })
    m.cfg.mockResolvedValue({ reglementaireActive: true, optionsGolden: { ...OPTIONS_GOLDEN_DEFAUT, champsNeutresIncident: ['CLASSEMENT_MAJEUR'] } })
    await PATCH_DORA(req('http://x/api/reglementaire/dora/i1', { clientsAffectes: 10 }), params)
    expect(m.update.mock.calls[1][0].data).not.toHaveProperty('statutQualite')
  })
})
