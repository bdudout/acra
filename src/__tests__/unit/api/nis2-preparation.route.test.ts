// PATCH /api/organizations/[orgId]/nis2 : droits par rôle effectif, isolation entre organisations, validation, option, audit.
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { NextRequest } from 'next/server'

const m = vi.hoisted(() => ({ session: vi.fn(), eff: vi.fn(), cfg: vi.fn(), upsert: vi.fn(), prepa: vi.fn(), org: vi.fn(), refs: vi.fn(), audit: vi.fn() }))
vi.mock('next-auth', () => ({ getServerSession: m.session }))
vi.mock('@/lib/auth', () => ({ authOptions: {} }))
vi.mock('@/lib/org-context.server', () => ({ getEffectiveRoleForOrg: m.eff, getAnalyseScope: vi.fn(), analyseAccessWhere: vi.fn() }))
vi.mock('@/lib/org-config.server', () => ({ getOrgConfig: m.cfg }))
vi.mock('@/lib/referentiel.server', () => ({ listReferentiels: m.refs }))
vi.mock('@/lib/i18n', () => ({ getServerLocale: vi.fn(async () => 'fr') }))
vi.mock('@/lib/logger', () => ({ auditLog: m.audit, getClientIp: () => '127.0.0.1', logger: { warn: vi.fn(), error: vi.fn(), info: vi.fn() } }))
vi.mock('@/lib/rate-limit', async o => ({ ...(await o<typeof import('@/lib/rate-limit')>()), rateLimit: vi.fn(async () => ({ allowed: true, remaining: 1, resetAt: 0 })) }))
vi.mock('@/lib/prisma', () => ({ prisma: { organization: { findUnique: m.org }, preparationNis2: { upsert: m.upsert, findUnique: m.prepa } } }))
import { PATCH } from '@/app/api/organizations/[orgId]/nis2/route'

const envoyer = (body: unknown, orgId = 'o1') => PATCH(new NextRequest(`http://x/api/organizations/${orgId}/nis2`, { method: 'PATCH', body: JSON.stringify(body) }), { params: Promise.resolve({ orgId }) })
const OK = { preEnregistreLe: '2026-12-01', contactNom: 'Alex', contactEmail: 'alex@exemple.fr' }

beforeEach(() => {
  vi.clearAllMocks()
  m.session.mockResolvedValue({ user: { id: 'u1', role: 'ANALYSTE' } })
  m.eff.mockImplementation(async (_u: string, _r: string, org: string) => (org === 'o1' ? 'RSSI' : null))
  m.cfg.mockResolvedValue({ nis2Active: true })
  m.org.mockResolvedValue({ id: 'o1' })
  m.prepa.mockResolvedValue({ statut: 'A_DETERMINER' })
  m.refs.mockResolvedValue([{ code: 'ISO27001', actif: true }, { code: 'SOC2', actif: false }])
})

describe('droits (R6)', () => {
  it.each(['ADMIN', 'RSSI', 'RISK_MANAGER', 'CONFORMITE', 'DPO', 'SUPER_ADMIN'])('%s : enregistre', async r => {
    m.eff.mockResolvedValue(r)
    expect((await envoyer(OK)).status).toBe(200)
    expect(m.upsert).toHaveBeenCalledTimes(1)
  })
  it.each(['ANALYSTE', 'LECTEUR', 'METIER', 'AUDITEUR', 'CONTROLEUR', 'DIRECTION_METIER'])('%s : 403, rien n’est écrit', async r => {
    m.eff.mockResolvedValue(r)
    expect((await envoyer(OK)).status).toBe(403)
    expect(m.upsert).not.toHaveBeenCalled()
  })
  it('sans session : 401 ; autre organisation : 403, sans rien révéler', async () => {
    expect((await envoyer(OK, 'o2')).status).toBe(403)
    m.session.mockResolvedValue(null)
    expect((await envoyer(OK)).status).toBe(401)
    expect(m.upsert).not.toHaveBeenCalled()
  })
  it('rôle d’instance RSSI mais lecteur de l’organisation : 403', async () => {
    m.session.mockResolvedValue({ user: { id: 'u1', role: 'RSSI' } }); m.eff.mockResolvedValue('LECTEUR')
    expect((await envoyer(OK)).status).toBe(403)
  })
  it('super-admin, organisation inexistante : 404', async () => {
    m.eff.mockResolvedValue('SUPER_ADMIN'); m.org.mockResolvedValue(null)
    expect((await envoyer(OK, 'zzz')).status).toBe(404)
  })
})

it('option désactivée : 403 module_inactif, rien n’est écrit (R7)', async () => {
  m.cfg.mockResolvedValue({ nis2Active: false })
  const r = await envoyer(OK)
  expect([r.status, (await r.json()).error]).toEqual([403, 'module_inactif'])
  expect(m.upsert).not.toHaveBeenCalled()
})

describe('validation', () => {
  it.each([[{ preEnregistreLe: '2999-01-01' }, 'preEnregistreLe'], [{ mesuresApprouveesLe: 'hier' }, 'mesuresApprouveesLe'], [{ contactEmail: 'x@' }, 'contactEmail'], [{ statut: 'X' }, 'statut']])('%j : 400 avec le champ', async (b, champ) => {
    const r = await envoyer(b)
    expect(r.status).toBe(400)
    expect((await r.json()).fields).toContain(champ)
    expect(m.upsert).not.toHaveBeenCalled()
  })
  it('référentiel : actif dans l’organisation seulement ; ReCyF = valeur par défaut', async () => {
    expect((await envoyer({ referentiel: 'ISO27001' })).status).toBe(200)
    expect(m.upsert.mock.calls[0][0].update).toEqual({ referentiel: 'ISO27001' })
    for (const referentiel of ['SOC2', 'INCONNU', 'CUSTOM']) expect((await envoyer({ referentiel })).status).toBe(400)
    m.refs.mockResolvedValue([{ code: 'RECYF', actif: true }])
    expect((await envoyer({ referentiel: 'RECYF' })).status).toBe(200)
  })
})

describe('écriture', () => {
  it('seuls les champs envoyés changent ; dates sans décalage', async () => {
    await envoyer(OK)
    const a = m.upsert.mock.calls[0][0]
    expect(a.where).toEqual({ organizationId: 'o1' })
    expect(a.update).toEqual({ preEnregistreLe: new Date('2026-12-01T00:00:00Z'), contactNom: 'Alex', contactEmail: 'alex@exemple.fr' })
    expect(a.create).toEqual({ organizationId: 'o1', ...a.update })
  })
  it('statut : date de confirmation posée, effacée si « à déterminer »', async () => {
    await envoyer({ statut: 'IMPORTANTE', reponses: { type: 'COMMUNAUTE_COMMUNES' } })
    expect(m.upsert.mock.calls[0][0].update).toMatchObject({ statut: 'IMPORTANTE', statutConfirmeLe: expect.any(Date), reponses: { type: 'COMMUNAUTE_COMMUNES' } })
    await envoyer({ statut: 'A_DETERMINER' })
    expect(m.upsert.mock.calls[1][0].update).toEqual({ statut: 'A_DETERMINER', statutConfirmeLe: null })
  })
  it('audit : champs et statut avant/après, jamais le nom ni l’e-mail', async () => {
    await envoyer({ ...OK, statut: 'ESSENTIELLE' })
    expect(m.audit).toHaveBeenCalledWith('NIS2_PREPARATION_UPDATED', expect.objectContaining({ userId: 'u1', userRole: 'RSSI', organizationId: 'o1', targetId: 'o1',
      details: { champs: ['preEnregistreLe', 'contactNom', 'contactEmail', 'statut'].sort(), statutAvant: 'A_DETERMINER', statutApres: 'ESSENTIELLE' } }))
    expect(JSON.stringify(m.audit.mock.calls)).not.toMatch(/Alex|exemple\.fr/)
  })
})
