// Déprovisionnement SCIM : après retrait de l'appartenance, les clés d'API du membre hors de son périmètre restant
// (cette organisation et les sous-arbres qu'elle couvrait) sont révoquées.
import { describe, expect, it, vi } from 'vitest'

const h = vi.hoisted(() => ({ findFirst: vi.fn(async () => ({ id: 'm1' })), del: vi.fn(async () => ({})), revoke: vi.fn(async () => 1) }))
vi.mock('@/lib/prisma', () => ({ prisma: { orgMembership: { findFirst: h.findFirst, delete: h.del } } }))
vi.mock('@/lib/api-key-revocation.server', () => ({ revoquerClesHorsPerimetre: h.revoke }))

import { scimDeprovision } from '@/lib/scim.server'

describe('scimDeprovision — clés d’API', () => {
  it('retire l’appartenance puis révoque les clés hors périmètre du membre', async () => {
    expect(await scimDeprovision('orgA', 'u1')).toBe(true)
    expect(h.del).toHaveBeenCalled()
    expect(h.revoke).toHaveBeenCalledWith('u1')
  })
})
