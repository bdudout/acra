// @vitest-environment node
// Recette 2026-12-16 — cycle de vie des analyses :
//  KO-3 : une analyse SOUMISE n'est plus modifiable (ateliers, nom), sauf retrait de la soumission ;
//  KO-8 : une analyse APPROUVÉE refuse aussi le PATCH du nom ;
//  KO-7 : « Rouvrir en nouvelle version » remet l'analyse EN_COURS (modifiable) ;
//  KO-9 : une saisie d'atelier invalide ne produit plus de 500.
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { NextRequest } from 'next/server'

const m = vi.hoisted(() => ({ find: vi.fn(), update: vi.fn(), upsert: vi.fn(), role: vi.fn(), tx: vi.fn(), audit: vi.fn(), srDelete: vi.fn(), srCreate: vi.fn() }))
vi.mock('next-auth', () => ({ getServerSession: vi.fn(async () => ({ user: { id: 'auteur', role: 'ANALYSTE' } })) }))
vi.mock('@/lib/auth', () => ({ authOptions: {} }))
vi.mock('@/lib/prisma', () => ({
  prisma: {
    analyse: { findFirst: m.find, update: m.update, updateMany: vi.fn(async () => ({ count: 1 })), findUnique: vi.fn(async () => ({ revisionAtelier1: 1, revisionAtelier2: 1 })) },
    cadrage: { upsert: m.upsert },
    sourceRisque: { findMany: vi.fn(async () => []), deleteMany: m.srDelete, createMany: m.srCreate },
    revisionAnalyse: { create: vi.fn((x: unknown) => x), findMany: vi.fn(async () => []) },
    $transaction: m.tx,
  },
}))
// B2 (2026-12-23) : un autre valideur éligible existe dans l'organisation → le quatre yeux s'applique en entier.
vi.mock('@/lib/qualite-liste.server', () => ({ membresOrganisation: vi.fn(async () => [{ userId: 'auteur', role: 'ANALYSTE' }, { userId: 'rssi0', role: 'RSSI' }]) }))
vi.mock('@/lib/org-context.server', () => ({ analyseAccessWhere: vi.fn(async () => ({})), getEffectiveRoleForOrg: m.role, countOrgMembers: vi.fn(async () => 3) }))
vi.mock('@/lib/org-config.server', () => ({ getOrgConfig: vi.fn(async () => ({ gelApresAcceptationActive: false })), optionsStructure: vi.fn(async () => ({})) }))
vi.mock('@/lib/demo-server', () => ({ touchOrgActivity: vi.fn(async () => {}) }))
vi.mock('@/lib/logger', () => ({ auditLog: m.audit, getClientIp: vi.fn(() => '') }))
import { PUT } from '@/app/api/analyses/[id]/workshop/[num]/route'
import { PATCH } from '@/app/api/analyses/[id]/route'
import { POST as REVISER } from '@/app/api/analyses/[id]/revisions/route'

const p = (num: string) => ({ params: Promise.resolve({ id: 'a1', num }) })
const pid = { params: Promise.resolve({ id: 'a1' }) }
const ANALYSE = { id: 'a1', userId: 'auteur', organizationId: 'org1', statut: 'EN_COURS', atelierCourant: 1, deletedAt: null, risquesResiduelsStatut: null, accesUtilisateurs: [], versionMajeure: 1, versionMineure: 0, approuveLe: null, nom: 'RCA' }
const req = (method: string, body: unknown) => new NextRequest('http://x', { method, body: JSON.stringify(body) })
beforeEach(() => {
  vi.clearAllMocks()
  m.find.mockResolvedValue(ANALYSE)
  m.role.mockResolvedValue('ANALYSTE')
  m.update.mockImplementation(async (x: unknown) => x)
  m.upsert.mockResolvedValue({})
  m.tx.mockImplementation(async (arg: unknown) => Array.isArray(arg) ? Promise.all(arg) : (arg as (tx: unknown) => unknown)({}))
})

describe('KO-3 / KO-8 — analyse SOUMISE ou APPROUVÉE : contenu figé', () => {
  it('PUT d\'atelier sur une analyse SOUMISE : 403 ANALYSE_SOUMISE, rien n\'est écrit', async () => {
    m.find.mockResolvedValue({ ...ANALYSE, statut: 'SOUMIS' })
    const res = await PUT(req('PUT', { perimetre: 'x' }), p('1'))
    expect(res.status).toBe(403)
    expect((await res.json()).error).toBe('ANALYSE_SOUMISE')
    expect(m.upsert).not.toHaveBeenCalled()
  })
  it('PUT d\'atelier sur une analyse APPROUVÉE : 403 ANALYSE_APPROUVEE (code traduisible)', async () => {
    m.find.mockResolvedValue({ ...ANALYSE, statut: 'APPROUVE' })
    const res = await PUT(req('PUT', { perimetre: 'x' }), p('1'))
    expect(res.status).toBe(403)
    expect((await res.json()).error).toBe('ANALYSE_APPROUVEE')
  })
  it('PATCH du nom sur une analyse SOUMISE ou APPROUVÉE : 403', async () => {
    for (const [statut, code] of [['SOUMIS', 'ANALYSE_SOUMISE'], ['APPROUVE', 'ANALYSE_APPROUVEE']]) {
      m.find.mockResolvedValue({ ...ANALYSE, statut })
      const res = await PATCH(req('PATCH', { nom: 'renommée' }), pid)
      expect(res.status).toBe(403)
      expect((await res.json()).error).toBe(code)
    }
    expect(m.update).not.toHaveBeenCalled()
  })
  it('retrait de la soumission (PATCH statut EN_COURS) : accepté', async () => {
    m.find.mockResolvedValue({ ...ANALYSE, statut: 'SOUMIS' })
    const res = await PATCH(req('PATCH', { statut: 'EN_COURS' }), pid)
    expect(res.status).toBe(200)
  })
})

describe('KO-7 — nouvelle version d\'une analyse approuvée', () => {
  it('POST /revisions sur une analyse APPROUVE par son auteur (non approbateur) : 403, approbation conservée', async () => {
    // Suite N-1 : rouvrir une analyse approuvée est réservé à qui peut approuver (cas permis : analyse-statut-patch.route.test.ts).
    m.find.mockResolvedValue({ ...ANALYSE, statut: 'APPROUVE', approuveLe: new Date('2026-12-16'), approbateurId: 'rssi' })
    const res = await REVISER(req('POST', { cycle: 'MINEUR' }), pid)
    expect(res.status).toBe(403)
    expect(m.update).not.toHaveBeenCalled()
  })
  it('POST /revisions sur une analyse EN_COURS : statut inchangé', async () => {
    await REVISER(req('POST', { cycle: 'MINEUR' }), pid)
    expect((m.update.mock.calls[0][0] as { data: Record<string, unknown> }).data).not.toHaveProperty('statut')
  })
})

describe('KO-9 — saisie d\'atelier invalide', () => {
  it('PUT workshop/2 avec une catégorie hors énumération : pas de 500', async () => {
    m.srDelete.mockResolvedValue({}); m.srCreate.mockResolvedValue({})
    const res = await PUT(req('PUT', { sourcesRisque: [{ id: 's1', nom: 'X', categorie: 'INTERNE' }] }), p('2'))
    expect(res.status).toBeLessThan(500)
  })
  it('corps JSON illisible : 400', async () => {
    const res = await PUT(new NextRequest('http://x', { method: 'PUT', body: '{pas du json' }), p('1'))
    expect(res.status).toBe(400)
  })
})
