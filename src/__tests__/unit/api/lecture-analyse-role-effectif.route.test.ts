// @vitest-environment node
// Audit 2026-12-23, constats 8 et 9 : la lecture d'une analyse se décide avec le rôle EFFECTIF dans SON organisation
// (lib/analyse-lecture.server), dans les deux sens : ni rôle d'instance trop fort, ni 403 à tort pour un membre habilité.
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { NextRequest } from 'next/server'

const m = vi.hoisted(() => ({
  user: { id: 'moi', role: 'ANALYSTE' }, role: vi.fn(), analyse: vi.fn(), derog: vi.fn(), pps: vi.fn(), ppUpdate: vi.fn(), audit: vi.fn(),
}))
vi.mock('next-auth', () => ({ getServerSession: vi.fn(async () => ({ user: m.user })) }))
vi.mock('@/lib/auth', () => ({ authOptions: {} }))
vi.mock('@/lib/prisma', () => ({ prisma: {
  analyse: { findFirst: m.analyse }, revisionAnalyse: { findMany: vi.fn(async () => [{ id: 'rev' }]) },
  derogation: { findUnique: m.derog }, partiePrenante: { findMany: m.pps, updateMany: m.ppUpdate },
} }))
vi.mock('@/lib/org-context.server', () => ({
  analyseAccessWhere: vi.fn(async () => ({})), getEffectiveRoleForOrg: m.role,
  roleSurRessource: vi.fn(async (...a: unknown[]) => (await m.role(...a)) ?? 'LECTEUR'),
  getAccessibleOrgIds: vi.fn(async () => ({ all: false, ids: ['orgA'] })),
  getAnalyseScope: vi.fn(async () => ({ role: 'ADMIN', activeOrgId: 'orgA', scope: { visibleOrgIds: ['orgA', 'orgB'], isSuperAdmin: false } })),
}))
vi.mock('@/lib/org-config.server', () => ({ getOrgConfig: vi.fn(async () => ({ derogationsActive: true, secondeLigneActive: true })), optionsStructure: vi.fn(async () => ({})) }))
vi.mock('@/lib/logger', () => ({ auditLog: m.audit, getClientIp: () => '' }))

import { GET as EXPORT } from '@/app/api/export/[id]/route'
import { GET as REVISIONS } from '@/app/api/analyses/[id]/revisions/route'
import { GET as DEROGATION } from '@/app/api/derogations/[id]/route'
import { POST as FUSION } from '@/app/api/tiers/merge/route'
import { guardLectureProjet360 } from '@/lib/analyse-direct-risk.server'

const ctx = { params: Promise.resolve({ id: 'a1' }) }
const A = { id: 'a1', nom: 'X', userId: 'auteur', organizationId: 'orgA', statut: 'APPROUVE', methode: 'PROJET_360', deletedAt: null, approuveLe: null, risquesResiduelsStatut: null, accesUtilisateurs: [], versionMajeure: 1, versionMineure: 0 }
const DER = { id: 'd1', analyseId: 'a1', organizationId: 'orgA', statut: 'DEMANDEE', demandeurId: 'auteur', avisRssiPar: null, motif: 'secret' }
const get = () => new NextRequest('http://x/api')
const lectures = {
  export: async () => (await EXPORT(get(), ctx)).status,
  revisions: async () => (await REVISIONS(get(), ctx)).status,
  projet360: async () => { const g = await guardLectureProjet360('a1', m.user.id, m.user.role as never); return g.ok ? 200 : g.status },
}
const situation = (instance: string, effectif: string | null, a: object = {}) => {
  m.user = { id: 'moi', role: instance }; m.role.mockResolvedValue(effectif); m.analyse.mockResolvedValue({ ...A, ...a })
}
beforeEach(() => { vi.clearAllMocks(); m.derog.mockResolvedValue(DER) })

describe.each(Object.entries(lectures))('%s', (_nom, lire) => {
  it('RSSI de l’organisation, simple ANALYSTE d’instance, non propriétaire : autorisé sur une analyse publiée', async () => {
    situation('ANALYSTE', 'RSSI'); expect(await lire()).toBe(200)
  })
  it('destinataire d’un partage : autorisé', async () => {
    situation('ANALYSTE', null, { statut: 'EN_COURS', accesUtilisateurs: [{ userId: 'moi', permission: 'LECTURE' }] }); expect(await lire()).toBe(200)
  })
  it('RSSI ou ADMIN d’instance mais LECTEUR dans l’organisation : refusé', async () => {
    for (const r of ['RSSI', 'ADMIN']) { situation(r, 'LECTEUR'); expect(await lire()).toBe(403) }
  })
  it('brouillon d’autrui : refusé au RSSI de l’organisation', async () => {
    situation('RSSI', 'RSSI', { statut: 'EN_COURS' }); expect(await lire()).toBe(403)
  })
})

describe('GET /api/derogations/[id]', () => {
  const lire = async () => (await DEROGATION(get(), ctx)).status
  it('analyse non lisible par ce rôle : 404, motif non divulgué', async () => {
    situation('ADMIN', 'LECTEUR'); expect(await lire()).toBe(404)
    situation('ANALYSTE', 'ANALYSTE'); expect(await lire()).toBe(404)
  })
  it('analyse lisible : 200', async () => { situation('ANALYSTE', 'AUDITEUR'); expect(await lire()).toBe(200) })
  it('décideur (à trancher ou déjà tranchée) et demandeur : 200 même sur une analyse EN_COURS, comme le registre', async () => {
    situation('ANALYSTE', 'RSSI', { statut: 'EN_COURS' }); expect(await lire()).toBe(200)
    m.derog.mockResolvedValue({ ...DER, statut: 'ACTIVE', avisRssiPar: 'moi' }); expect(await lire()).toBe(200)
    m.derog.mockResolvedValue({ ...DER, statut: 'ACTIVE' }); expect(await lire()).toBe(404)
    situation('ANALYSTE', 'ANALYSTE', { statut: 'EN_COURS' })
    m.derog.mockResolvedValue({ ...DER, demandeurId: 'moi' }); expect(await lire()).toBe(200)
  })
})

describe('POST /api/tiers/merge', () => {
  it('droit d’édition par organisation : ADMIN de A, LECTEUR de B → seule A est renommée', async () => {
    m.user = { id: 'moi', role: 'ADMIN' }
    m.role.mockImplementation(async (_u: string, _r: string, org: string) => (org === 'orgA' ? 'ADMIN' : 'LECTEUR'))
    const pp = (id: string, organizationId: string) => ({ id, nom: 'OVH', analyse: { statut: 'EN_COURS', userId: 'auteur', organizationId, accesUtilisateurs: [] } })
    m.pps.mockResolvedValue([pp('p1', 'orgA'), pp('p2', 'orgB'), pp('p3', 'orgA')])
    const res = await FUSION(new NextRequest('http://x', { method: 'POST', body: JSON.stringify({ noms: ['OVH', 'O.V.H.'], cible: 'OVHcloud' }) }))
    expect(await res.json()).toMatchObject({ renamed: 2, blocked: 1 })
    expect(m.ppUpdate.mock.calls[0][0].where).toEqual({ id: { in: ['p1', 'p3'] } })
    expect(m.role).toHaveBeenCalledTimes(2)
  })
})
