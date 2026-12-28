// Préparation NIS 2 sur une vraie base : persistance, états déduits de l'existant, isolation, rôles, nombre de requêtes, cascade.
import { readFileSync } from 'node:fs'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import { prisma } from '@/lib/prisma'
import { makeOrg, makeUser } from './helpers'

const session = vi.hoisted(() => ({ user: null as null | { id: string; role: string } }))
vi.mock('next-auth', () => ({ getServerSession: vi.fn(async () => (session.user ? { user: session.user } : null)) }))
vi.mock('@/lib/auth', () => ({ authOptions: {} }))
vi.mock('next/headers', () => ({ cookies: async () => ({ get: () => undefined }), headers: async () => new Headers() }))
// La vraie fonction redirect / notFound lève : on la rend lisible.
vi.mock('next/navigation', () => ({ notFound: () => { throw new Error('404') }, redirect: (u: string) => { throw new Error(`→ ${u}`) }, useRouter: () => ({}) }))
vi.mock('@/components/Navbar', () => ({ default: () => null }))
vi.mock('@/components/Nis2Preparation', () => ({ default: () => null }))
import Nis2Preparation from '@/components/Nis2Preparation'
import Nis2Page from '@/app/conformite/nis2/page'
import { PATCH } from '@/app/api/organizations/[orgId]/nis2/route'
import { chargerPreparations, lienNis2Visible, rolesParOrganisation } from '@/lib/nis2-preparation.server'
import { getOrgConfigs, upsertOrgConfig } from '@/lib/org-config.server'

const patch = (orgId: string, body: unknown) => PATCH(new Request('http://test.local/api', { method: 'PATCH', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }) as never, { params: Promise.resolve({ orgId }) })
const charger = async (...ids: string[]) => chargerPreparations(ids, await getOrgConfigs(ids))

let A: { id: string }, B: { id: string }, rssi: { id: string; role: string }
beforeAll(async () => {
  A = await makeOrg('A'); B = await makeOrg('B')
  rssi = await makeUser('RSSI', [{ id: A.id, role: 'RSSI' }, { id: B.id, role: 'LECTEUR' }])
  session.user = { id: rssi.id, role: 'RSSI' }
})
afterAll(async () => {
  await prisma.organization.deleteMany({ where: { id: { in: [A.id, B.id] } } })
  await prisma.user.deleteMany({ where: { id: rssi.id } })
  await prisma.$disconnect()
})

describe('préparation NIS 2', () => {
  it('enregistre par morceaux, relit les mêmes jours, une seule ligne ; journalise sans donnée personnelle', async () => {
    expect((await patch(A.id, { statut: 'IMPORTANTE', reponses: { type: 'COMMUNAUTE_COMMUNES' } })).status).toBe(200)
    expect((await patch(A.id, { preEnregistreLe: '2026-12-01', contactNom: 'Alex Test', contactEmail: 'alex@test.acra' })).status).toBe(200)
    const [v] = await charger(A.id)
    expect(v).toMatchObject({ statut: 'IMPORTANTE', reponses: { type: 'COMMUNAUTE_COMMUNES' }, recyfObligatoire: true, saisie: { preEnregistreLe: '2026-12-01', contactNom: 'Alex Test' }, prochaine: 'direction', mesures: { total: 15 } })
    expect(await prisma.preparationNis2.count({ where: { organizationId: A.id } })).toBe(1)
    const journal = await prisma.auditLog.findMany({ where: { action: 'NIS2_PREPARATION_UPDATED', targetId: A.id } })
    expect(journal).toHaveLength(2)
    expect(JSON.stringify(journal.map(j => j.details))).not.toMatch(/Alex Test|alex@test/)
  })
  it('lecteur de B : 403, rien n’est écrit ; organisation étrangère : 403', async () => {
    const C = await makeOrg('C')
    for (const o of [B, C]) expect((await patch(o.id, { statut: 'ESSENTIELLE' })).status).toBe(403)
    expect(await prisma.preparationNis2.count({ where: { organizationId: { in: [B.id, C.id] } } })).toBe(0)
    expect([...(await rolesParOrganisation('RSSI', [{ organizationId: A.id, role: 'RSSI', scope: 'NODE' }], [A.id, C.id]))]).toEqual([[A.id, 'RSSI']])
    await prisma.organization.delete({ where: { id: C.id } })
  })
  it('déduit mesures, écarts, exercice et incidents de l’existant, sans mélanger les organisations', async () => {
    await prisma.conformite.create({ data: { organizationId: A.id, referentiel: 'RECYF', entries: [{ ref: 'RECYF-OS1', statut: 'conforme' }, { ref: 'RECYF-OS2', statut: 'non_conforme' }, { ref: 'RECYF-OS3', statut: 'partiel' }, { ref: 'RECYF-OS18', statut: 'conforme' }] } })
    await prisma.planAction.create({ data: { organizationId: A.id, titre: 'Corriger', liens: { create: { type: 'CONFORMITE', targetId: 'RECYF', ref: 'RECYF-OS2' } } } })
    await prisma.testResilience.create({ data: { organizationId: A.id, annee: 2026, intitule: 'Exercice', type: 'SCENARIO', statut: 'REALISE', dateRealisation: new Date('2026-11-03') } })
    await prisma.organizationConfig.create({ data: { id: A.id, incidentsActive: true } })
    const vues = await charger(A.id, B.id)
    expect(vues.find(v => v.orgId === A.id)).toMatchObject({ mesures: { evalues: 3, total: 15, taux: 33, facultatifs: { evalues: 1, total: 5 } }, ecarts: { total: 2, sansAction: 1 }, exercice: { le: '2026-11-03', test: true }, incidentsActive: true })
    expect(vues.find(v => v.orgId === B.id)).toMatchObject({ statut: 'A_DETERMINER', mesures: { evalues: 0 }, ecarts: { total: 0 }, exercice: null })
    expect(await lienNis2Visible(A.id, 'RSSI', { nis2Active: true })).toBe(true)
    expect(await lienNis2Visible(B.id, 'RSSI', { nis2Active: true })).toBe(false)
  })
  it('page : organisation gérée, puis 404 hors périmètre ou sans droit de lecture', async () => {
    type El = { type?: unknown; props?: { children?: unknown } & Record<string, unknown> }
    const trouver = (e: unknown): El | undefined => Array.isArray(e) ? e.map(trouver).find(Boolean) : !e || typeof e !== 'object' ? undefined : (e as El).type === Nis2Preparation ? e as El : trouver((e as El).props?.children)
    const ouvrir = async (org?: string) => trouver(await Nis2Page({ searchParams: Promise.resolve({ org }) }))?.props
    const props = await ouvrir(A.id)
    expect(props).toMatchObject({ peutGerer: true, estAdmin: false, groupe: null, vue: { orgId: A.id } })
    expect((props?.referentiels as { code: string }[]).map(r => r.code)).toContain('RECYF')
    // Lecteur de B, puis organisation inconnue : introuvables.
    await expect(ouvrir(B.id)).rejects.toThrow('404')
    await expect(ouvrir('inconnue')).rejects.toThrow('404')
    // Vue groupe : la filiale couverte par le rôle de la société mère, jamais B ; un seul statut par entité, non hérité.
    const f = `${A.id}-f`
    const fille = await prisma.organization.create({ data: { id: f, nom: 'Filiale', slug: f, parentId: A.id, path: `/${A.id}/${f}/` } })
    await prisma.orgMembership.updateMany({ where: { userId: rssi.id, organizationId: A.id }, data: { scope: 'SUBTREE' } })
    const groupe = (await ouvrir(A.id))?.groupe as { page: number; pages: number; lignes: { orgId: string; statut: string }[] }
    expect(groupe).toMatchObject({ page: 1, pages: 1 })
    // Rien d'autre que le nécessaire ne part au navigateur (ni contact, ni réponses, ni évaluations).
    for (const l of groupe.lignes) expect(Object.keys(l).sort()).toEqual(['avancement', 'horsStatut', 'nom', 'orgId', 'prochaine', 'statut'])
    expect(groupe.lignes.map(v => [v.orgId, v.statut])).toEqual([[A.id, 'IMPORTANTE'], [fille.id, 'A_DETERMINER']])
    expect((await ouvrir(fille.id))?.vue).toMatchObject({ orgId: fille.id })
    await prisma.organization.delete({ where: { id: fille.id } })
  })
  it('niveau ORGANISATION : seul le suivi de l’organisation ; niveau ENTITE : suivis évalués, couverture par entité', async () => {
    const o = await makeOrg('N')
    const ecart = (ref: string, traitement?: string) => ({ ref, statut: 'non_conforme', ...(traitement && { traitement }) })
    await prisma.organizationConfig.create({ data: { id: o.id, conformiteActive: true, conformiteNiveau: 'ORGANISATION' } })
    await prisma.conformite.createMany({ data: [
      { organizationId: o.id, referentiel: 'RECYF', entries: [ecart('RECYF-OS1', 'plan_action'), ecart('RECYF-OS2', 'derogation'), ecart('RECYF-OS3', 'acceptation_risque')] },
      { organizationId: o.id, referentiel: 'RECYF', entite: 'DSI', portee: 'ENTITE', entries: [ecart('RECYF-OS1')] },
      { organizationId: o.id, referentiel: 'RECYF', entite: 'Vide', portee: 'ENTITE', entries: [] },
    ] })
    const lire = async () => (await charger(o.id))[0]
    // Étiquettes sans action ni dérogation réelles : non couvertes.
    expect(await lire()).toMatchObject({ suiviEntites: false, mesures: { evalues: 3, total: 20 }, ecarts: { total: 3, sansAction: 2 } })
    const t = await prisma.conformiteTraitement.create({ data: { organizationId: o.id, referentiel: 'RECYF', refs: ['RECYF-OS1'], type: 'PLAN_ACTION', intitule: 'P' } })
    const demandeur = await makeUser('RSSI', [o])
    const d = await prisma.derogation.create({ data: { organizationId: o.id, portee: 'CONTROLE', referentiel: 'RECYF', ref: 'RECYF-OS2', intitule: 'D', motif: 'm', mesuresCompensatoires: 'c', demandeurId: demandeur.id, statut: 'DEMANDEE', dateFin: new Date(Date.now() + 9e8) } })
    expect((await lire()).ecarts.sansAction).toBe(1) // dérogation seulement demandée
    await prisma.derogation.update({ where: { id: d.id }, data: { statut: 'ACTIVE' } })
    expect((await lire()).ecarts.sansAction).toBe(0)
    await prisma.derogation.update({ where: { id: d.id }, data: { dateFin: new Date(Date.now() - 9e8) } })
    await prisma.conformiteTraitement.update({ where: { id: t.id }, data: { statut: 'FAIT' } })
    expect((await lire()).ecarts.sansAction).toBe(2) // expirée ; action terminée, écart toujours là

    await prisma.organizationConfig.update({ where: { id: o.id }, data: { conformiteNiveau: 'ENTITE' } })
    await prisma.conformiteTraitement.create({ data: { organizationId: o.id, referentiel: 'RECYF', entite: 'DSI', refs: ['RECYF-OS1'], type: 'PLAN_ACTION', intitule: 'P2' } })
    // Le suivi vide est ignoré ; l'action de DSI ne couvre que l'écart de DSI.
    expect(await lire()).toMatchObject({ suiviEntites: true, mesures: { evalues: 4, total: 40 }, ecarts: { total: 4, sansAction: 2 } })
    await prisma.organization.delete({ where: { id: o.id } }); await prisma.user.delete({ where: { id: demandeur.id } })
  })
  it('migration : une filiale déjà configurée suit le groupe qui éteint l’option', async () => {
    const f = `${B.id}-f`
    await prisma.organization.create({ data: { id: f, nom: 'F', slug: f, parentId: B.id, path: `/${B.id}/${f}/` } })
    await prisma.organizationConfig.createMany({ data: [{ id: B.id, nis2Active: true }, { id: f, nis2Active: true, clesHeritees: ['kriActive'] }] })
    // La mise à jour des lignes existantes, telle qu'écrite dans la migration.
    const sql = readFileSync('prisma/migrations/20261227220000_preparation_nis2/migration.sql', 'utf8').match(/UPDATE "OrganizationConfig"[^;]+;/)![0]
    await prisma.$executeRawUnsafe(sql); await prisma.$executeRawUnsafe(sql)
    const cles = async (id: string) => (await prisma.organizationConfig.findUniqueOrThrow({ where: { id } })).clesHeritees
    expect(await cles(f)).toEqual(['kriActive', 'nis2Active'])
    expect(await cles(B.id)).toEqual([])
    await upsertOrgConfig(B.id, { nis2Active: false })
    expect((await getOrgConfigs([f])).get(f)?.nis2Active).toBe(false)
    await prisma.organization.delete({ where: { id: f } })
  })
  it('option désactivée : 403', async () => {
    await prisma.organizationConfig.update({ where: { id: A.id }, data: { nis2Active: false } })
    expect((await patch(A.id, { contactNom: 'X' })).status).toBe(403)
    expect((await getOrgConfigs([A.id])).get(A.id)?.nis2Active).toBe(false)
    await expect(Nis2Page({ searchParams: Promise.resolve({ org: A.id }) })).rejects.toThrow('404')
  })
  it('la suppression de l’organisation supprime sa préparation (cascade)', async () => {
    const D = await makeOrg('D')
    await prisma.preparationNis2.create({ data: { organizationId: D.id } })
    await prisma.organization.delete({ where: { id: D.id } })
    expect(await prisma.preparationNis2.count({ where: { organizationId: D.id } })).toBe(0)
  })
})
