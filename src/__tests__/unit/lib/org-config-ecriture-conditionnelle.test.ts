// Écriture de la configuration d'organisation conditionnée à la version lue (updatedAt) : une écriture concurrente
// entre la lecture et l'écriture est détectée (null → 409 côté route) au lieu d'être écrasée.
import { beforeEach, describe, expect, it, vi } from 'vitest'

const m = vi.hoisted(() => ({ updateMany: vi.fn(), findUnique: vi.fn(), upsert: vi.fn(), create: vi.fn() }))
vi.mock('@/lib/prisma', () => ({ prisma: {
  organizationConfig: { updateMany: m.updateMany, findUnique: m.findUnique, upsert: m.upsert, create: m.create, findMany: vi.fn(async () => []) },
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
  it('aucune ligne lue (version null) : création SEULE (jamais de mise à jour d\'une ligne apparue entre-temps)', async () => {
    m.create.mockResolvedValue({ id: 'o1' })
    expect(await upsertOrgConfigSiInchange('o1', { rapportsConfig: {} }, null)).toEqual({ id: 'o1' })
    expect(m.create).toHaveBeenCalledWith({ data: expect.objectContaining({ id: 'o1', rapportsConfig: {} }) })
    expect(m.upsert).not.toHaveBeenCalled()
    expect(m.updateMany).not.toHaveBeenCalled()
  })
  it('création concurrente (P2002 : ligne créée par une autre requête) → null (409), rien n\'est écrasé', async () => {
    m.create.mockRejectedValue(Object.assign(new Error('unique'), { code: 'P2002' }))
    expect(await upsertOrgConfigSiInchange('o1', { rapportsConfig: { a: 1 } }, null)).toBeNull()
    expect(m.upsert).not.toHaveBeenCalled()
  })
  it('autre erreur de création → propagée', async () => {
    m.create.mockRejectedValue(Object.assign(new Error('db'), { code: 'P1001' }))
    await expect(upsertOrgConfigSiInchange('o1', { rapportsConfig: {} }, null)).rejects.toThrow('db')
  })
})
