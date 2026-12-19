// Rejeu 16 (fuite API) : les lectures de données de conformité d'une organisation (état courant + historique,
// suivis, traitements des écarts) suivent `peutLireDonneesConformite` sur le rôle EFFECTIF dans l'organisation visée.
// Lecteur et Métier n'y ont pas accès, même quand l'option `soaLectureSeuleActive` leur ouvre l'écran SoA restreint ;
// la 3ᵉ ligne et la direction (AUDITEUR, CONTROLEUR, DIRECTION_METIER) gardent l'historique du tableau de bord.
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { NextRequest } from 'next/server'

const m = vi.hoisted(() => ({ session: vi.fn(), scope: vi.fn(), roleRes: vi.fn(), eff: vi.fn(), cfg: vi.fn() }))
vi.mock('next-auth', () => ({ getServerSession: m.session }))
vi.mock('@/lib/auth', () => ({ authOptions: {} }))
vi.mock('@/lib/org-context.server', () => ({ getAnalyseScope: m.scope, roleSurRessource: m.roleRes, getEffectiveRoleForOrg: m.eff }))
vi.mock('@/lib/org-config.server', () => ({ getOrgConfig: m.cfg }))
vi.mock('@/lib/referentiel.server', () => ({ getExigencesFor: vi.fn(async () => []) }))
vi.mock('@/lib/i18n', () => ({ getServerLocale: vi.fn(async () => 'fr') }))
vi.mock('@/lib/prisma', () => ({
  prisma: {
    conformite: { findUnique: vi.fn(async () => null), findMany: vi.fn(async () => []) },
    conformiteTraitement: { findMany: vi.fn(async () => []) },
  },
}))

import { GET as conformite } from '@/app/api/organizations/[orgId]/conformite/route'
import { GET as suivis } from '@/app/api/organizations/[orgId]/conformite/suivis/route'
import { GET as traitements } from '@/app/api/organizations/[orgId]/conformite/traitements/route'

const ROUTES = { conformite, suivis, traitements }
const url = (name: string) => `http://x/api/organizations/org1/conformite${name === 'conformite' ? '' : `/${name}`}?referentiel=ISO27001`
const call = (name: keyof typeof ROUTES) => ROUTES[name](new NextRequest(url(name)), { params: Promise.resolve({ orgId: 'org1' }) })

const as = (instance: string, effectif: string, visibles = ['org1']) => {
  m.session.mockResolvedValue({ user: { id: 'u1', role: instance } })
  m.scope.mockResolvedValue({ activeOrgId: visibles[0], role: instance, scope: { visibleOrgIds: visibles, isSuperAdmin: false } })
  m.roleRes.mockResolvedValue(effectif)
  m.eff.mockResolvedValue(effectif)
}

beforeEach(() => {
  vi.clearAllMocks()
  m.cfg.mockResolvedValue({ soaLectureSeuleActive: true, conformiteActive: true })
})

describe.each(Object.keys(ROUTES) as (keyof typeof ROUTES)[])('GET %s — lecture fermée aux rôles en lecture seule', name => {
  it('LECTEUR et METIER : 403 forbidden (même avec l’écran SoA ouvert)', async () => {
    for (const r of ['LECTEUR', 'METIER']) {
      as(r, r)
      const res = await call(name)
      expect(res.status).toBe(403)
      expect((await res.json()).error).toBe('forbidden')
    }
  })
  it('AUDITEUR, CONTROLEUR, DIRECTION_METIER (historique du tableau de bord) : 200', async () => {
    for (const r of ['AUDITEUR', 'CONTROLEUR', 'DIRECTION_METIER']) {
      as(r, r)
      expect((await call(name)).status).toBe(200)
    }
  })
  it('RSSI, RISK_MANAGER, ADMIN, CONFORMITE, DPO, ANALYSTE : 200', async () => {
    for (const r of ['RSSI', 'RISK_MANAGER', 'ADMIN', 'CONFORMITE', 'DPO', 'ANALYSTE']) {
      as(r, r)
      expect((await call(name)).status).toBe(200)
    }
  })
  it('rôle EFFECTIF : RSSI d’instance mais Lecteur de l’organisation → 403', async () => {
    as('RSSI', 'LECTEUR')
    expect((await call(name)).status).toBe(403)
    expect(m.roleRes).toHaveBeenCalledWith('u1', 'RSSI', 'org1')
  })
  it('autre organisation (hors périmètre) : 403 avant toute résolution de rôle', async () => {
    as('RSSI', 'RSSI', ['org2'])
    expect((await call(name)).status).toBe(403)
    expect(m.roleRes).not.toHaveBeenCalled()
  })
})
