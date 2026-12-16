// KO-I1 / KO-D (recette v2 2026-12-16) : trancher une demande de validation d'une AUTRE organisation répondait
// 403 droits_insuffisants (en attente) ou 409 demande_close (tranchée), contre 404 pour un id inexistant. La réponse
// doit être 404 not_found à l'identique, avant tout autre contrôle, quels que soient l'état et la décision.
import { beforeEach, describe, expect, it, vi } from 'vitest'

const m = vi.hoisted(() => ({ findUnique: vi.fn(), updateMany: vi.fn(async () => ({ count: 1 })), role: vi.fn() }))
vi.mock('@/lib/prisma', () => {
  const p: Record<string, unknown> = { demandeValidation: { findUnique: m.findUnique, updateMany: m.updateMany } }
  p.$transaction = async (fn: (tx: unknown) => unknown) => fn(p)
  return { prisma: p }
})
vi.mock('@/lib/org-config.server', () => ({ getOrgConfig: vi.fn(async () => ({})) }))
vi.mock('@/lib/org-context.server', () => ({ getEffectiveRoleForOrg: m.role, roleSurRessource: vi.fn(async () => 'LECTEUR') }))
vi.mock('@/lib/logger', () => ({ auditLog: vi.fn() }))

import { trancherDemande } from '@/lib/double-validation.server'

const DEMANDE = { id: 'dD', type: 'VALIDATION_4_YEUX', organizationId: 'orgD', cibleId: 'ri1', demandeurId: 'auteurD', payload: { cibleType: 'RISK_ITEM', etape: 1 }, libelle: 'x' }

beforeEach(() => { vi.clearAllMocks(); m.role.mockResolvedValue(null) })

describe('trancherDemande — demande hors périmètre', () => {
  it('même réponse 404 not_found qu’un id inexistant, pour toute décision et tout état', async () => {
    m.findUnique.mockResolvedValue(null)
    const inexistant = await trancherDemande({ demandeId: 'nope', userId: 'rssiB', instanceRole: 'RSSI', decision: 'APPROUVER' })
    expect(inexistant).toEqual({ ok: false, status: 404, error: 'not_found' })
    for (const statut of ['EN_ATTENTE', 'APPROUVEE', 'REJETEE', 'ANNULEE']) {
      m.findUnique.mockResolvedValue({ ...DEMANDE, statut })
      for (const decision of ['APPROUVER', 'REJETER', 'ANNULER'] as const) {
        expect(await trancherDemande({ demandeId: 'dD', userId: 'rssiB', instanceRole: 'RSSI', decision, motif: 'm' })).toEqual(inexistant)
      }
    }
    expect(m.updateMany).not.toHaveBeenCalled()
    expect(m.role).toHaveBeenCalledWith('rssiB', 'RSSI', 'orgD')
  })
})
