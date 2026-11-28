// Révocation des clés d'API d'un utilisateur à sa désactivation ou à sa sortie d'organisation (MCP-11).
import { beforeEach, describe, expect, it, vi } from 'vitest'

const updateMany = vi.hoisted(() => vi.fn(async (..._a: unknown[]) => ({ count: 2 })))
vi.mock('@/lib/prisma', () => ({ prisma: { apiKey: { updateMany } } }))
const access = vi.hoisted(() => vi.fn())
vi.mock('@/lib/org-context.server', () => ({ getAccessibleOrgIds: access }))

import { revoquerClesApiUtilisateur, revoquerClesHorsPerimetre } from '@/lib/api-key-revocation.server'

beforeEach(() => updateMany.mockClear())

describe('revoquerClesApiUtilisateur', () => {
  it('toutes organisations : révoque les clés non révoquées créées par l’utilisateur', async () => {
    expect(await revoquerClesApiUtilisateur('u1')).toBe(2)
    const arg = updateMany.mock.calls[0][0] as { where: unknown; data: { revokedAt: Date } }
    expect(arg.where).toEqual({ createdBy: 'u1', revokedAt: null })
    expect(arg.data.revokedAt).toBeInstanceOf(Date)
  })
  it('sortie de certaines organisations : seules leurs clés', async () => {
    await revoquerClesApiUtilisateur('u1', ['orgA'])
    expect((updateMany.mock.calls[0][0] as { where: unknown }).where).toEqual({ createdBy: 'u1', revokedAt: null, organizationId: { in: ['orgA'] } })
  })
  it('liste d’organisations vide : rien à révoquer, aucune requête', async () => {
    expect(await revoquerClesApiUtilisateur('u1', [])).toBe(0)
    expect(updateMany).not.toHaveBeenCalled()
  })
})

describe('revoquerClesHorsPerimetre (sous-arbres)', () => {
  it('révoque les clés dans les organisations qui ne sont plus accessibles (appartenances et sous-arbres)', async () => {
    const { prisma } = await import('@/lib/prisma')
    ;(prisma as unknown as { user: { findUnique: unknown } }).user = { findUnique: vi.fn(async () => ({ role: 'ANALYSTE', isActive: true })) }
    access.mockResolvedValue({ all: false, ids: ['orgA', 'orgA-fille'] })
    await revoquerClesHorsPerimetre('u1')
    expect(access).toHaveBeenCalledWith('u1', 'ANALYSTE')
    expect((updateMany.mock.calls[0][0] as { where: unknown }).where).toEqual({ createdBy: 'u1', revokedAt: null, organizationId: { notIn: ['orgA', 'orgA-fille'] } })
  })
  it('accès à toutes les organisations : rien ; compte désactivé : toutes ses clés', async () => {
    const { prisma } = await import('@/lib/prisma')
    access.mockResolvedValue({ all: true, ids: [] })
    ;(prisma as unknown as { user: { findUnique: unknown } }).user = { findUnique: vi.fn(async () => ({ role: 'SUPER_ADMIN', isActive: true })) }
    expect(await revoquerClesHorsPerimetre('u1')).toBe(0)
    expect(updateMany).not.toHaveBeenCalled()
    ;(prisma as unknown as { user: { findUnique: unknown } }).user = { findUnique: vi.fn(async () => ({ role: 'ANALYSTE', isActive: false })) }
    await revoquerClesHorsPerimetre('u1')
    expect((updateMany.mock.calls[0][0] as { where: unknown }).where).toEqual({ createdBy: 'u1', revokedAt: null })
  })
})
