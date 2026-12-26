/** Reprise de l'existant : la migration relie le responsable déjà écrit à son compte s'il est écrit par l'adresse e-mail d'un membre actif. */
import { readFileSync } from 'node:fs'
import { afterAll, describe, expect, it } from 'vitest'
import { prisma } from '@/lib/prisma'

const SQL = readFileSync('prisma/migrations/20261226190000_plan_action_porteur_id/migration.sql', 'utf8').split(';').find(x => x.includes('UPDATE "PlanAction"'))!
const u = Date.now().toString(36)
const mail = (n: string) => `${n}-${u}@reprise.test`
let orgs: string[] = []

describe('migration porteurId — reprise', () => {
  it('relie le seul e-mail exact d’un membre actif ; un nom, même unique, n’est jamais relié', async () => {
    const [a, b] = await Promise.all(['a', 'b'].map(x => prisma.organization.create({ data: { nom: `Reprise ${x}`, slug: `reprise-${x}-${u}` } })))
    orgs = [a.id, b.id]
    const membre = (cle: string, name: string, org: string, isActive = true) => prisma.user.create({ data: { email: mail(cle), name, isActive, memberships: { create: { organizationId: org, role: 'ANALYSTE' } } } })
    const alice = await membre('alice', 'Alice Unique', a.id)
    await membre('jean1', 'Jean Double', a.id); await membre('jean2', 'Jean Double', a.id)
    await membre('parti', 'Paul Parti', a.id, false); await membre('ailleurs', 'Eve Ailleurs', b.id)
    const usurpateur = await membre('faux', mail('alice'), a.id)
    const plan = (porteur: string | null) => prisma.planAction.create({ data: { organizationId: a.id, titre: 'x', statut: 'A_FAIRE', porteur } })
    const cas: [string | null, string | null][] = [[' alice unique ', null], [mail('alice').toUpperCase(), alice.id], [` ${mail('alice')} `, alice.id], [mail('faux'), usurpateur.id], [mail('parti'), null], [mail('ailleurs'), null], ['Jean Double', null], ['Équipe réseau', null], ['Paul Parti', null], ['Eve Ailleurs', null], [null, null], ['', null]]
    const plans = await Promise.all(cas.map(([p]) => plan(p)))
    await prisma.$executeRawUnsafe(SQL)
    for (const [i, [p, attendu]] of cas.entries()) expect((await prisma.planAction.findUniqueOrThrow({ where: { id: plans[i].id } })).porteurId, String(p)).toBe(attendu)
  })
  afterAll(async () => { await prisma.user.deleteMany({ where: { email: { endsWith: `-${u}@reprise.test` } } }); await prisma.organization.deleteMany({ where: { id: { in: orgs } } }) })
})
