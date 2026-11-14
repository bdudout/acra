// Écriture de la configuration d'organisation conditionnée à la version lue (updatedAt) : une écriture concurrente
// entre la lecture et l'écriture est détectée (null → 409 côté route) au lieu d'être écrasée.
import { beforeEach, describe, expect, it, vi } from 'vitest'

const m = vi.hoisted(() => ({ updateMany: vi.fn(), findUnique: vi.fn(), upsert: vi.fn() }))
vi.mock('@/lib/prisma', () => ({ prisma: {
  organizationConfig: { updateMany: m.updateMany, findUnique: m.findUnique, upsert: m.upsert, findMany: vi.fn(async () => []) },
  organization: { findUnique: vi.fn(async () => ({ path: '/o1/' })) },
  configuration: { findUnique: vi.fn(async () => null) },
} }))
import { upsertOrgConfigSiInchange } from '@/lib/org-config.server'

const LU = new Date('2026-11-14T09:00:00Z')
beforeEach(() => { vi.clearAllMocks(); m.findUnique.mockResolvedValue({ id: 'o1' }) })

describe('upsertOrgConfigSiInchange', () => {
  it('ligne inchangée → écrite (filtrée sur id ET updatedAt lu), ligne relue renvoyée', async () => {
    m.updateMany.mockResolvedValue({ count: 1 })
    m.findUnique.mockResolvedValue({ id: 'o1', rapportsConfig: { a: 1 } })
    expect(await upsertOrgConfigSiInchange('o1', { rapportsConfig: { a: 1 } }, LU)).toEqual({ id: 'o1', rapportsConfig: { a: 1 } })
    expect(m.updateMany).toHaveBeenCalledWith({ where: { id: 'o1', updatedAt: LU }, data: { rapportsConfig: { a: 1 } } })
  })
  it('ligne modifiée entre-temps → null, rien d\'autre n\'est écrit', async () => {
    m.updateMany.mockResolvedValue({ count: 0 })
    expect(await upsertOrgConfigSiInchange('o1', { rapportsConfig: {} }, LU)).toBeNull()
    expect(m.upsert).not.toHaveBeenCalled()
  })
  it('aucune ligne lue (version null) : création habituelle', async () => {
    m.findUnique.mockResolvedValue(null)
    m.upsert.mockResolvedValue({ id: 'o1' })
    expect(await upsertOrgConfigSiInchange('o1', { rapportsConfig: {} }, null)).toEqual({ id: 'o1' })
    expect(m.updateMany).not.toHaveBeenCalled()
  })
})
