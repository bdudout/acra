/**
 * File des propositions MCP sur base réelle (MCP-3) : deux décisions simultanées sur la
 * même proposition n'en appliquent qu'une ; l'autre reçoit 409.
 *  - deux acceptations d'un risque → un seul risque créé ;
 *  - acceptation et rejet simultanés → exactement une décision, cohérente avec la base ;
 *  - deux acceptations d'un projet 360 (brique à transaction propre, réservation) → une seule analyse.
 */
import { describe, it, expect, vi, beforeAll, afterAll } from 'vitest'
import { prisma } from '@/lib/prisma'
import { makeOrg, makeUser, jsonRequest } from './helpers'

const session = vi.hoisted(() => ({ user: null as null | { id: string; role: string }, activeOrg: undefined as string | undefined }))
vi.mock('next-auth', () => ({ getServerSession: vi.fn(async () => (session.user ? { user: session.user } : null)) }))
vi.mock('@/lib/auth', () => ({ authOptions: {} }))
vi.mock('next/headers', () => ({ cookies: async () => ({ get: () => (session.activeOrg ? { value: session.activeOrg } : undefined) }), headers: async () => new Headers() }))

import { PATCH } from '@/app/api/mcp-proposals/[id]/route'

afterAll(async () => { await prisma.$disconnect() })

let org: { id: string }, admin: { id: string; role: string }, analyseId: string
const ctx = (id: string) => ({ params: Promise.resolve({ id }) }) as never
const decider = (id: string, action: 'accept' | 'reject') => PATCH(jsonRequest({ action }), ctx(id))
const proposerRisque = async (nom: string) => (await prisma.mcpProposal.create({
  data: { organizationId: org.id, type: 'risk', targetType: 'ANALYSE', targetId: analyseId, payload: { nom, gravite: 3, vraisemblance: 2, niveauRisque: 6, strategie: 'REDUIRE' } },
})).id

beforeAll(async () => {
  org = await makeOrg('MCP concurrence')
  await prisma.organizationConfig.upsert({ where: { id: org.id }, create: { id: org.id, projets360Active: true }, update: { projets360Active: true } })
  const u = await makeUser('ANALYSTE', [{ id: org.id, role: 'ADMIN' }])
  admin = { id: u.id, role: 'ANALYSTE' }
  session.user = admin; session.activeOrg = org.id
  analyseId = (await prisma.analyse.create({ data: { userId: u.id, nom: 'Paiements', organizationId: org.id } })).id
})

describe('décision exclusive d’une proposition MCP (MCP-3)', () => {
  it('deux acceptations simultanées → une seule application, l’autre 409', async () => {
    const id = await proposerRisque('Rançongiciel concurrent')
    const [a, b] = await Promise.all([decider(id, 'accept'), decider(id, 'accept')])
    expect([a.status, b.status].sort()).toEqual([200, 409])
    expect(await prisma.risque.count({ where: { analyseId, nom: 'Rançongiciel concurrent' } })).toBe(1)
    const p = await prisma.mcpProposal.findUniqueOrThrow({ where: { id } })
    const risque = await prisma.risque.findFirstOrThrow({ where: { analyseId, nom: 'Rançongiciel concurrent' } })
    expect(p).toMatchObject({ statut: 'ACCEPTEE', appliedId: risque.id, reviewedById: admin.id })
  })

  it('acceptation et rejet simultanés → une seule décision, cohérente avec la base', async () => {
    const id = await proposerRisque('Fuite concurrente')
    const [acc, rej] = await Promise.all([decider(id, 'accept'), decider(id, 'reject')])
    expect([acc.status, rej.status].sort()).toEqual([200, 409])
    const p = await prisma.mcpProposal.findUniqueOrThrow({ where: { id } })
    const crees = await prisma.risque.count({ where: { analyseId, nom: 'Fuite concurrente' } })
    if (acc.status === 200) { expect(p.statut).toBe('ACCEPTEE'); expect(crees).toBe(1) } else { expect(p.statut).toBe('REJETEE'); expect(crees).toBe(0) }
  })

  it('proposition déjà décidée → 409 sans nouvelle écriture', async () => {
    const id = await proposerRisque('Déjà décidé')
    expect((await decider(id, 'reject')).status).toBe(200)
    expect((await decider(id, 'accept')).status).toBe(409)
    expect(await prisma.risque.count({ where: { analyseId, nom: 'Déjà décidé' } })).toBe(0)
  })

  it('projet 360 (transaction propre à la brique) : deux acceptations simultanées → une seule analyse créée', async () => {
    const nom = `Projet concurrent ${org.id}`
    const id = (await prisma.mcpProposal.create({
      data: { organizationId: org.id, type: 'projet360', targetType: 'ORGANISATION', targetId: org.id, payload: { nom, secteur: 'Santé / Médico-social', patternsArchi: ['EXPOSITION_INTERNET'] } },
    })).id
    const [a, b] = await Promise.all([decider(id, 'accept'), decider(id, 'accept')])
    expect([a.status, b.status].sort()).toEqual([200, 409])
    expect(await prisma.analyse.count({ where: { organizationId: org.id, nom } })).toBe(1)
    expect((await prisma.mcpProposal.findUniqueOrThrow({ where: { id } })).statut).toBe('ACCEPTEE')
  })

  it('réservation EN_COURS abandonnée (crash entre réservation et finalisation) : libérée après le délai, puis acceptée une seule fois', async () => {
    const id = await proposerRisque('Réservation abandonnée')
    await prisma.mcpProposal.update({ where: { id }, data: { statut: 'EN_COURS' } })
    expect((await decider(id, 'accept')).status).toBe(409) // réservation récente : une acceptation est peut-être en cours
    await prisma.$executeRaw`UPDATE "McpProposal" SET "updatedAt" = now() - interval '20 minutes' WHERE id = ${id}`
    const [a, b] = await Promise.all([decider(id, 'accept'), decider(id, 'accept')])
    expect([a.status, b.status].sort()).toEqual([200, 409])
    expect(await prisma.risque.count({ where: { analyseId, nom: 'Réservation abandonnée' } })).toBe(1)
    expect((await prisma.mcpProposal.findUniqueOrThrow({ where: { id } })).statut).toBe('ACCEPTEE')
  })

  it('paquet d’import : décision prise dans la transaction d’import ; deux acceptations simultanées → un seul import', async () => {
    const titre = `Import concurrent ${org.id}`
    const id = (await prisma.mcpProposal.create({
      data: { organizationId: org.id, type: 'analysis_import', targetType: 'ANALYSE', targetId: analyseId, payload: { idempotencyKey: `mcp-imp-${org.id}`, analysis: { title: 'Paiements' }, risks: [{ externalId: 'R1', title: titre }] } },
    })).id
    const [a, b] = await Promise.all([decider(id, 'accept'), decider(id, 'accept')])
    expect([a.status, b.status].sort()).toEqual([200, 409])
    expect(await prisma.risque.count({ where: { analyseId, nom: titre } })).toBe(1)
    expect(await prisma.mcpProposal.findUniqueOrThrow({ where: { id } })).toMatchObject({ statut: 'ACCEPTEE', appliedId: analyseId })
  })

  it('paquet d’import sur une analyse gelée (risques résiduels acceptés) → 403 ANALYSE_GELEE, rien n’est écrit', async () => {
    await prisma.organizationConfig.update({ where: { id: org.id }, data: { gelApresAcceptationActive: true } })
    const gelee = (await prisma.analyse.create({ data: { userId: admin.id, nom: 'Gelée', organizationId: org.id, risquesResiduelsStatut: 'ACCEPTES' } })).id
    const id = (await prisma.mcpProposal.create({
      data: { organizationId: org.id, type: 'analysis_import', targetType: 'ANALYSE', targetId: gelee, payload: { idempotencyKey: `mcp-gel-${org.id}`, analysis: { title: 'Gelée' }, risks: [{ externalId: 'R1', title: 'Interdit' }] } },
    })).id
    const res = await decider(id, 'accept')
    expect(res.status).toBe(403)
    expect(await prisma.risque.count({ where: { analyseId: gelee } })).toBe(0)
    expect((await prisma.mcpProposal.findUniqueOrThrow({ where: { id } })).statut).toBe('EN_ATTENTE')
    await prisma.organizationConfig.update({ where: { id: org.id }, data: { gelApresAcceptationActive: false } })
  })
})
