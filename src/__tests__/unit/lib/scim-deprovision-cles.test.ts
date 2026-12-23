// Déprovisionnement SCIM : sortie complète du membre (accès, analyses, rôle, clés d'API : lib/detachement-membre.server),
// y compris pour le dernier ADMIN — un départ constaté par l'annuaire coupe toujours l'accès.
import { describe, expect, it, vi } from 'vitest'

const h = vi.hoisted(() => ({ findFirst: vi.fn(async (): Promise<{ id: string } | null> => ({ id: 'm1' })), detacher: vi.fn(async () => ({ ok: true })) }))
vi.mock('@/lib/prisma', () => ({ prisma: { orgMembership: { findFirst: h.findFirst } } }))
vi.mock('@/lib/detachement-membre.server', () => ({ detacherMembre: h.detacher }))
vi.mock('@/lib/org-invitation.server', () => ({ getMembershipMode: vi.fn(), inviteToOrganization: vi.fn() }))

import { scimDeprovision } from '@/lib/scim.server'

describe('scimDeprovision', () => {
  it('détache le membre de l’organisation de la clé', async () => {
    expect(await scimDeprovision('orgA', 'u1')).toBe(true)
    expect(h.detacher).toHaveBeenCalledWith({ userId: 'u1', organizationIds: ['orgA'], dernierAdmin: 'autoriser' })
  })
  it('compte hors de l’organisation : false, rien n’est modifié', async () => {
    h.detacher.mockClear(); h.findFirst.mockResolvedValueOnce(null)
    expect(await scimDeprovision('orgA', 'u2')).toBe(false)
    expect(h.detacher).not.toHaveBeenCalled()
  })
})
