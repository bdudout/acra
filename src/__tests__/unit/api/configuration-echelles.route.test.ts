// @vitest-environment node
// Audit 2026-12-23, constats 2 et 3 : la ligne `Configuration` « global » porte aussi les réglages d'INSTANCE
// (modules, API, démo…). Un ADMIN d'organisation ne doit ni la modifier, ni la supprimer, ni la lire en entier.
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { NextRequest } from 'next/server'
import { buildDefaultConfig } from '@/lib/configuration-defaults'

const m = vi.hoisted(() => ({
  user: { id: 'u1', role: 'ADMIN' }, scope: vi.fn(), portee: vi.fn(), find: vi.fn(), upsert: vi.fn(), updateMany: vi.fn(), deleteMany: vi.fn(), audit: vi.fn(),
  orgCfg: vi.fn(), orgUpsert: vi.fn(), autres: vi.fn(),
}))
vi.mock('next-auth', () => ({ getServerSession: vi.fn(async () => ({ user: m.user })) }))
vi.mock('@/lib/auth', () => ({ authOptions: {} }))
vi.mock('@/lib/prisma', () => ({ prisma: {
  configuration: { findUnique: m.find, upsert: m.upsert, updateMany: m.updateMany, deleteMany: m.deleteMany },
  organizationConfig: { findUnique: m.portee }, organization: { count: m.autres },
} }))
vi.mock('@/lib/org-context.server', () => ({ getAnalyseScope: m.scope, analyseAccessWhere: vi.fn(), getEffectiveRoleForOrg: vi.fn() }))
vi.mock('@/lib/org-config.server', () => ({ getOrgConfig: m.orgCfg, upsertOrgConfig: m.orgUpsert, upsertOrgConfigSiInchange: m.orgUpsert }))
vi.mock('@/lib/logger', () => ({ auditLog: m.audit, getClientIp: () => '' }))

import { DELETE, GET, PUT } from '@/app/api/configuration/route'
import { peutEditerEchelles } from '@/lib/configuration-schema'
import { GET as GET_ORG, PUT as PUT_ORG } from '@/app/api/admin/organization-config/route'

const echelles = { ...buildDefaultConfig(4), matriceMode: 'QUANTITATIVE', matriceQualitative: null }
const req = (method: string, body?: unknown) => new NextRequest('http://x/api/configuration', { method, ...(body === undefined ? {} : { body: JSON.stringify(body) }) })
const contexte = (role: string, activeOrgId: string | null, portee: 'SHARED' | 'PER_ORG', instance = role) => {
  m.user = { id: 'u1', role: instance }
  m.scope.mockResolvedValue({ role, activeOrgId, scope: { visibleOrgIds: [], isSuperAdmin: false } })
  m.portee.mockResolvedValue({ scalesScope: portee })
}
beforeEach(() => {
  vi.clearAllMocks()
  m.autres.mockResolvedValue(2)
  m.upsert.mockImplementation(async (a: { update: object }) => ({ id: 'global', modulesPolicy: { kri: 'FORCE_ON' }, apiEnabled: true, ...a.update }))
  // Comme Prisma : seuls les champs du `select` reviennent.
  const ligne: Record<string, unknown> = { id: 'global', ...echelles, modulesPolicy: { kri: 'FORCE_ON' }, apiEnabled: true, demoConfig: {} }
  m.find.mockImplementation(async (a: { select?: object }) => Object.fromEntries(Object.entries(ligne).filter(([k]) => !a.select || k in a.select)))
})

describe('/api/configuration — ligne « global » réservée au SUPER_ADMIN', () => {
  it.each([['SHARED', 'orgA'], ['PER_ORG', null], ['PER_ORG', 'global']] as const)('ADMIN, portée %s, organisation %s : PUT et DELETE refusés, rien n’est écrit', async (portee, org) => {
    contexte('ADMIN', org, portee)
    expect((await PUT(req('PUT', echelles))).status).toBe(403)
    expect((await DELETE(req('DELETE'))).status).toBe(403)
    for (const f of [m.upsert, m.updateMany, m.deleteMany, m.audit]) expect(f).not.toHaveBeenCalled()
  })
  it('SUPER_ADMIN : DELETE remet les seules échelles par défaut, sans supprimer la ligne ; journalisé', async () => {
    contexte('SUPER_ADMIN', null, 'SHARED')
    expect((await DELETE(req('DELETE'))).status).toBe(200)
    expect(m.deleteMany).not.toHaveBeenCalled()
    const a = m.updateMany.mock.calls[0][0] as { where: object; data: Record<string, unknown> }
    expect(a.where).toEqual({ id: 'global' })
    expect(Object.keys(a.data).sort()).toEqual(['echelleGravite', 'echelleVraisemblance', 'matriceMode', 'matriceQualitative', 'nbNiveaux', 'seuilsMatrice'])
    expect(a.data.echelleGravite).toEqual(buildDefaultConfig(4).echelleGravite)
    expect(m.audit).toHaveBeenCalledWith('ORGANIZATION_CONFIG_UPDATED', expect.objectContaining({ userId: 'u1', targetId: 'global' }))
  })
  it('SUPER_ADMIN : PUT sur « global » accepté et journalisé', async () => {
    contexte('SUPER_ADMIN', null, 'SHARED')
    expect((await PUT(req('PUT', echelles))).status).toBe(200)
    expect(m.upsert.mock.calls[0][0]).toMatchObject({ where: { id: 'global' } })
    expect(m.audit).toHaveBeenCalledTimes(1)
  })
})

describe('instance à une seule organisation (« global »)', () => {
  it('décision pure : ADMIN de « global » seulement si aucune autre organisation', () => {
    const d = (o: object) => peutEditerEchelles({ instanceRole: 'ANALYSTE', role: 'ADMIN', activeOrgId: 'global', cible: 'global', autresOrganisations: 0, ...o })
    expect(d({})).toBe(true)
    expect(d({ autresOrganisations: 1 })).toBe(false)
    expect(d({ role: 'RSSI' })).toBe(false)
    expect(d({ activeOrgId: null })).toBe(false) // rôle d'instance ADMIN sans appartenance
    expect(d({ activeOrgId: 'orgA' })).toBe(false)
    expect(d({ instanceRole: 'SUPER_ADMIN', activeOrgId: null, autresOrganisations: 9 })).toBe(true)
    expect(d({ cible: 'orgA', activeOrgId: 'orgA', autresOrganisations: 9 })).toBe(true)
    expect(d({ cible: 'orgA', activeOrgId: 'orgB' })).toBe(false)
  })
  it.each(['SHARED', 'PER_ORG'] as const)('ADMIN, portée %s : GET modifiable, PUT et DELETE acceptés sans toucher aux réglages d’instance', async portee => {
    m.autres.mockResolvedValue(0)
    contexte('ADMIN', 'global', portee)
    expect((await (await GET(req('GET'))).json()).modifiable).toBe(true)
    expect((await PUT(req('PUT', { ...echelles, apiEnabled: true }))).status).toBe(200)
    expect((m.upsert.mock.calls[0][0] as { update: object }).update).not.toHaveProperty('apiEnabled')
    expect((await DELETE(req('DELETE'))).status).toBe(200)
    expect(m.deleteMany).not.toHaveBeenCalled()
    expect(m.updateMany).toHaveBeenCalledTimes(1)
    expect(m.autres).toHaveBeenCalledWith({ where: { id: { not: 'global' } } })
  })
})

describe('/api/configuration — échelles propres à l’organisation (PER_ORG)', () => {
  it('ADMIN effectif : PUT sur SA ligne ; les champs étrangers aux échelles sont ignorés', async () => {
    contexte('ADMIN', 'orgA', 'PER_ORG', 'ANALYSTE')
    expect((await PUT(req('PUT', { ...echelles, apiEnabled: true, modulesPolicy: {} }))).status).toBe(200)
    const a = m.upsert.mock.calls[0][0] as { where: object; create: object; update: object }
    expect(a.where).toEqual({ id: 'orgA' })
    expect(a.update).not.toHaveProperty('apiEnabled')
    expect(a.create).not.toHaveProperty('modulesPolicy')
    expect(m.audit).toHaveBeenCalledWith('ORGANIZATION_CONFIG_UPDATED', expect.objectContaining({ organizationId: 'orgA', targetId: 'orgA' }))
  })
  it('ADMIN effectif : DELETE rend l’héritage (sa seule ligne)', async () => {
    contexte('ADMIN', 'orgA', 'PER_ORG')
    expect((await DELETE(req('DELETE'))).status).toBe(200)
    expect(m.deleteMany).toHaveBeenCalledWith({ where: { id: 'orgA' } })
  })
  it('rôle non administrateur : 403', async () => {
    contexte('RSSI', 'orgA', 'PER_ORG', 'ADMIN')
    expect((await PUT(req('PUT', echelles))).status).toBe(403)
    expect((await DELETE(req('DELETE'))).status).toBe(403)
  })
  it.each([
    ['échelle manquante', { nbNiveaux: 4 }],
    ['niveaux incohérents avec nbNiveaux', { ...echelles, nbNiveaux: 5 }],
    ['couleur non hexadécimale', { ...echelles, seuilsMatrice: [{ scoreMin: 1, scoreMax: 25, label: 'x', couleur: 'red;background:url(//x)' }] }],
    ['type inattendu', { ...echelles, echelleGravite: 'x' }],
  ])('corps invalide (%s) : 400, rien n’est écrit', async (_n, corps) => {
    contexte('ADMIN', 'orgA', 'PER_ORG')
    expect((await PUT(req('PUT', corps))).status).toBe(400)
    expect(m.upsert).not.toHaveBeenCalled()
  })
})

describe('GET /api/configuration', () => {
  it('ne renvoie que les échelles, et `modifiable` selon la cible', async () => {
    contexte('ADMIN', 'orgA', 'SHARED')
    const corps = await (await GET(req('GET'))).json()
    expect(Object.keys(corps).sort()).toEqual(['echelleGravite', 'echelleVraisemblance', 'matriceMode', 'matriceQualitative', 'modifiable', 'nbNiveaux', 'seuilsMatrice'])
    expect(corps.modifiable).toBe(false)
    contexte('ADMIN', 'orgA', 'PER_ORG')
    expect((await (await GET(req('GET'))).json()).modifiable).toBe(true)
    contexte('SUPER_ADMIN', null, 'SHARED')
    expect((await (await GET(req('GET'))).json()).modifiable).toBe(true)
  })
})

describe('/api/admin/organization-config — sans organisation active', () => {
  it('PUT par un ADMIN d’instance sans appartenance : 400, la configuration racine n’est pas touchée', async () => {
    contexte('ADMIN', null, 'SHARED')
    expect((await PUT_ORG(req('PUT', { conseilsAteliersActive: false }))).status).toBe(400)
    expect(m.orgUpsert).not.toHaveBeenCalled()
  })
  it('GET : valeurs par défaut, jamais la configuration de l’organisation « global »', async () => {
    contexte('ANALYSTE', null, 'SHARED')
    m.orgCfg.mockResolvedValue({})
    await GET_ORG(req('GET')).catch(() => null)
    expect(m.orgCfg).toHaveBeenCalledWith(null)
  })
})
