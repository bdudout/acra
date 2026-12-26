// Lot V1 : GET /api/organizations/[orgId]/plans-actions — réponse historique sans `page`, liste paginée sinon.
import { describe, it, expect, vi, beforeEach } from 'vitest'

const findMany = vi.hoisted(() => vi.fn())
const analyses = vi.hoisted(() => vi.fn(async (_q: { where: Record<string, unknown> }) => [] as { id: string }[]))
const role = vi.hoisted(() => vi.fn(async () => 'RSSI'))
const CFG = vi.hoisted(() => ({ plansPrivesSecondeLigneActive: false, conformiteActive: true, registreRisquesActive: true }))
const cfg = vi.hoisted(() => vi.fn(async () => CFG))
vi.mock('@/lib/prisma', () => ({ prisma: { planAction: { findMany }, analyse: { findMany: analyses }, risque: { findMany: vi.fn(async () => []) }, riskItem: { findMany: vi.fn(async () => [{ id: 'r', intitule: 'Risque' }]) }, user: { findUnique: vi.fn(async () => null) } } }))
vi.mock('@/lib/org-config.server', () => ({ getOrgConfig: cfg }))
vi.mock('@/lib/route-guard.server', () => ({ requireSession: vi.fn(async () => ({ error: null, user: { id: 'u', role: 'RSSI' } })) }))
vi.mock('@/lib/org-context.server', () => ({ getAnalyseScope: vi.fn(async () => ({ scope: { visibleOrgIds: ['o1'], isSuperAdmin: false }, role: 'RSSI', activeOrgId: 'o1' })), roleSurRessource: role, getEffectiveRoleForOrg: role }))
vi.mock('@/lib/with-access.server', () => ({ withAccess: (_o: unknown, h: unknown) => h }))
vi.mock('@/lib/entites.server', () => ({ entiteIdPourTexte: vi.fn() }))
vi.mock('@/lib/logger', () => ({ auditLog: vi.fn(), getClientIp: vi.fn() }))

import { GET } from '@/app/api/organizations/[orgId]/plans-actions/route'

const ctx = { params: Promise.resolve({ orgId: 'o1' }) }
const appel = (q: string) => GET(new Request(`http://localhost/api/organizations/o1/plans-actions${q}`) as never, ctx)
const leger = (id: string, o: Record<string, unknown> = {}) => ({ id, titre: `Plan ${id}`, porteur: null, entite: null, statut: 'A_FAIRE', priorite: 'MAJEUR', echeance: null, createdAt: new Date('2026-01-01'), liens: [], ajustements: [], ...o })

const lien = (type: string, targetId: string, ref: string | null = null) => ({ id: `l-${targetId}`, type, targetId, ref, label: null, createdAt: new Date('2026-01-01') })

beforeEach(() => { findMany.mockReset(); analyses.mockReset(); analyses.mockResolvedValue([]); cfg.mockResolvedValue(CFG); role.mockResolvedValue('RSSI') })

describe('GET plans-actions (lot V1)', () => {
  it('sans `page` : forme historique { plans } complète, filtres type/targetId/statut conservés', async () => {
    findMany.mockResolvedValue([leger('p1', { porteurId: 'u9', liens: [lien('CONFORMITE', 'ISO27001')] }), leger('autre', { liens: [lien('CONFORMITE', 'DORA')] })])
    const res = await appel('?type=CONFORMITE&targetId=ISO27001&statut=FAIT')
    const j = await res.json()
    expect(Object.keys(j)).toEqual(['plans'])
    // Filtre appliqué aux liens lus ; l'identifiant du responsable n'est pas livré.
    expect(findMany).toHaveBeenCalledTimes(2)
    expect(findMany.mock.calls[1][0].where.id.in).toEqual(['p1'])
    expect(j.plans[0].liens).toMatchObject([{ type: 'CONFORMITE', targetId: 'ISO27001' }])
    expect(j.plans[0]).not.toHaveProperty('porteurId')
    const arg = findMany.mock.calls[0][0]
    expect(arg.where).toEqual({ organizationId: 'o1', statut: 'FAIT', liens: { some: { type: 'CONFORMITE', targetId: 'ISO27001' } } })
  })

  it('avec `page` : requête légère, filtre de recherche, page demandée, synthèse sur tout le résultat, détail de la page seule', async () => {
    const legers = [
      leger('a', { titre: 'Chiffrer les sauvegardes', statut: 'FAIT', liens: [lien('RISQUE', 'r')] }),
      ...Array.from({ length: 30 }, (_, i) => leger(`s${i}`, { titre: `Sauvegarde ${i}`, echeance: new Date('2020-01-01'), liens: [lien('RISQUE', 'r')] })),
      leger('z', { titre: 'Autre chose', liens: [lien('RISQUE', 'r')] }),
    ]
    findMany.mockImplementation(async (arg: { select?: unknown; where: { id?: { in: string[] } } }) =>
      arg.select ? legers : [...arg.where.id!.in].reverse().map(id => ({ id, liens: [] })))
    const res = await appel('?type=RISQUE&page=2&taille=25&q=sauvegarde')
    const j = await res.json()
    expect(findMany).toHaveBeenCalledTimes(2)
    expect(findMany.mock.calls[0][0].select).toBeTruthy()
    expect(findMany.mock.calls[0][0].where.liens).toEqual({ some: { type: 'RISQUE' } })
    expect(j.pagination).toEqual({ page: 2, taille: 25, total: 31, pages: 2 })
    // Page 2 = 6 dernières lignes filtrées, dans l'ordre du tri (restauré malgré l'ordre de la base).
    expect(findMany.mock.calls[1][0].where.id.in).toHaveLength(6)
    expect(j.plans.map((p: { id: string }) => p.id)).toEqual(['s24', 's25', 's26', 's27', 's28', 's29'])
    expect(j.synthese).toMatchObject({ total: 31, faits: 1, enRetard: 30 })
  })

  it('tri serveur par priorité (rang métier)', async () => {
    findMany.mockImplementation(async (arg: { select?: unknown; where: { id?: { in: string[] } } }) =>
      arg.select ? [leger('m', { priorite: 'MODERE' }), leger('c', { priorite: 'CRITIQUE' }), leger('j')] : arg.where.id!.in.map(id => ({ id, liens: [] })))
    const j = await (await appel('?page=1&tri=priorite&ordre=asc')).json()
    expect(j.plans.map((p: { id: string }) => p.id)).toEqual(['c', 'j', 'm'])
  })
})

// ─── Arbitrage 1.0.6 (LOT 3) : plans d'une analyse privée masqués, comme dans /actions ───
describe('GET plans-actions — plans des analyses privées', () => {
  // `analyseWhereClause` porte un OR (propriétaire, partage…) : seule l'analyse publique lui répond.
  const livres = async (r: string, option: boolean) => {
    role.mockResolvedValue(r); cfg.mockResolvedValue({ ...CFG, plansPrivesSecondeLigneActive: option })
    analyses.mockImplementation(async q => (JSON.stringify(q.where).includes('"OR"') ? [{ id: 'pub' }] : [{ id: 'pub' }, { id: 'priv' }]))
    findMany.mockImplementation(async (arg: { select?: unknown; where: { id?: { in: string[] } } }) => {
      const tous = [leger('public', { liens: [lien('ANALYSE', 'pub')] }), leger('prive', { liens: [lien('RISQUE_ANALYSE', 'k', 'priv')] }), leger('sans')]
      return arg.select ? tous : tous.filter(p => arg.where.id!.in.includes(p.id))
    })
    return ((await (await appel('')).json()) as { plans: { id: string; liens: unknown[] }[] }).plans
  }
  it('CONTROLEUR, option éteinte : plans rattachés à l’analyse privée exclus', async () => {
    expect((await livres('CONTROLEUR', false)).map(p => p.id)).toEqual(['public', 'sans'])
  })
  it('CONTROLEUR, option activée : rien n’est exclu (lecture seule de la 2ᵉ ligne), l’analyse n’est pas nommée', async () => {
    const plans = await livres('CONTROLEUR', true)
    expect(plans.map(p => p.id)).toEqual(['public', 'prive', 'sans'])
    expect(plans[1].liens).toEqual([])
  })
  it('ANALYSTE, option activée : toujours exclus', async () => {
    expect((await livres('ANALYSTE', true)).map(p => p.id)).toEqual(['public', 'sans'])
  })
})
