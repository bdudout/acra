// @vitest-environment node
// KO-R1, revue des routes annexes (rejeu v2 2026-12-16) : après approbation (APPROUVE, ou TERMINE / ARCHIVE issue
// d'une approbation), le CONTENU de l'analyse est figé (403 ANALYSE_APPROUVEE ; SOUMIS → 403 ANALYSE_SOUMISE ; ADMIN
// d'instance exempté sur une analyse approuvée). Les processus postérieurs à l'approbation restent ouverts : demande de
// dérogation, lien d'une analyse cyber à un projet (métadonnée de rattachement). Chaque cas part d'un corps VALIDE.
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { NextRequest } from 'next/server'

const m = vi.hoisted(() => ({
  session: vi.fn(), find: vi.fn(), analyseUpdate: vi.fn(), cadrageUpdate: vi.fn(), cadrageFind: vi.fn(),
  ppCreate: vi.fn(), derogCreate: vi.fn(), risqueFind: vi.fn(), queryRaw: vi.fn(),
}))
vi.mock('next-auth', () => ({ getServerSession: m.session }))
vi.mock('@/lib/auth', () => ({ authOptions: {} }))
vi.mock('@/lib/prisma', () => {
  const tx = {
    $queryRaw: m.queryRaw,
    cadrage: { findUnique: m.cadrageFind, update: m.cadrageUpdate },
    analyse: { updateMany: vi.fn(async () => ({ count: 1 })), findUnique: vi.fn(async () => ({ revisionAtelier3: 1 })) },
    partiePrenante: { findMany: vi.fn(async () => []), createMany: m.ppCreate },
  }
  return { prisma: {
    analyse: { findFirst: m.find, update: m.analyseUpdate },
    derogation: { create: m.derogCreate },
    risque: { findFirst: m.risqueFind },
    $transaction: vi.fn(async (ops: unknown) => (typeof ops === 'function' ? (ops as (t: unknown) => unknown)(tx) : Promise.all(ops as unknown[]))),
  } }
})
vi.mock('@/lib/org-context.server', () => ({ analyseAccessWhere: vi.fn(async () => ({})), getEffectiveRoleForOrg: vi.fn(async () => 'ANALYSTE') }))
vi.mock('@/lib/org-config.server', () => ({ getOrgConfig: vi.fn(async () => ({
  gelApresAcceptationActive: false, conformiteActive: true, derogationsActive: true, derogationWorkflow: 'RSSI',
  derogationDureeDefautJours: 90, derogationDureeMaxJours: 365,
})) }))
vi.mock('@/lib/rate-limit', () => ({ rateLimit: vi.fn(async () => ({ allowed: true, remaining: 9, resetAt: 0 })), rateLimitHeaders: () => ({}), LIMIT_API_WRITE: { limit: 100, windowMs: 1 } }))
vi.mock('@/lib/logger', () => ({ auditLog: vi.fn(async () => {}), getClientIp: vi.fn(() => '') }))
vi.mock('@/lib/i18n', () => ({ getServerLocale: vi.fn(async () => 'fr') }))
vi.mock('@/lib/tier-registry.server', () => ({ sanitizeTierLinks: vi.fn(async (rows: unknown[]) => ({ rows, dropped: 0 })) }))

import { getEffectiveRoleForOrg } from '@/lib/org-context.server'
import { PATCH as conformitePatch } from '@/app/api/analyses/[id]/conformite/route'
import { PUT as tiersPut } from '@/app/api/analyses/[id]/tiers/route'
import { POST as derogationsPost } from '@/app/api/analyses/[id]/derogations/route'

const BASE = {
  id: 'a1', nom: 'P360', userId: 'auteur', organizationId: 'org1', methode: 'PROJET_360', deletedAt: null,
  risquesResiduelsStatut: null, accesUtilisateurs: [], referentielMesures: 'ISO27001',
  cadrage: { socleSecurite: [], customControles: [] },
}
const APPROUVEE = new Date('2026-12-15')
const P = { params: Promise.resolve({ id: 'a1' }) }
const req = (method: string, body: unknown) => new NextRequest('http://x', { method, body: JSON.stringify(body) })

const appels = {
  conformite: () => conformitePatch(req('PATCH', { ref: '5.1', statut: 'conforme' }), P),
  tiers: () => tiersPut(req('PUT', { partiesPrenantes: [{ nom: 'Hébergeur', type: 'PRESTATAIRE' }] }), P),
}
const ecritures = { conformite: () => m.cadrageUpdate, tiers: () => m.ppCreate }

beforeEach(() => {
  vi.clearAllMocks()
  m.session.mockResolvedValue({ user: { id: 'auteur', role: 'ANALYSTE' } })
  m.cadrageFind.mockResolvedValue({ socleSecurite: [] })
  m.cadrageUpdate.mockResolvedValue({})
  m.analyseUpdate.mockResolvedValue({})
  m.ppCreate.mockResolvedValue({ count: 1 })
  m.derogCreate.mockImplementation(async ({ data }: { data: object }) => ({ id: 'd1', ...data }))
})

describe('contenu figé : PATCH /conformite, PUT /tiers', () => {
  for (const [nom, appel] of Object.entries(appels)) {
    for (const statut of ['APPROUVE', 'TERMINE', 'ARCHIVE']) {
      it(`${nom} sur ${statut} approuvée → 403 ANALYSE_APPROUVEE, rien écrit`, async () => {
        m.find.mockResolvedValue({ ...BASE, statut, approuveLe: APPROUVEE })
        const res = await appel()
        expect(res.status).toBe(403)
        expect((await res.json()).error).toBe('ANALYSE_APPROUVEE')
        expect(ecritures[nom as keyof typeof ecritures]()).not.toHaveBeenCalled()
      })
    }
    it(`${nom} sur SOUMIS → 403 ANALYSE_SOUMISE`, async () => {
      m.find.mockResolvedValue({ ...BASE, statut: 'SOUMIS', approuveLe: null })
      const res = await appel()
      expect(res.status).toBe(403)
      expect((await res.json()).error).toBe('ANALYSE_SOUMISE')
      expect(ecritures[nom as keyof typeof ecritures]()).not.toHaveBeenCalled()
    })
    it(`${nom} sur EN_COURS → écrit (200)`, async () => {
      m.find.mockResolvedValue({ ...BASE, statut: 'EN_COURS', approuveLe: null })
      expect((await appel()).status).toBe(200)
      expect(ecritures[nom as keyof typeof ecritures]()).toHaveBeenCalled()
    })
    it(`${nom} : ADMIN d'instance exempté sur TERMINE approuvée (200)`, async () => {
      m.session.mockResolvedValue({ user: { id: 'adm', role: 'ADMIN' } })
      vi.mocked(getEffectiveRoleForOrg).mockResolvedValueOnce('ADMIN')
      m.find.mockResolvedValue({ ...BASE, statut: 'TERMINE', approuveLe: APPROUVEE })
      expect((await appel()).status).toBe(200)
    })
  }
})

describe('processus postérieurs à l\'approbation : non bloqués', () => {
  for (const statut of ['APPROUVE', 'TERMINE', 'ARCHIVE']) {
    it(`POST /derogations sur ${statut} approuvée → 201 (la dérogation n'écrit pas le contenu de l'analyse)`, async () => {
      m.find.mockResolvedValue({ ...BASE, statut, approuveLe: APPROUVEE })
      const res = await derogationsPost(req('POST', {
        portee: 'CONTROLE', referentiel: 'ISO27001', ref: '5.1', intitule: 'Exception MFA', motif: 'Legacy', mesuresCompensatoires: 'Surveillance',
      }), P)
      expect(res.status).toBe(201)
      expect(m.derogCreate).toHaveBeenCalledTimes(1)
      expect(m.analyseUpdate).not.toHaveBeenCalled()
    })
  }
})
