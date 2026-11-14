/** GET /api/v1/{risks,controls,incidents} : réponse historique inchangée, enveloppe commune en opt-in (?enveloppe=1). */
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { NextRequest } from 'next/server'

const m = vi.hoisted(() => ({
  auth: vi.fn(),
  risk: { findMany: vi.fn(), groupBy: vi.fn() },
  incident: { findMany: vi.fn(), groupBy: vi.fn() },
  controle: { findMany: vi.fn() },
  arrangementTic: { groupBy: vi.fn() },
}))
vi.mock('@/lib/api-auth.server', () => ({ authenticateApiRequest: m.auth }))
vi.mock('@/lib/prisma', () => ({ prisma: { riskItem: m.risk, incident: m.incident, controle: m.controle, arrangementTic: m.arrangementTic } }))
vi.mock('@/lib/org-config.server', () => ({ getOrgConfig: vi.fn() }))
vi.mock('@/lib/incident-import.server', () => ({ creerIncidentsEnMasse: vi.fn() }))
vi.mock('@/lib/rate-limit', () => ({ rateLimit: vi.fn(), LIMIT_API_WRITE: { limit: 30, windowMs: 60000 } }))
vi.mock('@/lib/logger', () => ({ auditLog: vi.fn(), getClientIp: () => '127.0.0.1' }))

import { DOMAINES } from '@/lib/mcp/domaines'
import { domaineDeRouteV1 } from '@/lib/api-v1-openapi'
import { GET as getRisks } from '@/app/api/v1/risks/route'
import { GET as getControls } from '@/app/api/v1/controls/route'
import { GET as getIncidents } from '@/app/api/v1/incidents/route'
import { GET as getOpenApi } from '@/app/api/v1/openapi.json/route'

const req = (path: string) => new NextRequest(`http://x/api/v1${path}`)
const cree = new Date('2026-01-01T00:00:00Z')
const risque = { id: 'r1', intitule: 'Fuite', description: null, taxonomieCode: 'CYB', familleRisqueTic: null, proprietaire: 'RSSI', graviteInherente: 3, vraisemblanceInherente: 2, graviteResiduelle: 2, vraisemblanceResiduelle: 1, statut: 'OUVERT', createdAt: cree }
const incident = { id: 'i1', intitule: 'Panne', description: null, statut: 'OUVERT', taxonomieCode: null, entite: null, dateSurvenance: null, dateDetection: null, montantBrut: 100, recuperations: 40, createdAt: cree }
const controle = { id: 'c1', intitule: 'Revue', niveau: 'N1', periodicite: 'MENSUELLE', responsable: null, actif: true, referentielCode: null, createdAt: cree, conception: null, typeControle: null, modeControle: 'MANUEL', cle: false, executions: [] }

beforeEach(() => {
  vi.clearAllMocks()
  m.auth.mockResolvedValue({ ok: true, organizationId: 'o1', scopes: ['read'], keyId: 'k1', actorUserId: 'u1' })
  m.risk.findMany.mockResolvedValue([risque])
  m.incident.findMany.mockResolvedValue([incident])
  m.controle.findMany.mockResolvedValue([controle])
  m.risk.groupBy.mockResolvedValue([{ statutQualite: 'VALIDE', contestee: false, _count: { _all: 3 } }, { statutQualite: 'BROUILLON', contestee: true, _count: { _all: 1 } }])
  m.incident.groupBy.mockResolvedValue([{ statutQualite: 'VALIDE_4_YEUX', contestee: false, _count: { _all: 2 } }])
})

const routes = [
  { nom: '/risks', get: getRisks, findMany: () => m.risk.findMany, qualite: true },
  { nom: '/controls', get: getControls, findMany: () => m.controle.findMany, qualite: false },
  { nom: '/incidents', get: getIncidents, findMany: () => m.incident.findMany, qualite: true },
] as const

describe.each(routes)('GET /api/v1$nom', ({ nom, get, findMany, qualite }) => {
  it('clé invalide → 401, aucune lecture', async () => {
    m.auth.mockResolvedValue({ ok: false, status: 401, error: 'cle_invalide' })
    const res = await get(req(`${nom}?enveloppe=1`))
    expect(res.status).toBe(401)
    expect(findMany()).not.toHaveBeenCalled()
  })
  it('sans enveloppe : forme historique { data, count } strictement inchangée, sans requête de qualité', async () => {
    const res = await get(req(nom))
    const body = await res.json()
    expect(Object.keys(body).sort()).toEqual(['count', 'data'])
    expect(body.count).toBe(1)
    expect(body.data).toHaveLength(1)
    expect(m.risk.groupBy).not.toHaveBeenCalled()
    expect(m.incident.groupBy).not.toHaveBeenCalled()
  })
  it('avec enveloppe=1 : mêmes données dans l’enveloppe commune, organisation de la clé', async () => {
    const brut = await (await get(req(nom))).json()
    const res = await get(req(`${nom}?enveloppe=1`))
    const body = await res.json()
    expect(body.data).toEqual(brut.data)
    expect(body).toMatchObject({ page: 1, taille: 1, total: 1, tronque: false, source: { organisation: 'o1', edition: null } })
    expect(typeof body.asOf).toBe('string')
    expect('count' in body).toBe(false)
    if (qualite) expect(body.qualite).not.toBeNull()
    else expect(body.qualite).toBeNull()
  })
  it('registre : le domaine de la route porte le schéma exact des éléments et le modèle de qualité', async () => {
    const dom = domaineDeRouteV1(DOMAINES, nom)
    expect(dom, nom).toBeDefined()
    expect(dom!.qualite !== null).toBe(qualite)
    const body = await (await get(req(nom))).json()
    const proprietes = Object.keys((dom!.api!.element as { properties: Record<string, unknown> }).properties).sort()
    expect(Object.keys(body.data[0]).sort()).toEqual(proprietes)
  })
  it('isolation : lecture et comptage qualité bornés à l’organisation de la clé', async () => {
    m.auth.mockResolvedValue({ ok: true, organizationId: 'o2', scopes: ['read'], keyId: 'k2', actorUserId: null })
    const body = await (await get(req(`${nom}?enveloppe=1`))).json()
    expect(findMany().mock.calls[0][0].where).toEqual({ organizationId: 'o2' })
    expect(body.source.organisation).toBe('o2')
    for (const g of [m.risk.groupBy, m.incident.groupBy]) for (const c of g.mock.calls) expect(c[0].where).toEqual({ organizationId: 'o2' })
    const groupBy = nom === '/risks' ? m.risk.groupBy : nom === '/incidents' ? m.incident.groupBy : null
    if (groupBy) expect(groupBy).toHaveBeenCalledWith(expect.objectContaining({ where: expect.objectContaining({ organizationId: 'o2' }) }))
  })
})

describe('qualité de l’enveloppe', () => {
  it('risques : répartition par statut qualité', async () => {
    const body = await (await getRisks(req('/risks?enveloppe=1'))).json()
    expect(body.qualite).toEqual({ brouillon: 1, valide: 3, valide4yeux: 0, contestees: 1 })
  })
  it('liste vide : total 0 et taille 0 (pas de borne 1–200 en v1)', async () => {
    m.incident.findMany.mockResolvedValue([])
    const body = await (await getIncidents(req('/incidents?enveloppe=1'))).json()
    expect(body.data).toEqual([])
    expect(body.total).toBe(0)
    expect(body.taille).toBe(0)
  })
  it('liste de plus de 200 éléments : taille = nombre réel renvoyé', async () => {
    m.incident.findMany.mockResolvedValue(Array.from({ length: 250 }, (_, i) => ({ ...incident, id: `i${i}` })))
    const body = await (await getIncidents(req('/incidents?enveloppe=1'))).json()
    expect(body.data).toHaveLength(250)
    expect(body).toMatchObject({ taille: 250, total: 250, tronque: false })
  })
})

describe('GET /api/v1/openapi.json', () => {
  it('document OpenAPI généré depuis le registre, contrat 3.0.3 / 1.0.0 conservé, public', async () => {
    const res = await getOpenApi()
    expect(res.status).toBe(200)
    const doc = await res.json()
    expect(doc.openapi).toBe('3.0.3')
    expect(doc.info.version).toBe('1.0.0')
    expect(doc.paths['/risks'].get.parameters.some((p: { name: string }) => p.name === 'enveloppe')).toBe(true)
    expect(m.auth).not.toHaveBeenCalled()
  })
})
