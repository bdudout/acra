/**
 * Recette 2026-12-16, C-1 (proche du bloquant) : un ANALYSTE demande une dérogation sur un écart de son analyse
 * EN_COURS ; le RSSI ne lit pas cette analyse (règle n° 63) mais doit la trancher. Badge, registre (filtre EN_REVUE)
 * et file comptent EXACTEMENT les mêmes demandes ; la ligne est en lecture minimale (analyse non lisible).
 * Une fois tranchée, elle reste au registre du RSSI.
 */
import { NextRequest } from 'next/server'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const state = vi.hoisted(() => ({ role: 'RSSI', candidates: [] as Record<string, unknown>[] }))
const db = vi.hoisted(() => ({
  analyse: { findMany: vi.fn() },
  derogation: { findMany: vi.fn() },
}))
vi.mock('next-auth', () => ({ getServerSession: vi.fn(async () => ({ user: { id: 'rssi', role: state.role } })) }))
vi.mock('@/lib/auth', () => ({ authOptions: {} }))
vi.mock('@/lib/prisma', () => ({ prisma: db }))
vi.mock('@/lib/org-context.server', () => ({
  getAnalyseScope: vi.fn(async () => ({ role: state.role, activeOrgId: 'o', scope: { isSuperAdmin: false, visibleOrgIds: ['o'] }, memberships: [] })),
  getEffectiveRoleForOrg: vi.fn(async () => state.role),
  getAccessibleOrgIds: vi.fn(async () => ({ all: false, ids: ['o'] })),
}))
vi.mock('@/lib/org-config.server', () => ({
  getOrgConfig: vi.fn(async () => ({ derogationsActive: true, petiteStructure: false, secondeLigneActive: true })),
  optionsStructure: vi.fn(async () => ({ petiteStructure: false })),
}))

import { GET } from '@/app/api/derogations/route'
import { chargerFileDerogations } from '@/lib/derogations-registre.server'

const base = { portee: 'CONTROLE', referentiel: 'ISO27001', ref: '5.15', dateFin: null, organizationId: 'o', avisRssiPar: null, doubleRegardPar: null, valideePar: null, rejeteePar: null, revoqueePar: null, createdAt: new Date('2026-12-15'), avisRssiLe: null, doubleRegardLe: null, prolongationDemandee: null, prolongations: [], organization: { nom: 'Org' } }
// Deux dérogations autonomes (visibles de tous) + une dérogation d'une analyse EN_COURS que le RSSI ne lit pas.
const autonome1 = { ...base, id: 'd1', analyseId: null, intitule: 'Sauvegardes', statut: 'DEMANDEE', demandeurId: 'metier', analyse: null }
const autonome2 = { ...base, id: 'd2', analyseId: null, intitule: 'MFA', statut: 'DEMANDEE', demandeurId: 'metier', analyse: null }
const ecartAnalyse = { ...base, id: 'd3', analyseId: 'an-en-cours', intitule: 'Écart 5.15', statut: 'DEMANDEE', demandeurId: 'analyste', analyse: { nom: 'Analyse paie' } }

beforeEach(() => {
  vi.clearAllMocks()
  state.role = 'RSSI'
  state.candidates = [autonome1, autonome2, ecartAnalyse]
  db.analyse.findMany.mockResolvedValue([]) // aucune analyse lisible (EN_COURS d'un autre)
  // Requête « visibles » (OR sur analyseId) : autonomes seulement ; requête « décideur » (AND) : toutes les candidates.
  db.derogation.findMany.mockImplementation(async (args: { where: Record<string, unknown> }) =>
    args.where.AND ? state.candidates : state.candidates.filter(d => d.analyseId === null))
})

const get = (qs = '') => GET(new NextRequest(`http://localhost/api/derogations${qs}`))

describe('C-1 — dérogation d’un écart d’analyse EN_COURS, tranchée par le RSSI', () => {
  it('badge = lignes EN_REVUE du registre = file (3), la ligne de l’analyse en lecture minimale', async () => {
    const badge = await (await get()).json()
    const registre = await (await get('?page=1&filtre=EN_REVUE')).json()
    const file = await chargerFileDerogations('rssi', 'RSSI', { all: false, orgIds: ['o'] })
    expect(badge.pending).toBe(3)
    expect(registre.rows.map((r: { id: string }) => r.id).sort()).toEqual(['d1', 'd2', 'd3'])
    expect(file.map(r => r.id).sort()).toEqual(['d1', 'd2', 'd3'])
    const ligne = registre.rows.find((r: { id: string }) => r.id === 'd3')
    expect(ligne).toMatchObject({ analyseNom: 'Analyse paie', analyseLisible: false, intitule: 'Écart 5.15' })
  })

  it('la requête du décideur exclut les analyses en corbeille et reste dans le périmètre des organisations', async () => {
    await get()
    const where = db.derogation.findMany.mock.calls.map(c => c[0].where).find(w => w.AND)
    expect(where.organizationId).toEqual({ in: ['o'] })
    expect(where.AND).toEqual([{ OR: [{ analyseId: null }, { analyse: { deletedAt: null } }] }])
  })

  it('une fois tranchée (ACTIVE), la dérogation reste au registre du RSSI qui a rendu l’avis', async () => {
    state.candidates = [{ ...ecartAnalyse, statut: 'ACTIVE', avisRssiPar: 'rssi', valideePar: 'rssi', dateFin: new Date(Date.now() + 90 * 86_400_000) }]
    expect((await (await get()).json()).pending).toBe(0)
    const registre = await (await get('?page=1')).json()
    expect(registre.rows.map((r: { id: string }) => r.id)).toEqual(['d3'])
  })

  it('un analyste tiers ne voit ni ne compte la demande d’une analyse qu’il ne lit pas', async () => {
    state.role = 'ANALYSTE'
    expect((await (await get()).json()).pending).toBe(0)
    const registre = await (await get('?page=1&filtre=EN_REVUE')).json()
    expect(registre.rows.map((r: { id: string }) => r.id).sort()).toEqual(['d1', 'd2'])
  })

  it('module dérogations désactivé dans l’organisation : rien à trancher', async () => {
    const { getOrgConfig } = await import('@/lib/org-config.server')
    vi.mocked(getOrgConfig).mockResolvedValue({ derogationsActive: false, petiteStructure: false, secondeLigneActive: true } as never)
    expect((await (await get()).json()).pending).toBe(0)
  })
})
