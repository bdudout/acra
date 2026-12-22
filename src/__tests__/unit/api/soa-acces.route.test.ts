// Arbitrage 1.0.6 (LOT 2) : téléchargement de la SoA — rôles en lecture seule (Lecteur, Métier) refusés par défaut,
// autorisés si l'ADMIN de l'organisation active l'option ; décision sur le rôle EFFECTIF dans l'organisation de la SoA.
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { NextRequest } from 'next/server'

const m = vi.hoisted(() => ({ session: vi.fn(), scope: vi.fn(), eff: vi.fn(), cfg: vi.fn(), refs: vi.fn() }))
vi.mock('next-auth', () => ({ getServerSession: m.session }))
vi.mock('@/lib/auth', () => ({ authOptions: {} }))
vi.mock('@/lib/org-context.server', () => ({ getAnalyseScope: m.scope, getEffectiveRoleForOrg: m.eff }))
vi.mock('@/lib/org-config.server', () => ({ getOrgConfig: m.cfg }))
vi.mock('@/lib/referentiel.server', () => ({ listReferentiels: m.refs, getExigencesFor: vi.fn(async () => []) }))
vi.mock('@/lib/i18n', () => ({ getServerT: vi.fn(async () => ({ soa: {}, conformite: { statuts: {} } })), getServerLocale: vi.fn(async () => 'fr') }))
vi.mock('@/lib/prisma', () => ({ prisma: { conformite: { findUnique: vi.fn(async () => null) } } }))

import { GET } from '@/app/api/organizations/[orgId]/conformite/soa/route'

const get = () => GET(new NextRequest('http://x/api/organizations/org1/conformite/soa?referentiel=ISO27001'), { params: Promise.resolve({ orgId: 'org1' }) })
const as = (instance: string, effectif: string) => {
  m.session.mockResolvedValue({ user: { id: 'u1', role: instance } })
  m.scope.mockResolvedValue({ activeOrgId: 'org1', role: effectif, scope: { visibleOrgIds: ['org1'], isSuperAdmin: false } })
  m.eff.mockResolvedValue(effectif)
}

beforeEach(() => {
  vi.clearAllMocks()
  m.cfg.mockResolvedValue({ soaLectureSeuleActive: false })
  m.refs.mockResolvedValue([]) // au-delà du contrôle d'accès : référentiel inconnu → 400
})

describe('GET SoA — droits (arbitrage 1.0.6)', () => {
  it('LECTEUR et METIER : 403 SOA_LECTURE_SEULE par défaut', async () => {
    for (const r of ['LECTEUR', 'METIER']) {
      as(r, r)
      const res = await get()
      expect(res.status).toBe(403)
      expect((await res.json()).error).toBe('SOA_LECTURE_SEULE')
    }
    expect(m.refs).not.toHaveBeenCalled()
  })
  it('option activée par l’ADMIN : LECTEUR et METIER passent le contrôle', async () => {
    m.cfg.mockResolvedValue({ soaLectureSeuleActive: true })
    for (const r of ['LECTEUR', 'METIER']) {
      as(r, r)
      expect((await get()).status).toBe(400)
    }
  })
  it('RSSI, RISK_MANAGER, ADMIN, DPO, CONFORMITE, CONTROLEUR, AUDITEUR, ANALYSTE : droit conservé', async () => {
    for (const r of ['RSSI', 'RISK_MANAGER', 'ADMIN', 'DPO', 'CONFORMITE', 'CONTROLEUR', 'AUDITEUR', 'ANALYSTE']) {
      as(r, r)
      expect((await get()).status).toBe(400)
    }
  })
  it('rôle EFFECTIF dans l’organisation : RSSI d’instance mais Lecteur de l’organisation → refusé', async () => {
    as('RSSI', 'LECTEUR')
    expect((await get()).status).toBe(403)
  })
  it('organisation hors périmètre : 403 inchangé (avant toute lecture de configuration)', async () => {
    as('RSSI', 'RSSI')
    m.scope.mockResolvedValue({ activeOrgId: 'org2', role: 'RSSI', scope: { visibleOrgIds: ['org2'], isSuperAdmin: false } })
    expect((await get()).status).toBe(403)
    expect(m.cfg).not.toHaveBeenCalled()
  })
})
