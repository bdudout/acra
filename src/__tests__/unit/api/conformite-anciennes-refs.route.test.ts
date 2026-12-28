// @vitest-environment node
// Référentiel mis à jour (ReCyF v2.5) : modifier un point ne doit pas effacer les évaluations faites sur les anciennes
// références, et une ancienne référence n'est modifiable que si elle a déjà été évaluée.
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { NextRequest } from 'next/server'

const m = vi.hoisted(() => ({ role: 'RSSI', entries: [] as { ref: string; statut: string }[], cadrageUpdate: vi.fn(), confUpdate: vi.fn() }))
vi.mock('next-auth', () => ({ getServerSession: vi.fn(async () => ({ user: { id: 'u1', role: m.role } })) }))
vi.mock('@/lib/auth', () => ({ authOptions: {} }))
vi.mock('@/lib/prisma', () => {
  const tx = {
    $queryRaw: vi.fn(),
    cadrage: { findUnique: vi.fn(async () => ({ socleSecurite: m.entries })), update: m.cadrageUpdate },
    conformite: { findUniqueOrThrow: vi.fn(async () => ({ entries: m.entries })), update: m.confUpdate },
  }
  return { prisma: {
    analyse: {
      findFirst: vi.fn(async () => ({
        id: 'a1', userId: 'u1', organizationId: 'org1', methode: 'EBIOS_RM', statut: 'EN_COURS', approuveLe: null, deletedAt: null,
        risquesResiduelsStatut: null, accesUtilisateurs: [], referentielMesures: 'RECYF', cadrage: { socleSecurite: m.entries, customControles: [] },
      })),
      update: vi.fn(),
    },
    conformite: {
      findUniqueOrThrow: vi.fn(async () => ({ id: 'c1', entries: m.entries })),
      findUnique: vi.fn(async () => ({ id: 'c1', entries: m.entries, maturites: { 'RECYF-7': { actuel: 2, cible: 3 } }, maturiteCible: null, updatedAt: new Date() })),
    },
    planAction: { findMany: vi.fn(async () => []) },
    $transaction: vi.fn(async (f: (t: unknown) => unknown) => f(tx)),
  } }
})
vi.mock('@/lib/row-lock.server', () => ({ lockCadrageOfAnalyse: vi.fn(), lockConformite: vi.fn(), ensureConformiteRow: vi.fn(async () => ({ id: 'c1' })) }))
vi.mock('@/lib/org-context.server', () => ({
  analyseAccessWhere: vi.fn(async () => ({})), getEffectiveRoleForOrg: vi.fn(async () => m.role), getAnalyseScope: vi.fn(), roleSurRessource: vi.fn(),
}))
vi.mock('@/lib/org-config.server', () => ({ getOrgConfig: vi.fn(async () => ({ conformiteActive: true, conformiteNiveau: 'ORGANISATION', conformiteSnapshotMode: 'MANUEL' })) }))
vi.mock('@/lib/rate-limit', () => ({ rateLimit: vi.fn(async () => ({ allowed: true, remaining: 9, resetAt: 0 })), rateLimitHeaders: () => ({}), LIMIT_API_WRITE: { limit: 100, windowMs: 1 } }))
vi.mock('@/lib/logger', () => ({ auditLog: vi.fn(), getClientIp: vi.fn(() => '') }))
vi.mock('@/lib/i18n', () => ({ getServerLocale: vi.fn(async () => 'fr') }))

import { PATCH as patchAnalyse } from '@/app/api/analyses/[id]/conformite/route'
import { PATCH as patchOrg } from '@/app/api/organizations/[orgId]/conformite/route'
import { ensureConformiteRow } from '@/lib/row-lock.server'
import { loadMaturityProfile } from '@/lib/maturity.server'

const req = (body: unknown) => new NextRequest('http://x', { method: 'PATCH', body: JSON.stringify(body) })
const routes = { // rôle : l'ANALYSTE propriétaire édite l'analyse, le RSSI gère la conformité de l'organisation
  analyse: { role: 'ANALYSTE', appel: (ref: string) => patchAnalyse(req({ ref, statut: 'conforme' }), { params: Promise.resolve({ id: 'a1' }) }), ecrit: () => m.cadrageUpdate.mock.calls[0]?.[0].data.socleSecurite },
  organisation: { role: 'RSSI', appel: (ref: string) => patchOrg(req({ referentiel: 'RECYF', ref, statut: 'conforme' }), { params: Promise.resolve({ orgId: 'org1' }) }), ecrit: () => m.confUpdate.mock.calls[0]?.[0].data.entries },
}

describe.each(Object.entries(routes))('PATCH conformité (%s) — anciennes références ReCyF', (_n, r) => {
  beforeEach(() => { vi.clearAllMocks(); m.role = r.role; m.entries = [{ ref: 'RECYF-7', statut: 'partiel' }] })
  it('évaluer un nouvel objectif conserve l’ancienne évaluation', async () => {
    const res = await r.appel('RECYF-OS10')
    expect(res.status).toBe(200)
    expect(r.ecrit()).toEqual([{ ref: 'RECYF-7', statut: 'partiel' }, { ref: 'RECYF-OS10', statut: 'conforme' }])
    expect((await res.json()).stats).toMatchObject({ evalues: 2, total: 21 })
  })
  it('ancienne référence déjà évaluée : modifiable', async () => {
    expect((await r.appel('RECYF-7')).status).toBe(200)
    expect(r.ecrit()).toEqual([{ ref: 'RECYF-7', statut: 'conforme' }])
  })
  it('ancienne référence jamais évaluée : refusée', async () => {
    expect((await r.appel('RECYF-8')).status).toBe(400)
    expect(r.ecrit()).toBeUndefined()
  })
})

it('référence inconnue : refusée AVANT de créer un suivi vide', async () => {
  vi.clearAllMocks(); m.role = 'RSSI'; m.entries = []
  expect((await routes.organisation.appel('PIRATE-1')).status).toBe(400)
  expect(ensureConformiteRow).not.toHaveBeenCalled()
})

describe('profil de maturité — anciennes références ReCyF', () => {
  it('une maturité saisie sur une ancienne référence reste lue, donc conservée à l’enregistrement', async () => {
    const p = await loadMaturityProfile('org1', 'RECYF', 'fr')
    expect(p.maturites).toEqual({ 'RECYF-7': expect.objectContaining({ actuel: 2, cible: 3 }) })
    expect(p.items).toHaveLength(21)
    expect(p.items[20].nom).toContain('(ancienne version)')
  })
})
