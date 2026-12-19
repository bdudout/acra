// G5b — préférence « récapitulatif Mes actions » sur le profil : lue par GET, modifiée par PATCH, seulement pour
// l'utilisateur de la session (aucun identifiant accepté dans le corps).
import { beforeEach, describe, expect, it, vi } from 'vitest'

const m = vi.hoisted(() => ({ findUnique: vi.fn(), update: vi.fn(), policy: vi.fn(), audit: vi.fn() }))
vi.mock('@/lib/with-access.server', () => ({
  withAccess: (_o: unknown, h: (req: Request, ctx: unknown) => unknown) => (req: Request) => h(req, { user: { id: 'moi', role: 'ANALYSTE' } }),
}))
vi.mock('@/lib/prisma', () => ({ prisma: { user: { findUnique: m.findUnique, update: m.update }, passwordPolicy: { findUnique: m.policy } } }))
vi.mock('@/lib/logger', () => ({ auditLog: m.audit, getClientIp: () => '127.0.0.1' }))
vi.mock('@/lib/demo-server', () => ({ isDemoInstance: async () => false }))

import { GET, PATCH } from '@/app/api/user/profile/route'

const patch = (body: unknown) => (PATCH as unknown as (r: Request) => Promise<Response>)(new Request('http://x/api/user/profile', { method: 'PATCH', body: JSON.stringify(body) }))

beforeEach(() => {
  vi.clearAllMocks()
  m.policy.mockResolvedValue(null)
  m.update.mockImplementation(async ({ data }: { data: Record<string, unknown> }) => ({ id: 'moi', name: 'Moi', email: 'moi@x.fr', phone: null, recapActionsActif: true, ...data }))
})

describe('/api/user/profile — récapitulatif « Mes actions »', () => {
  it('GET expose la préférence', async () => {
    m.findUnique.mockResolvedValue({ id: 'moi', name: 'Moi', email: 'moi@x.fr', role: 'ANALYSTE', phone: null, recapActionsActif: false })
    const res = await (GET as unknown as (r: Request) => Promise<Response>)(new Request('http://x/api/user/profile'))
    expect((await res.json()).user.recapActionsActif).toBe(false)
    expect(m.findUnique.mock.calls[0][0].select.recapActionsActif).toBe(true)
  })
  it('PATCH { recapActionsActif } seul : met à jour l’utilisateur de la session, sans toucher au nom ; journalisé', async () => {
    const res = await patch({ recapActionsActif: false })
    expect(res.status).toBe(200)
    expect(m.update).toHaveBeenCalledWith(expect.objectContaining({ where: { id: 'moi' }, data: { recapActionsActif: false } }))
    expect(m.audit).toHaveBeenCalledWith('PROFILE_UPDATED', expect.objectContaining({ userId: 'moi', details: expect.objectContaining({ recapActionsActif: false }) }))
  })
  it('un identifiant dans le corps est ignoré : on ne modifie jamais un autre utilisateur', async () => {
    await patch({ recapActionsActif: false, id: 'autre', userId: 'autre' })
    expect(m.update).toHaveBeenCalledTimes(1)
    expect(m.update.mock.calls[0][0].where).toEqual({ id: 'moi' })
  })
  it('valeur non booléenne ou corps vide → 400 sans écriture', async () => {
    expect((await patch({ recapActionsActif: 'non' })).status).toBe(400)
    expect((await patch({})).status).toBe(400)
    expect(m.update).not.toHaveBeenCalled()
  })
  it('téléphone seul : enregistré sans exiger le nom', async () => {
    expect((await patch({ phone: '+33 6 12' })).status).toBe(200)
    expect(m.update.mock.calls[0][0].data).toEqual({ phone: '+33 6 12' })
  })
  it('mise à jour du nom inchangée', async () => {
    expect((await patch({ name: 'Nouveau', phone: '+33 6' })).status).toBe(200)
    expect(m.update.mock.calls[0][0].data).toEqual({ name: 'Nouveau', phone: '+33 6' })
  })
})
