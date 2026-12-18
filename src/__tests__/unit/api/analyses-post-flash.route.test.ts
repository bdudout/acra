// Analyse express (démarche Flash) : création sans secteur ni pattern ; autres créations inchangées.
import { it, expect, vi, beforeEach, describe } from 'vitest'

const create = vi.hoisted(() => vi.fn(async (a: { data: Record<string, unknown> }) => ({ id: 'new', ...a.data })))
vi.mock('@/lib/with-access.server', () => ({ withAccess: (_o: unknown, h: (req: unknown, ctx: unknown) => unknown) => (req: unknown) => h(req, { user: { id: 'u1', role: 'ANALYSTE' } }) }))
vi.mock('@/lib/prisma', () => ({ prisma: { analyse: { create, findFirst: vi.fn(), findMany: vi.fn() }, sourceRisque: { createMany: vi.fn() } } }))
vi.mock('@/lib/analyse-create-guard.server', () => ({ checkAnalyseCreation: vi.fn(async () => ({ ok: true, organizationId: 'org1', scope: { visibleOrgIds: ['org1'], isSuperAdmin: false } })) }))
vi.mock('@/lib/org-config.server', () => ({ getOrgConfig: vi.fn(async () => ({ patternsArchiMax: 3, petiteStructure: false, projets360Active: false, qualificationQuestionnaire: false })) }))
vi.mock('@/lib/interfaces-config.server', () => ({ getActiveMethodes: vi.fn(async () => ['EBIOS_RM']) }))
vi.mock('@/lib/org-context.server', () => ({ getAnalyseScope: vi.fn() }))
vi.mock('@/lib/projet360.server', () => ({ populateProjet360: vi.fn() }))
vi.mock('@/lib/analyses-summary.server', () => ({ withRiskSummary: vi.fn(async (x: unknown) => x) }))
vi.mock('@/lib/logger', () => ({ auditLog: vi.fn(), getClientIp: vi.fn() }))
vi.mock('@/lib/i18n', () => ({ getServerLocale: vi.fn(async () => 'fr'), getServerT: vi.fn(async () => ({})) }))

import { POST } from '@/app/api/analyses/route'

const post = (body: unknown) => (POST as unknown as (r: unknown) => Promise<Response>)({ json: async () => body, headers: new Headers() })
beforeEach(() => { create.mockClear() })

describe('POST /api/analyses — démarche Flash', () => {
  it('flash sans secteur ni pattern : 201, organisation de la session', async () => {
    const res = await post({ nom: 'X', demarcheFlash: true })
    expect(res.status).toBe(201)
    expect(create).toHaveBeenCalledWith(expect.objectContaining({ data: expect.objectContaining({ organizationId: 'org1', demarcheFlash: true }) }))
  })
  it('sans flash et sans secteur : 400 sector_required (inchangé)', async () => {
    const res = await post({ nom: 'X' })
    expect(res.status).toBe(400)
    expect((await res.json()).error).toBe('sector_required')
    expect(create).not.toHaveBeenCalled()
  })
  it('flash avec patterns valides : normalisés (inconnus ignorés, doublons retirés)', async () => {
    const res = await post({ nom: 'X', demarcheFlash: true, secteur: 'Banque', patternsArchi: ['DMZ', 'DMZ', 'PIRATE'] })
    expect(res.status).toBe(201)
    expect(create).toHaveBeenCalledWith(expect.objectContaining({ data: expect.objectContaining({ patternsArchi: ['DMZ'] }) }))
  })
  it('flash marqué socle : secteur toujours exigé (les analyses dérivées héritent du contexte)', async () => {
    const res = await post({ nom: 'X', demarcheFlash: true, isSocle: true })
    expect(res.status).toBe(400)
    expect((await res.json()).error).toBe('sector_required')
    expect(create).not.toHaveBeenCalled()
  })
  it('flash avec trop de patterns : toujours refusé (patterns_too_many)', async () => {
    const res = await post({ nom: 'X', demarcheFlash: true, patternsArchi: ['EXPOSITION_INTERNET', 'DMZ', 'ZONE_CONFIANCE', 'ACCES_DISTANT'] })
    expect(res.status).toBe(400)
    expect((await res.json()).error).toBe('patterns_too_many')
  })
})
