// D14 — options golden réglées par l'ADMIN de l'organisation ACTIVE via la route de configuration existante :
// stockées dans rapportsConfig.optionsGolden (sans migration), autres clés conservées, journal avant / après.
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { OPTIONS_GOLDEN_DEFAUT } from '@/lib/options-golden'

const m = vi.hoisted(() => ({ scope: vi.fn(), cfg: vi.fn(), propre: vi.fn(), upsert: vi.fn(), cond: vi.fn(), audit: vi.fn() }))
vi.mock('next-auth', () => ({ getServerSession: vi.fn(async () => ({ user: { id: 'u1', role: 'ANALYSTE' } })) }))
vi.mock('@/lib/auth', () => ({ authOptions: {} }))
vi.mock('@/lib/prisma', () => ({ prisma: { organizationConfig: { findUnique: m.propre }, configuration: { findUnique: vi.fn(async () => null) } } }))
vi.mock('@/lib/org-context.server', () => ({ getAnalyseScope: m.scope }))
vi.mock('@/lib/org-config.server', () => ({ getOrgConfig: m.cfg, upsertOrgConfig: m.upsert, upsertOrgConfigSiInchange: m.cond }))
vi.mock('@/lib/logger', () => ({ auditLog: m.audit }))
vi.mock('@/lib/rate-limit', () => ({ LIMIT_SEARCH: { limit: 60, windowMs: 60_000 }, LIMIT_API_WRITE: { limit: 30, windowMs: 60_000 }, rateLimit: vi.fn(() => ({ allowed: true })), rateLimitHeaders: vi.fn() }))

import { GET, PUT } from '@/app/api/admin/organization-config/route'

const put = (body: unknown) => PUT(new Request('http://x/api/admin/organization-config', { method: 'PUT', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }) as never, { params: Promise.resolve({}) })

beforeEach(() => {
  vi.clearAllMocks()
  m.scope.mockResolvedValue({ activeOrgId: 'orgA', role: 'ADMIN' })
  m.cfg.mockResolvedValue({ optionsGolden: OPTIONS_GOLDEN_DEFAUT })
  m.propre.mockResolvedValue({ rapportsConfig: { planifies: [{ code: 'R-TIC' }] } })
  m.upsert.mockImplementation(async (_id: string, data: object) => ({ id: 'orgA', ...data }))
  // Écriture conditionnée à la version lue : relayée vers m.upsert pour les assertions sur les données.
  m.cond.mockImplementation(async (id: string, data: object) => m.upsert(id, data))
})

describe('PUT /api/admin/organization-config — optionsGolden', () => {
  it('ADMIN : seules les options propres (déjà propres + envoyée) sont écrites, pas les valeurs héritées', async () => {
    m.cfg.mockResolvedValue({ optionsGolden: { ...OPTIONS_GOLDEN_DEFAUT, sectionsComite: ['risques'] } }) // héritée du groupe
    m.propre.mockResolvedValue({ rapportsConfig: { planifies: [{ code: 'R-TIC' }], optionsGolden: { approbationApresValidationGlobale: true } } })
    expect((await put({ optionsGolden: { qualiteReglementaire: 'AVERTISSEMENT' } })).status).toBe(200)
    expect(m.upsert).toHaveBeenCalledWith('orgA', { rapportsConfig: { planifies: [{ code: 'R-TIC' }], optionsGolden: { approbationApresValidationGlobale: true, qualiteReglementaire: 'AVERTISSEMENT' } } })
  })
  it('ADMIN : options fusionnées, écrites dans le rapportsConfig PROPRE de l\'org active, journal avant / après', async () => {
    expect((await put({ optionsGolden: { qualiteReglementaire: 'AVERTISSEMENT' } })).status).toBe(200)
    expect(m.upsert).toHaveBeenCalledWith('orgA', { rapportsConfig: { planifies: [{ code: 'R-TIC' }], optionsGolden: { qualiteReglementaire: 'AVERTISSEMENT' } } })
    expect(m.propre.mock.calls[0][0]).toMatchObject({ where: { id: 'orgA' } })
    expect(m.cfg).toHaveBeenCalledWith('orgA')
    expect(m.audit).toHaveBeenCalledWith('ORGANIZATION_CONFIG_UPDATED', expect.objectContaining({
      details: expect.objectContaining({ optionsGolden: { qualiteReglementaire: { avant: 'BLOQUANT', apres: 'AVERTISSEMENT' } } }),
    }))
  })
  it('non ADMIN dans l\'organisation active → 403, rien n\'est écrit', async () => {
    m.scope.mockResolvedValue({ activeOrgId: 'orgA', role: 'RSSI' })
    expect((await put({ optionsGolden: { approbationApresValidationGlobale: true } })).status).toBe(403)
    expect(m.upsert).not.toHaveBeenCalled()
  })
  it('optionsGolden invalide → ignoré (aucune donnée à mettre à jour)', async () => {
    expect((await put({ optionsGolden: 'x' })).status).toBe(400)
  })
})

describe('PUT optionsGolden — écritures concurrentes', () => {
  it('écriture conditionnée à la version lue (updatedAt) ; modifiée entre-temps → 409 conflit_concurrent', async () => {
    const lu = new Date('2026-11-14T09:00:00Z')
    m.propre.mockResolvedValue({ rapportsConfig: {}, updatedAt: lu })
    await put({ optionsGolden: { qualiteReglementaire: 'AVERTISSEMENT' } })
    expect(m.cond.mock.calls[0][2]).toEqual(lu)
    m.cond.mockResolvedValue(null)
    const res = await put({ optionsGolden: { qualiteReglementaire: 'AVERTISSEMENT' } })
    expect(res.status).toBe(409)
    expect(await res.json()).toEqual({ error: 'conflit_concurrent' })
  })
})

describe('GET /api/admin/organization-config — optionsGolden', () => {
  it('renvoie les options effectives', async () => {
    m.cfg.mockResolvedValue({ optionsGolden: { ...OPTIONS_GOLDEN_DEFAUT, sectionsComite: ['risques'] } })
    const j = await (await GET(new Request('http://x') as never, { params: Promise.resolve({}) })).json()
    expect(j.optionsGolden.sectionsComite).toEqual(['risques'])
  })
})
