// Expiration des propositions MCP (cron des relances) : EN_ATTENTE dont l'échéance est passée → EXPIREE, par
// organisation, bornée par le statut (une proposition traitée entre-temps n'est pas touchée), journalisée.
import { describe, it, expect, vi, beforeEach } from 'vitest'

const m = vi.hoisted(() => ({ findMany: vi.fn(), updateManyAndReturn: vi.fn(), audit: vi.fn() }))
vi.mock('@/lib/prisma', () => ({ prisma: { mcpProposal: { findMany: m.findMany, updateManyAndReturn: m.updateManyAndReturn } } }))
vi.mock('@/lib/logger', () => ({ auditLog: m.audit }))

import { expirerPropositionsMcp } from '@/lib/mcp/tampon-expiration.server'

const now = new Date('2026-11-14T07:00:00Z')

beforeEach(() => { Object.values(m).forEach(f => f.mockReset()) })

describe('expirerPropositionsMcp', () => {
  it('rien d’échu → aucune écriture ni journal', async () => {
    m.findMany.mockResolvedValue([])
    expect(await expirerPropositionsMcp(now)).toBe(0)
    expect(m.findMany.mock.calls[0][0].where).toEqual({ statut: 'EN_ATTENTE', expiresAt: { lt: now } })
    expect(m.updateManyAndReturn).not.toHaveBeenCalled()
    expect(m.audit).not.toHaveBeenCalled()
  })

  it('passe en EXPIREE par organisation, sous garde de statut et d’échéance, et journalise le nombre', async () => {
    m.findMany.mockResolvedValue([{ organizationId: 'orgA' }, { organizationId: 'orgB' }])
    m.updateManyAndReturn.mockResolvedValueOnce([{ id: 'p1' }, { id: 'p2' }, { id: 'p3' }]).mockResolvedValueOnce([])
    expect(await expirerPropositionsMcp(now)).toBe(3)
    expect(m.updateManyAndReturn.mock.calls[0][0]).toEqual({ where: { organizationId: 'orgA', statut: 'EN_ATTENTE', expiresAt: { lt: now } }, data: { statut: 'EXPIREE' }, select: { id: true } })
    expect(m.updateManyAndReturn.mock.calls[1][0].where).toMatchObject({ organizationId: 'orgB' })
    // Journal seulement là où quelque chose a expiré, avec les identifiants (bornés).
    expect(m.audit).toHaveBeenCalledTimes(1)
    expect(m.audit.mock.calls[0]).toEqual(['MCP_PROPOSAL_EXPIRED', { organizationId: 'orgA', targetType: 'mcp-proposal', details: { count: 3, ids: ['p1', 'p2', 'p3'] } }])
  })
})
