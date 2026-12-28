// GET /api/risk-items/[id]/actions : dit si l'action sert ailleurs, sans révéler où.
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { NextRequest } from 'next/server'

const m = vi.hoisted(() => ({ plans: vi.fn() }))
vi.mock('next-auth', () => ({ getServerSession: async () => ({ user: { id: 'u1', role: 'ANALYSTE' } }) }))
vi.mock('@/lib/auth', () => ({ authOptions: {} }))
vi.mock('@/lib/prisma', () => ({ prisma: { riskItem: { findFirst: async () => ({ id: 'r1', organizationId: 'o1', intitule: 'R' }) } } }))
vi.mock('@/lib/org-context.server', () => ({ getAnalyseScope: async () => ({ scope: { isSuperAdmin: false, visibleOrgIds: ['o1'] } }), roleSurRessource: async () => 'ANALYSTE' }))
vi.mock('@/lib/org-config.server', () => ({ getOrgConfig: async () => ({ registreRisquesActive: true }) }))
vi.mock('@/lib/plan-action.server', () => ({ findRiskLinkedPlanActions: m.plans, createRiskLinkedPlanAction: vi.fn() }))
vi.mock('@/lib/plan-action-fiche.server', () => ({ plansLisiblesSurObjet: async (_o: string, plans: unknown[]) => plans }))
vi.mock('@/lib/plan-action-ajustements.server', () => ({ completer: vi.fn() }))
vi.mock('@/lib/plan-action-porteur.server', () => ({ champsPorteur: vi.fn() }))
vi.mock('@/lib/logger', () => ({ auditLog: vi.fn(), getClientIp: () => '' }))
import { GET } from '@/app/api/risk-items/[id]/actions/route'

const plan = (id: string, liens: object[], ajustements: object[] = []) => ({ id, titre: id, description: null, porteur: null, echeance: null, statut: 'A_FAIRE', priorite: 'MAJEUR', createdAt: new Date(), updatedAt: new Date(), liens, ajustements })
const ici = { type: 'RISQUE', targetId: 'r1', ref: null, createdAt: new Date() }
beforeEach(() => m.plans.mockReset())

describe('GET actions d’un risque', () => {
  it('partagee : autre origine ou ajustement ; aucune origine dans la réponse', async () => {
    m.plans.mockResolvedValue([plan('seule', [ici]), plan('ailleurs', [ici, { ...ici, type: 'CONFORMITE', targetId: 'secret' }]), plan('completee', [ici], [{ id: 'a1' }])])
    const res = await GET(new NextRequest('http://x/api/risk-items/r1/actions'), { params: Promise.resolve({ id: 'r1' }) })
    const texte = await res.text(); const { actions } = JSON.parse(texte)
    expect(actions.map((a: { id: string; partagee: boolean }) => [a.id, a.partagee])).toEqual([['seule', false], ['ailleurs', true], ['completee', true]])
    expect(texte).not.toContain('secret'); expect(texte).not.toContain('CONFORMITE')
  })
})
