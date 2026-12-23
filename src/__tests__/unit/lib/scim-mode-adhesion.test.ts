/** Audit 2026-12-23 — SCIM respecte le mode d'adhésion : en INVITATION, ni compte ni appartenance sans consentement. */
import { beforeEach, describe, expect, it, vi } from 'vitest'

const h = vi.hoisted(() => ({ mode: 'INVITATION', user: null as unknown, membre: null as unknown, creerUser: vi.fn(), creerMembre: vi.fn(), inviter: vi.fn(async (_a: unknown) => ({ emailed: true, invitationId: 'inv1' })) }))
vi.mock('@/lib/prisma', () => ({ prisma: {
  user: { findUnique: async () => h.user, create: h.creerUser },
  orgMembership: { findFirst: async () => h.membre, findUnique: async () => null, create: h.creerMembre },
} }))
vi.mock('@/lib/org-invitation.server', () => ({ getMembershipMode: async () => ({ mode: h.mode, notify: true }), inviteToOrganization: h.inviter }))
vi.mock('@/lib/detachement-membre.server', () => ({ detacherMembre: vi.fn() }))

import { scimProvision } from '@/lib/scim.server'

const champs = { email: 'v@autre.fr', name: 'V', active: true }
beforeEach(() => { vi.clearAllMocks(); h.mode = 'INVITATION'; h.user = null; h.membre = null })

describe('scimProvision', () => {
  it('INVITATION : même résultat que le compte existe ou non, une invitation part', async () => {
    const inconnu = await scimProvision('o1', champs, 'k')
    h.user = { id: 'u1', email: champs.email, name: 'Vrai Nom', isActive: true }
    expect(await scimProvision('o1', champs, 'k')).toEqual(inconnu)
    expect(inconnu).toMatchObject({ conflict: false, invited: true, resource: { id: 'inv1', active: false } })
    expect(h.inviter).toHaveBeenCalledWith(expect.objectContaining({ organizationId: 'o1', email: champs.email, role: 'LECTEUR', scope: 'NODE' }))
    expect(h.creerMembre).not.toHaveBeenCalled(); expect(h.creerUser).not.toHaveBeenCalled()
  })
  it('DIRECT : rattachement immédiat conservé', async () => {
    h.mode = 'DIRECT'; h.user = { id: 'u1', email: champs.email, name: 'V', isActive: true }
    expect(await scimProvision('o1', champs, 'k')).toMatchObject({ conflict: false, resource: { id: 'u1' } })
    expect(h.creerMembre).toHaveBeenCalled(); expect(h.inviter).not.toHaveBeenCalled()
  })
})
