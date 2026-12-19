/** Lot G3b — éditions arrêtées : garde qualité du R-TIC (création, régénération, cron), comparaison N vs N-1. */
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { NextRequest } from 'next/server'

const m = vi.hoisted(() => ({
  session: vi.fn(), scope: vi.fn(), config: vi.fn(), findMany: vi.fn(), findFirst: vi.fn(), create: vi.fn(), updateMany: vi.fn(),
  gen: vi.fn(), audit: vi.fn(), rl: vi.fn(), orgs: vi.fn(), admin: vi.fn(), auditFind: vi.fn(),
}))
vi.mock('next-auth', () => ({ getServerSession: m.session }))
vi.mock('@/lib/auth', () => ({ authOptions: {} }))
vi.mock('@/lib/prisma', () => ({ prisma: {
  rapportEdition: { findMany: m.findMany, findFirst: m.findFirst, create: m.create, updateMany: m.updateMany },
  organizationConfig: { findMany: m.orgs }, orgMembership: { findFirst: m.admin }, auditLog: { findFirst: m.auditFind },
} }))
vi.mock('@/lib/org-context.server', () => ({ getAnalyseScope: m.scope }))
vi.mock('@/lib/org-config.server', () => ({ getOrgConfig: m.config }))
vi.mock('@/lib/rapports.server', () => ({ genererContenuRapport: m.gen }))
vi.mock('@/lib/rapport-diffusion.server', () => ({ diffuserRapport: vi.fn() }))
vi.mock('@/lib/logger', () => ({ auditLog: m.audit, getClientIp: () => '127.0.0.1' }))
vi.mock('@/lib/rate-limit', () => ({ rateLimit: m.rl, rateLimitHeaders: () => ({}), LIMIT_API_WRITE: { limit: 30, windowMs: 60000 } }))
vi.mock('@/lib/taches.server', () => ({ executerTache: (_t: string, _d: string, fn: () => Promise<Response>) => fn() }))
vi.mock('@/lib/cron-verrou.server', () => ({ avecVerrouCron: async (_t: string, fn: () => Promise<unknown>) => ({ execute: true, resultat: await fn() }) }))

import { EditionBloqueeQualite } from '@/lib/rapport-arretes'
import { GET as GET_LISTE, POST as POST_LISTE } from '@/app/api/rapports/route'
import { GET as GET_ID, PATCH as PATCH_ID } from '@/app/api/rapports/[id]/route'
import { POST as CRON } from '@/app/api/cron/rapports-planifies/route'

const NO_PARAMS = { params: Promise.resolve({}) }
const ID = { params: Promise.resolve({ id: 'e2' }) }
const json = (url: string, method: string, body: unknown) => new NextRequest(url, { method, body: JSON.stringify(body), headers: { 'content-type': 'application/json' } })
const BLOQUANT = { id: 'a1', type: 'CONTRAT_TIC' as const, libelle: 'C-1 — X', raison: 'non_valide' as const, href: '/registre-tic#contrat-a1' }
const bloque = () => m.gen.mockRejectedValue(new EditionBloqueeQualite([BLOQUANT]))
const kpis = (v: number) => ({ code: 'R-TIC', sections: [{ id: 'tic_synthese', blocs: [{ type: 'kpis', items: [{ cle: 'tic.arrangements', valeur: v }] }] }] })
const edition = (o = {}) => ({ id: 'e2', organizationId: 'o1', code: 'R-TIC', statut: 'BROUILLON', createdById: 'u1', periodeDebut: new Date('2026-01-01'), periodeFin: new Date('2026-12-31'), langue: 'fr', contenu: kpis(5), ...o })

beforeEach(() => {
  vi.clearAllMocks()
  m.session.mockResolvedValue({ user: { id: 'u2', role: 'ANALYSTE' } })
  m.scope.mockResolvedValue({ activeOrgId: 'o1', role: 'RSSI' })
  m.config.mockResolvedValue({ rapportsGrcActive: true, reglementaireActive: true, secondeLigneActive: true })
  m.gen.mockResolvedValue(kpis(5))
  m.create.mockImplementation(async (a: { data: object }) => ({ id: 'e2', ...a.data }))
  m.updateMany.mockResolvedValue({ count: 1 })
  m.rl.mockResolvedValue({ allowed: true, remaining: 10, resetAt: 0 })
  m.findFirst.mockResolvedValue(edition())
})

describe('POST /api/rapports — R-TIC bloqué par la qualité', () => {
  const post = () => POST_LISTE(json('http://x/api/rapports', 'POST', { code: 'R-TIC', periode: { debut: '2026-01-01', fin: '2026-12-31' } }), NO_PARAMS)
  it('409 edition_bloquee_qualite avec la liste et les liens ; rien n\'est créé', async () => {
    bloque()
    const res = await post()
    expect(res.status).toBe(409)
    expect(await res.json()).toEqual({ error: 'edition_bloquee_qualite', bloquants: [BLOQUANT] })
    expect(m.gen.mock.calls[0].slice(0, 2)).toEqual(['R-TIC', 'o1'])
    expect(m.create).not.toHaveBeenCalled()
  })
  it('sans objet bloquant : brouillon créé et journalisé', async () => {
    const res = await post()
    expect(res.status).toBe(201)
    expect(m.create.mock.calls[0][0].data).toMatchObject({ organizationId: 'o1', code: 'R-TIC', statut: 'BROUILLON' })
    expect(m.audit).toHaveBeenCalledWith('ORGANIZATION_CONFIG_UPDATED', expect.objectContaining({ details: expect.objectContaining({ action: 'generer', code: 'R-TIC' }) }))
  })
  it('module réglementaire inactif : rapport indisponible', async () => {
    m.config.mockResolvedValue({ rapportsGrcActive: true, reglementaireActive: false })
    expect((await post()).status).toBe(400)
  })
})

describe('D14d — arrêté réglementaire sans le module Rapports GRC', () => {
  const sansGrc = () => m.config.mockResolvedValue({ rapportsGrcActive: false, reglementaireActive: true })
  it('liste : seules les éditions des rapports disponibles (R-TIC) sont renvoyées', async () => {
    sansGrc()
    const toutes = [{ id: 'e1', code: 'R-TIC' }, { id: 'e2', code: 'R-INC-1' }]
    m.findMany.mockImplementation(async (a: { where: { code?: { in: string[] } } }) => toutes.filter(e => !a.where.code || a.where.code.in.includes(e.code)))
    const j = await (await GET_LISTE(new NextRequest('http://x/api/rapports'), NO_PARAMS)).json()
    expect(j.editions.map((e: { code: string }) => e.code)).toEqual(['R-TIC'])
    m.config.mockResolvedValue({ rapportsGrcActive: true, reglementaireActive: true })
    const k = await (await GET_LISTE(new NextRequest('http://x/api/rapports'), NO_PARAMS)).json()
    expect(k.editions).toHaveLength(2)
  })
  it('liste accessible, seul R-TIC disponible ; génération possible', async () => {
    sansGrc(); m.findMany.mockResolvedValue([])
    const res = await GET_LISTE(new NextRequest('http://x/api/rapports'), NO_PARAMS)
    expect(res.status).toBe(200)
    expect((await res.json()).disponibles.map((r: { code: string }) => r.code)).toEqual(['R-TIC'])
    expect((await POST_LISTE(json('http://x/api/rapports', 'POST', { code: 'R-TIC', periode: { debut: '2026-01-01', fin: '2026-12-31' } }), NO_PARAMS)).status).toBe(201)
  })
  it('édition R-TIC lisible ; édition d\'un autre rapport → 404 module_inactif', async () => {
    sansGrc()
    m.findFirst.mockResolvedValueOnce(edition()).mockResolvedValueOnce(null)
    expect((await GET_ID(new NextRequest('http://x'), ID)).status).toBe(200)
    m.findFirst.mockReset(); m.findFirst.mockResolvedValue(edition({ code: 'R-INC-1' }))
    const res = await GET_ID(new NextRequest('http://x'), ID)
    expect(res.status).toBe(404)
    expect(await res.json()).toEqual({ error: 'module_inactif' })
  })
  it('ni Rapports GRC ni réglementaire : 404 module_inactif', async () => {
    m.config.mockResolvedValue({ rapportsGrcActive: false, reglementaireActive: false })
    expect((await GET_LISTE(new NextRequest('http://x/api/rapports'), NO_PARAMS)).status).toBe(404)
    expect((await GET_ID(new NextRequest('http://x'), ID)).status).toBe(404)
  })
})

describe('PATCH REGENERER — R-TIC bloqué', () => {
  it('409 avec la liste, contenu inchangé', async () => {
    bloque()
    const res = await PATCH_ID(json('http://x/api/rapports/e2', 'PATCH', { action: 'REGENERER' }), ID)
    expect(res.status).toBe(409)
    expect((await res.json()).bloquants).toEqual([BLOQUANT])
    expect(m.updateMany).not.toHaveBeenCalled()
  })
  it('transitions de statut : aucune garde qualité (l\'édition est déjà figée)', async () => {
    bloque()
    const res = await PATCH_ID(json('http://x/api/rapports/e2', 'PATCH', { action: 'RELU' }), ID)
    expect(res.status).toBe(200)
    expect(m.gen).not.toHaveBeenCalled()
  })
})

describe('GET /api/rapports/[id] — comparaison N vs N-1', () => {
  it('édition précédente du même code (même org, période antérieure, VALIDE ou DIFFUSE) et deltas', async () => {
    m.findFirst.mockResolvedValueOnce(edition()).mockResolvedValueOnce({ id: 'e1', statut: 'DIFFUSE', periodeDebut: new Date('2025-01-01'), periodeFin: new Date('2025-12-31'), contenu: kpis(3) })
    const j = await (await GET_ID(new NextRequest('http://x'), ID)).json()
    expect(m.findFirst.mock.calls[1][0].where).toEqual({ organizationId: 'o1', code: 'R-TIC', statut: { in: ['VALIDE', 'DIFFUSE'] }, periodeFin: { lt: new Date('2026-01-01') }, id: { not: 'e2' } })
    expect(j.precedente).toMatchObject({ id: 'e1', statut: 'DIFFUSE' })
    expect(j.precedente.contenu).toBeUndefined()
    expect(j.deltas).toEqual({ 'tic_synthese.tic.arrangements': { actuel: 5, precedent: 3, delta: 2 } })
  })
  it('sans édition précédente : precedente null, deltas vides', async () => {
    m.findFirst.mockResolvedValueOnce(edition()).mockResolvedValueOnce(null)
    const j = await (await GET_ID(new NextRequest('http://x'), ID)).json()
    expect(j.precedente).toBeNull()
    expect(j.deltas).toEqual({})
  })
})

describe('cron rapports-planifies — R-TIC annuel', () => {
  const req = () => new NextRequest('http://x/api/cron/rapports-planifies', { method: 'POST', headers: { authorization: 'Bearer s3cret-s3cret-s3cret' } })
  beforeEach(() => {
    process.env.CRON_SECRET = 's3cret-s3cret-s3cret'
    m.orgs.mockResolvedValue([{ id: 'o1', rapportsConfig: { planifies: [{ code: 'R-TIC' }] } }])
    m.findMany.mockResolvedValue([])
    m.admin.mockResolvedValue({ userId: 'admin1' })
  })
  it('janvier : brouillon de l\'année précédente (fréquence par défaut du catalogue), jamais diffusé', async () => {
    vi.useFakeTimers(); vi.setSystemTime(new Date('2027-01-02T05:00:00Z'))
    const j = await (await CRON(req())).json()
    vi.useRealTimers()
    expect(j).toEqual({ ok: true, orgs: 1, created: 1, bloques: 0 })
    expect(m.create.mock.calls[0][0].data).toMatchObject({ code: 'R-TIC', statut: 'BROUILLON', periodeDebut: new Date('2026-01-01T00:00:00Z'), periodeFin: new Date('2026-12-31T00:00:00Z') })
  })
  it('R-TIC bloqué : sauté, compté et journalisé, sans erreur', async () => {
    bloque()
    vi.useFakeTimers(); vi.setSystemTime(new Date('2027-01-02T05:00:00Z'))
    const res = await CRON(req())
    vi.useRealTimers()
    expect(res.status).toBe(200)
    expect(await res.json()).toEqual({ ok: true, orgs: 1, created: 0, bloques: 1 })
    expect(m.create).not.toHaveBeenCalled()
    expect(m.audit).toHaveBeenCalledWith('ORGANIZATION_CONFIG_UPDATED', expect.objectContaining({
      organizationId: 'o1', details: expect.objectContaining({ scope: 'rapport', action: 'planification_bloquee_qualite', code: 'R-TIC', bloquants: 1 }),
    }))
  })
  it('D14e : une seule entrée de journal au moment du blocage (marqueur stable, pas une par jour)', async () => {
    bloque()
    vi.useFakeTimers(); vi.setSystemTime(new Date('2027-01-02T05:00:00Z'))
    m.auditFind.mockResolvedValue(null)
    await CRON(req())
    expect(m.audit).toHaveBeenCalledWith('ORGANIZATION_CONFIG_UPDATED', expect.objectContaining({ targetType: 'rapport-arrete-bloque', targetId: 'R-TIC:2026-01-01:2026-12-31' }))
    expect(m.auditFind.mock.calls[0][0].where).toEqual({ organizationId: 'o1', action: 'ORGANIZATION_CONFIG_UPDATED', targetType: 'rapport-arrete-bloque', targetId: 'R-TIC:2026-01-01:2026-12-31' })
    m.audit.mockClear(); m.auditFind.mockResolvedValue({ id: 'log1' })
    vi.setSystemTime(new Date('2027-01-03T05:00:00Z'))
    expect(await (await CRON(req())).json()).toEqual({ ok: true, orgs: 1, created: 0, bloques: 1 })
    vi.useRealTimers()
    expect(m.audit).not.toHaveBeenCalled()
  })
  it('rattrapage : R-TIC toujours manquant en juin → généré dès que les données sont validées ; idempotent', async () => {
    vi.useFakeTimers(); vi.setSystemTime(new Date('2027-06-15T05:00:00Z'))
    expect(await (await CRON(req())).json()).toEqual({ ok: true, orgs: 1, created: 1, bloques: 0 })
    m.findMany.mockResolvedValue([{ code: 'R-TIC', periodeDebut: new Date('2026-01-01'), periodeFin: new Date('2026-12-31') }])
    expect(await (await CRON(req())).json()).toEqual({ ok: true, orgs: 1, created: 0, bloques: 0 })
    vi.useRealTimers()
    expect(m.create).toHaveBeenCalledTimes(1)
  })
})
