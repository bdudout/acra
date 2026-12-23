/**
 * Recette 2026-12-23, B1 — enregistrer un atelier ne détache plus les ateliers suivants : les ids survivent à la
 * réécriture (ateliers 2 à 5). Un id d'une autre analyse n'y modifie jamais rien.
 */
import { describe, it, expect, vi, beforeAll, beforeEach, afterAll } from 'vitest'
import { prisma } from '@/lib/prisma'
import { makeOrg, makeUser } from './helpers'

const session = vi.hoisted(() => ({ user: null as null | { id: string; role: string } }))
vi.mock('next-auth', () => ({ getServerSession: vi.fn(async () => (session.user ? { user: session.user } : null)) }))
vi.mock('@/lib/auth', () => ({ authOptions: {} }))
vi.mock('next/headers', () => ({ cookies: async () => ({ get: () => undefined }), headers: async () => new Headers() }))

import { PUT } from '@/app/api/analyses/[id]/workshop/[num]/route'

afterAll(async () => { await prisma.$disconnect() })

let orgId: string, userId: string, analyseId: string, autreId: string
beforeAll(async () => {
  orgId = (await makeOrg('Ids')).id
  userId = (await makeUser('ANALYSTE', [{ id: orgId, role: 'ADMIN' }])).id
  session.user = { id: userId, role: 'ANALYSTE' }
})

let ip = 0
const save = async (num: number, body: unknown, id = analyseId) => {
  const r = await PUT(new Request(`http://test.local/api/analyses/${id}/workshop/${num}`, {
    method: 'PUT',
    headers: { 'content-type': 'application/json', 'x-forwarded-for': `10.8.0.${++ip % 250}` },
    body: JSON.stringify(body),
  }) as never, { params: Promise.resolve({ id, num: String(num) }) })
  expect(r.status, await r.clone().text()).toBe(200)
}
/** Analyse telle que l'écran la charge (et la renvoie). */
const charger = (id = analyseId) => prisma.analyse.findUniqueOrThrow({
  where: { id },
  include: { cadrage: true, sourcesRisque: true, partiesPrenantes: true, scenariosStrategiques: true, scenariosOperationnels: true, risques: true, mesures: true },
})
const ids = (rows: { id: string }[]) => rows.map(r => r.id)

async function peupler(id: string) {
  const sr = await prisma.sourceRisque.create({ data: { analyseId: id, nom: 'Cybercriminel', categorie: 'CYBERCRIMINEL', objectifsVises: [{ id: 'ov1', nom: 'Extorsion' }] } })
  await prisma.partiePrenante.create({ data: { analyseId: id, nom: 'Infogérant', type: 'PRESTATAIRE', cle: 'k1' } })
  const ss = await prisma.scenarioStrategique.create({ data: { analyseId: id, nom: 'Rançongiciel', sourceRisqueId: sr.id, evenementsRedoutesIds: ['er1'] } })
  const so = await prisma.scenarioOperationnel.create({ data: { analyseId: id, nom: 'Hameçonnage', scenarioStrategiqueId: ss.id } })
  const r = await prisma.risque.create({ data: { analyseId: id, nom: 'Arrêt', scenarioOpId: so.id, gravite: 4, vraisemblance: 3, niveauRisque: 12 } })
  const m = await prisma.mesure.create({ data: { analyseId: id, nom: 'MFA', risqueId: r.id } })
  return { sr, ss, so, r, m }
}

let base: Awaited<ReturnType<typeof peupler>>
beforeEach(async () => {
  analyseId = (await prisma.analyse.create({ data: { userId, nom: 'Ids stables', organizationId: orgId } })).id
  autreId = (await prisma.analyse.create({ data: { userId, nom: 'Autre analyse', organizationId: orgId } })).id
  await prisma.cadrage.create({ data: { analyseId, evenementsRedoutes: [{ id: 'er1', description: 'Arrêt', gravite: 4 }] } })
  base = await peupler(analyseId)
})

describe('ids stables à la réécriture des ateliers', () => {
  it('ateliers 1 à 5 réenregistrés deux fois : tous les liens sont conservés', async () => {
    const entite = await prisma.entite.create({ data: { organizationId: orgId, nom: `DSI ${analyseId}`, type: 'SERVICE' } })
    await prisma.mesure.update({ where: { id: base.m.id }, data: { entite: 'DSI', entiteId: entite.id } })
    const derogation = await prisma.derogation.create({ data: { organizationId: orgId, risqueId: base.r.id, portee: 'RISQUE', intitule: 'D', motif: 'm', mesuresCompensatoires: 'c', demandeurId: userId } })
    const plan = await prisma.planAction.create({ data: { organizationId: orgId, titre: 'P', liens: { create: { type: 'RISQUE_ANALYSE', targetId: base.r.id } } } })
    const avant = await charger()
    for (let tour = 0; tour < 2; tour++) {
      let a = await charger()
      await save(1, a.cadrage)
      await save(2, { sourcesRisque: a.sourcesRisque.map(s => ({ ...s, nom: `${s.nom}+` })) })
      await save(3, { partiesPrenantes: a.partiesPrenantes, scenariosStrategiques: a.scenariosStrategiques.map(s => ({ ...s, description: 'ab' })) })
      a = await charger()
      await save(4, { scenariosOperationnels: a.scenariosOperationnels })
      a = await charger()
      await save(5, { risques: a.risques, mesures: a.mesures })
    }
    const apres = await charger()
    for (const k of ['sourcesRisque', 'partiesPrenantes', 'scenariosStrategiques', 'scenariosOperationnels', 'risques', 'mesures'] as const) {
      expect(ids(apres[k]), k).toEqual(ids(avant[k]))
      expect(apres[k][0].createdAt, k).toEqual(avant[k][0].createdAt)
    }
    expect(apres.sourcesRisque[0].nom).toBe('Cybercriminel++')
    expect(apres.scenariosStrategiques[0]).toMatchObject({ description: 'ab', sourceRisqueId: base.sr.id, evenementsRedoutesIds: ['er1'] })
    expect(apres.scenariosOperationnels[0].scenarioStrategiqueId).toBe(base.ss.id)
    expect(apres.risques[0].scenarioOpId).toBe(base.so.id)
    expect(apres.mesures[0]).toMatchObject({ risqueId: base.r.id, entiteId: entite.id })
    expect((await prisma.derogation.findUniqueOrThrow({ where: { id: derogation.id } })).risqueId).toBe(base.r.id)
    expect((await prisma.planActionLien.findFirstOrThrow({ where: { planActionId: plan.id } })).targetId).toBe(base.r.id)
  })

  it('ajout, suppression et ordre : la liste enregistrée est celle envoyée, l’id client est gardé', async () => {
    await save(3, { partiesPrenantes: [], scenariosStrategiques: [{ id: 'neuf-' + analyseId, nom: 'Neuf' }, base.ss] })
    expect(ids((await charger()).scenariosStrategiques)).toEqual(['neuf-' + analyseId, base.ss.id])
    await save(3, { partiesPrenantes: [], scenariosStrategiques: [base.ss] })
    const a = await charger()
    expect(ids(a.scenariosStrategiques)).toEqual([base.ss.id])
    expect(a.partiesPrenantes).toEqual([])
  })

  it('changer l’entité d’une mesure retire l’ancien rattachement au référentiel', async () => {
    const entite = await prisma.entite.create({ data: { organizationId: orgId, nom: `RH ${analyseId}`, type: 'SERVICE' } })
    await prisma.mesure.update({ where: { id: base.m.id }, data: { entite: 'RH', entiteId: entite.id } })
    const a = await charger()
    await save(5, { risques: a.risques, mesures: a.mesures.map(m => ({ ...m, entite: 'DSI' })) })
    expect((await charger()).mesures[0]).toMatchObject({ entite: 'DSI', entiteId: null })
  })
})

describe('ids d’une autre analyse', () => {
  it('ne modifient, ne déplacent et ne suppriment aucune ligne de l’autre analyse ; copies stables d’une sauvegarde à l’autre', async () => {
    await peupler(autreId)
    const cible = await charger(autreId)
    const envoyer = async () => {
      await save(2, { sourcesRisque: cible.sourcesRisque.map(s => ({ ...s, nom: 'pirate' })) })
      await save(3, { partiesPrenantes: cible.partiesPrenantes.map(s => ({ ...s, nom: 'pirate' })), scenariosStrategiques: cible.scenariosStrategiques.map(s => ({ ...s, nom: 'pirate' })) })
      await save(4, { scenariosOperationnels: cible.scenariosOperationnels.map(s => ({ ...s, nom: 'pirate' })) })
      await save(5, { risques: cible.risques.map(s => ({ ...s, nom: 'pirate' })), mesures: cible.mesures.map(s => ({ ...s, nom: 'pirate' })) })
      return charger()
    }
    const un = await envoyer()
    const deux = await envoyer()
    const contenu = (a: typeof cible) => ({ sr: a.sourcesRisque, pp: a.partiesPrenantes, ss: a.scenariosStrategiques, so: a.scenariosOperationnels, r: a.risques, m: a.mesures })
    expect(contenu(await charger(autreId))).toEqual(contenu(cible))
    for (const k of ['sourcesRisque', 'partiesPrenantes', 'scenariosStrategiques', 'scenariosOperationnels', 'risques', 'mesures'] as const) {
      expect(un[k][0].nom, k).toBe('pirate')
      expect(un[k][0].id, k).not.toBe(cible[k][0].id)
      expect(ids(deux[k]), k).toEqual(ids(un[k]))
    }
    expect(deux.mesures[0].risqueId).toBe(deux.risques[0].id)
  })

  it('un risque ne peut pas embarquer une écriture sur une dérogation d’une autre analyse', async () => {
    const autre = await peupler(autreId)
    const d = await prisma.derogation.create({ data: { organizationId: orgId, risqueId: autre.r.id, portee: 'RISQUE', intitule: 'D', motif: 'm', mesuresCompensatoires: 'c', demandeurId: userId } })
    const a = await charger()
    await save(5, { risques: a.risques.map(r => ({ ...r, derogations: { connect: [{ id: d.id }] } })), mesures: [] })
    expect((await prisma.derogation.findUniqueOrThrow({ where: { id: d.id } })).risqueId).toBe(autre.r.id)
  })
})
