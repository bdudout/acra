import { it, expect, vi, beforeEach } from 'vitest'
vi.mock('next-auth', () => ({ getServerSession: vi.fn(async () => ({ user: { id: 'owner', role: 'ANALYSTE' } })) }))
vi.mock('@/lib/auth', () => ({ authOptions: {} }))
vi.mock('@/lib/prisma', () => ({ prisma: { analyse: { findFirst: vi.fn(), update: vi.fn(async () => ({})) } } }))
// F01 : les décisions RBAC utilisent le rôle EFFECTIF dans l'org de l'analyse.
// Ici le propriétaire est ANALYSTE dans son org → peut éditer (on atteint le gel).
// B2 (2026-12-23) : un autre valideur éligible existe → le quatre yeux s'applique en entier.
vi.mock('@/lib/qualite-liste.server', () => ({ membresOrganisation: vi.fn(async () => [{ userId: 'rssi-b2', role: 'RSSI' }]) }))
vi.mock('@/lib/org-context.server', () => ({ countOrgMembers: vi.fn(async () => 3), analyseAccessWhere: vi.fn(async () => ({})), getEffectiveRoleForOrg: vi.fn(async () => 'ANALYSTE') }))
vi.mock('@/lib/org-config.server', () => ({ getOrgConfig: vi.fn(async () => ({ gelApresAcceptationActive: true })), optionsStructure: vi.fn(async () => ({ petiteStructure: false })) }))
vi.mock('@/lib/logger', () => ({ auditLog: vi.fn(), getClientIp: vi.fn() }))
import { PATCH } from '@/app/api/analyses/[id]/route'
import { prisma } from '@/lib/prisma'
import { getServerSession } from 'next-auth'
import { getEffectiveRoleForOrg } from '@/lib/org-context.server'
beforeEach(() => {
 vi.clearAllMocks()
 vi.mocked(prisma.analyse.findFirst).mockResolvedValue({ id: 'a', userId: 'owner', organizationId: 'org', risquesResiduelsStatut: 'ACCEPTES', accesUtilisateurs: [] } as never)
})
it.each([{ nom: 'Changed' }, { methodeVraisemblance: 'STANDARD' }, { statut: 'EN_COURS' }])('refuse le PATCH après acceptation : %j', async body => {
 const res = await PATCH({ json: async () => body } as never, { params: Promise.resolve({ id: 'a' }) })
 expect(res.status).toBe(403)
 expect(prisma.analyse.update).not.toHaveBeenCalled()
})
// Recette 2026-12-16 (KO-4) : rouvrir une analyse APPROUVÉE annule l'approbation, ce que seul un approbateur peut faire.
it('le propriétaire ANALYSTE ne peut pas rouvrir une analyse approuvée (annulation réservée)', async () => {
 vi.mocked(prisma.analyse.findFirst).mockResolvedValue({ id: 'a', userId: 'owner', organizationId: 'org', statut: 'APPROUVE', approuveLe: new Date(), risquesResiduelsStatut: 'EN_ATTENTE', accesUtilisateurs: [] } as never)
 const result = await PATCH({ json: async () => ({ statut: 'EN_COURS' }) } as never, { params: Promise.resolve({ id: 'a' }) })
 expect(result.status).toBe(403)
 expect(prisma.analyse.update).not.toHaveBeenCalled()
})
it('une réouverture par un approbateur (ADMIN) retire la décision d’approbation devenue obsolète', async () => {
 vi.mocked(getServerSession).mockResolvedValueOnce({ user: { id: 'adm', role: 'ADMIN' } } as never)
 vi.mocked(getEffectiveRoleForOrg).mockResolvedValueOnce('ADMIN' as never)
 vi.mocked(prisma.analyse.findFirst).mockResolvedValue({ id: 'a', userId: 'owner', organizationId: 'org', statut: 'APPROUVE', approuveLe: new Date(), risquesResiduelsStatut: 'EN_ATTENTE', accesUtilisateurs: [] } as never)
 const result = await PATCH({ json: async () => ({ statut: 'EN_COURS' }) } as never, { params: Promise.resolve({ id: 'a' }) })
 expect(result.status).toBe(200)
 expect(prisma.analyse.update).toHaveBeenCalledWith(expect.objectContaining({ data: expect.objectContaining({ approbateurId: null, approuveLe: null, commentaireApprobation: null }) }))
})
