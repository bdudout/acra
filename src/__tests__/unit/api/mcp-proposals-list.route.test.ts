// File d'entrée MCP (GET /api/mcp-proposals) : propositions EN_ATTENTE de l'organisation active, sans les échues
// (le cron les passera en EXPIREE), avec leur nature et leur échéance. Filtres facultatifs combinés au filtre de
// droits (MCP-4, cf. mcp-proposals-droits.route.test.ts) : where = { organizationId, filtres…, AND: [échéance, droits] }.
import { describe, it, expect, vi, beforeEach } from 'vitest'

const m = vi.hoisted(() => ({ findMany: vi.fn(), analyses: vi.fn(async () => []), org: vi.fn(async () => null) }))
vi.mock('next-auth', () => ({ getServerSession: vi.fn(async () => ({ user: { id: 'u1', role: 'ADMIN' } })) }))
vi.mock('@/lib/auth', () => ({ authOptions: {} }))
vi.mock('@/lib/org-context.server', () => ({ getAnalyseScope: vi.fn(async () => ({ activeOrgId: 'orgA' })), roleSurRessource: vi.fn(async () => 'ADMIN') }))
vi.mock('@/lib/org-config.server', () => ({ optionsStructure: vi.fn(async () => ({ petiteStructure: false })) }))
vi.mock('@/lib/prisma', () => ({ prisma: { mcpProposal: { findMany: m.findMany, updateMany: vi.fn(async () => ({ count: 0 })) }, analyse: { findMany: m.analyses }, organization: { findUnique: m.org } } }))

import { GET } from '@/app/api/mcp-proposals/route'

beforeEach(() => { m.findMany.mockReset() })

describe('GET /api/mcp-proposals', () => {
  it('borne à l’organisation active, exclut les propositions échues, expose nature et échéance', async () => {
    const exp = new Date('2026-12-14T00:00:00Z')
    m.findMany.mockResolvedValue([{ id: 'p1', type: 'pssi', nature: 'LOT', targetType: 'ORGANISATION', targetId: 'orgB', payload: {}, createdAt: new Date(), expiresAt: exp, apiKeyId: null }])
    const res = await GET(new Request('http://x/api/mcp-proposals'))
    const where = m.findMany.mock.calls[0][0].where
    expect(where.organizationId).toBe('orgA')
    expect(where.AND[0].statut).toBe('EN_ATTENTE')
    expect(where.AND[0].OR).toEqual([{ expiresAt: null }, { expiresAt: { gte: expect.any(Date) } }])
    const { proposals } = await res.json()
    expect(proposals[0]).toMatchObject({ id: 'p1', nature: 'LOT', expiresAt: exp.toISOString() })
  })

  const get = (qs: string) => GET(new Request(`http://x/api/mcp-proposals${qs}`))
  const lastWhere = () => m.findMany.mock.calls[0][0].where
  const echeance = () => lastWhere().AND[0]

  it('filtres nature, type, ancre (targetType) et émetteur ajoutés au where scopé à l’organisation', async () => {
    m.findMany.mockResolvedValue([])
    await get('?nature=LOT&type=pssi&ancre=ANALYSE&emetteur=key1')
    expect(lastWhere()).toMatchObject({ organizationId: 'orgA', nature: 'LOT', type: 'pssi', targetType: 'ANALYSE', apiKeyId: 'key1' })
    expect(echeance().statut).toBe('EN_ATTENTE')
  })

  it('valeurs inconnues ignorées (nature, statut) ', async () => {
    m.findMany.mockResolvedValue([])
    await get('?nature=BIDON&statut=BIDON&type=%7B%22x%22%3A1%7D')
    const w = lastWhere()
    expect(w.nature).toBeUndefined()
    expect(w.type).toBeUndefined()
    expect(echeance().statut).toBe('EN_ATTENTE')
    expect(w.organizationId).toBe('orgA')
  })

  it('statut ACCEPTEE / REJETEE : filtre direct, sans condition d’échéance', async () => {
    m.findMany.mockResolvedValue([])
    await get('?statut=ACCEPTEE')
    expect(echeance()).toEqual({ statut: 'ACCEPTEE' })
  })

  it('statut EXPIREE : marquées EXPIREE ou EN_ATTENTE échues', async () => {
    m.findMany.mockResolvedValue([])
    await get('?statut=EXPIREE')
    const w = echeance()
    expect(w.statut).toBeUndefined()
    expect(w.OR).toEqual([{ statut: 'EXPIREE' }, { statut: 'EN_ATTENTE', expiresAt: { lt: expect.any(Date) } }])
  })

  it('expose statut et apiKeyId pour la file', async () => {
    m.findMany.mockResolvedValue([{ id: 'p1', type: 'plan_action', nature: 'UNITAIRE', statut: 'EXPIREE', targetType: 'RISQUE', targetId: 'a', payload: {}, createdAt: new Date(), expiresAt: null, apiKeyId: 'k1' }])
    const { proposals } = await (await get('?statut=EXPIREE')).json()
    expect(proposals[0]).toMatchObject({ statut: 'EXPIREE', apiKeyId: 'k1' })
  })
})
