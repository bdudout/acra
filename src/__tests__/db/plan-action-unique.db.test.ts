/**
 * « Un seul plan d'action » sur base réelle (docs/specs/plan-action-unique.md) : routes appelées directement, seule la
 * session est simulée. Une action = une ligne ; couverture exacte ; droits jamais élargis (analyse privée, autre
 * organisation, responsable seul) ; accord du responsable ; écritures concurrentes ; export.
 */
import { describe, it, expect, vi, beforeAll, beforeEach, afterAll } from 'vitest'
import { NextRequest } from 'next/server'
import ExcelJS from 'exceljs'
import { prisma } from '@/lib/prisma'
import { makeOrg, makeUser } from './helpers'

const session = vi.hoisted(() => ({ user: null as null | { id: string; role: string }, activeOrg: undefined as string | undefined }))
vi.mock('next-auth', () => ({ getServerSession: vi.fn(async () => (session.user ? { user: session.user } : null)) }))
vi.mock('@/lib/auth', () => ({ authOptions: {} }))
vi.mock('next/headers', () => ({ cookies: async () => ({ get: () => (session.activeOrg ? { value: session.activeOrg } : undefined) }), headers: async () => new Headers() }))

import { GET as liste } from '@/app/api/actions/route'
import { GET as exporter } from '@/app/api/actions/export/route'
import { GET as proches } from '@/app/api/organizations/[orgId]/plans-actions/proches/route'
import { GET as fiche, PATCH as modifier } from '@/app/api/organizations/[orgId]/plans-actions/[id]/route'
import { POST as ajuster } from '@/app/api/organizations/[orgId]/plans-actions/[id]/ajustements/route'
import { PATCH as repondre } from '@/app/api/organizations/[orgId]/plans-actions/[id]/ajustements/[ajId]/route'
import { POST as vu } from '@/app/api/organizations/[orgId]/plans-actions/[id]/vu/route'
import { POST as actionRisque } from '@/app/api/risk-items/[id]/actions/route'
import { DELETE as supprimerAction } from '@/app/api/risk-items/[id]/actions/[actionId]/route'
import { PATCH as deciderMcp } from '@/app/api/mcp-proposals/[id]/route'
import { GET as promotable } from '@/app/api/organizations/[orgId]/action-items/promotable/route'
import { riskActionsByRiskItem } from '@/lib/plan-action.server'

type U = { id: string; role: string; name: string }
let org: { id: string }, autre: { id: string }
let rm: U, porteur: U, lecteur: U, auteur: U, etranger: U
let mission: { id: string }, privee: { id: string }, mesure: { id: string }
const en = (u: U, o = org.id) => { session.user = { id: u.id, role: u.role }; session.activeOrg = o }
const ctx = (params: Record<string, string>) => ({ params: Promise.resolve(params) }) as never
let n = 0
const req = (method: string, body?: unknown, url = 'http://test.local/api') => new NextRequest(url, {
  method, headers: { 'content-type': 'application/json', 'x-forwarded-for': `10.8.${++n % 250}.${(n * 7) % 250}` }, ...(body ? { body: JSON.stringify(body) } : {}),
}) as never
const accord = (actif: boolean) => prisma.organizationConfig.update({ where: { id: org.id }, data: { ajustementsAccordPorteurActive: actif } })
const plan = (titre: string, o: Record<string, unknown> = {}, liens: { type: string; targetId: string; ref?: string }[] = []) =>
  prisma.planAction.create({ data: { organizationId: org.id, titre, porteur: porteur.name, statut: 'A_FAIRE', ...o, liens: { create: liens } } })
const constat = (intitule: string) => prisma.auditConstat.create({ data: { organizationId: org.id, missionId: mission.id, intitule, recommandation: intitule } })
const risque = (intitule: string) => prisma.riskItem.create({ data: { organizationId: org.id, intitule } })
interface Item { id: string; titre: string; source: string; sourceId: string; planActionId: string | null; lien: string | null; lienObjet: unknown; origines: { origine: string; libelle: string }[]; ajustements: { total: number; nouveaux: number; proposes: number } }
const items = async (u: U, q = '', o = org.id): Promise<Item[]> => {
  en(u, o)
  const r = await liste(req('GET', undefined, `http://test.local/api/actions${q}`), ctx({}))
  expect(r.status).toBe(200)
  return (await r.json()).items
}
const ajout = (id: string, body: unknown, o = org.id) => ajuster(req('POST', body), ctx({ orgId: o, id }))
const reponse = (id: string, ajId: string, body: unknown, o = org.id) => repondre(req('PATCH', body), ctx({ orgId: o, id, ajId }))
const lireFiche = (id: string, o = org.id) => fiche(req('GET'), ctx({ orgId: o, id }))

beforeAll(async () => {
  org = await makeOrg('Plan unique'); autre = await makeOrg('Autre plan')
  const cfg = { registreRisquesActive: true, auditInterneActive: true, controlePermanentActive: true, incidentsActive: true }
  for (const o of [org, autre]) await prisma.organizationConfig.upsert({ where: { id: o.id }, create: { id: o.id, ...cfg }, update: cfg })
  const mk = async (role: string, nom: string, o = org.id): Promise<U> => {
    const u = await makeUser('ANALYSTE', [{ id: o, role: role as never }])
    const name = `${nom} ${u.id}`
    await prisma.user.update({ where: { id: u.id }, data: { name } })
    return { id: u.id, role: 'ANALYSTE', name }
  }
  rm = await mk('RISK_MANAGER', 'Rita'); porteur = await mk('METIER', 'Paul'); lecteur = await mk('LECTEUR', 'Lea'); auteur = await mk('ANALYSTE', 'Anne'); etranger = await mk('RISK_MANAGER', 'Eva', autre.id)
  mission = await prisma.auditMission.create({ data: { organizationId: org.id, intitule: 'Mission MFA' } })
  privee = await prisma.analyse.create({ data: { userId: auteur.id, nom: 'Fusion secrète', organizationId: org.id, statut: 'EN_COURS' } })
  mesure = await prisma.mesure.create({ data: { analyseId: privee.id, nom: 'Mesure secrète', statut: 'A_FAIRE' } })
})
beforeEach(async () => { await accord(false) })
afterAll(async () => { await prisma.$disconnect() })

describe('une action = une ligne', () => {
  it('trois origines : une ligne, trouvée par chacune ; le constat couvert disparaît', async () => {
    const r = await risque('Vol de comptes'), c = await constat('Constat MFA absent')
    expect((await items(rm)).find(i => i.sourceId === c.id)).toMatchObject({ source: 'AUDIT', planActionId: null, lienObjet: { type: 'AUDIT', targetId: c.id } })
    const p = await plan('Déployer le MFA', {}, [{ type: 'RISQUE', targetId: r.id }, { type: 'AUDIT', targetId: c.id }])
    const l = (await items(rm)).filter(i => i.planActionId === p.id || i.sourceId === c.id)
    expect(l).toHaveLength(1)
    expect(l[0].origines.map(o => o.origine).sort()).toEqual(['audit', 'risque'])
    for (const o of ['audit', 'risque']) expect((await items(rm, `?page=1&taille=100&origine=${o}`)).some(i => i.planActionId === p.id)).toBe(true)
  })
  it('avancement : comptée pour chacun des risques qu’elle traite', async () => {
    const [a, b] = [await risque('Avancement A'), await risque('Avancement B')]
    await plan('Commune', {}, [{ type: 'RISQUE', targetId: a.id }, { type: 'RISQUE', targetId: b.id }])
    const m = await riskActionsByRiskItem(prisma, org.id)
    expect([m.get(a.id)?.length, m.get(b.id)?.length]).toEqual([1, 1])
  })
  it('action supprimée d’un risque alors qu’elle en traite un autre : seulement détachée', async () => {
    const [a, b] = [await risque('A'), await risque('B')]
    const p = await plan('Partagée', {}, [{ type: 'RISQUE', targetId: a.id }, { type: 'RISQUE', targetId: b.id }])
    en(rm)
    expect(await (await supprimerAction(req('DELETE'), ctx({ id: a.id, actionId: p.id }))).json()).toEqual({ ok: true, effet: 'detachee' })
    expect(await prisma.planActionLien.findMany({ where: { planActionId: p.id }, select: { targetId: true } })).toEqual([{ targetId: b.id }])
    expect(await (await supprimerAction(req('DELETE'), ctx({ id: b.id, actionId: p.id }))).json()).toEqual({ ok: true, effet: 'supprimee' })
    expect(await prisma.planAction.count({ where: { id: p.id } })).toBe(0)
  })
})

describe('compléter', () => {
  it('ajout du lien et de l’ajustement, action terminée rouverte, journal écrit', async () => {
    const c = await constat('Constat comptes de service'), p = await plan('Comptes de service', { statut: 'FAIT' })
    en(rm)
    const r = await ajout(p.id, { intitule: 'Étendre aux comptes de service', motif: 'Audit', lien: { type: 'AUDIT', targetId: c.id } })
    expect(r.status).toBe(201)
    expect((await r.json()).ajustement).toMatchObject({ statut: 'RETENU', nouveau: true, lienLabel: 'Constat comptes de service' })
    expect((await prisma.planAction.findUniqueOrThrow({ where: { id: p.id } })).statut).toBe('EN_COURS')
    expect((await items(rm)).filter(i => i.sourceId === c.id && i.source === 'AUDIT' && !i.planActionId)).toHaveLength(0)
    expect(await prisma.auditLog.count({ where: { targetId: p.id, action: 'PLAN_ACTION_UPDATED' } })).toBe(1)
  })
  it('dix compléments simultanés : un seul lien, dix ajustements', async () => {
    const r = await risque('Concurrence'), p = await plan('Concurrence')
    en(rm)
    const rs = await Promise.all(Array.from({ length: 10 }, (_, i) => ajout(p.id, { intitule: `n${i}`, lien: { type: 'RISQUE', targetId: r.id } })))
    expect(rs.map(x => x.status)).toEqual(Array(10).fill(201))
    expect(await prisma.planActionLien.count({ where: { planActionId: p.id } })).toBe(1)
    expect(await prisma.planActionAjustement.count({ where: { planActionId: p.id } })).toBe(10)
  })
  it('depuis un risque du registre : `completer` ne crée pas d’action', async () => {
    const r = await risque('Hameçonnage'), p = await plan('Sensibiliser les équipes')
    en(rm)
    const avant = await prisma.planAction.count({ where: { organizationId: org.id } })
    const res = await actionRisque(req('POST', { intitule: 'Ajouter un exercice', completer: p.id }), ctx({ id: r.id }))
    expect(res.status).toBe(201)
    expect(await res.json()).toMatchObject({ id: p.id, ajustementStatut: 'RETENU' })
    expect(await prisma.planAction.count({ where: { organizationId: org.id } })).toBe(avant)
    expect(await prisma.planActionLien.count({ where: { planActionId: p.id, type: 'RISQUE', targetId: r.id } })).toBe(1)
  })
  it('depuis une proposition d’assistant : complète, puis 409 à la seconde décision', async () => {
    const r = await risque('Assistant'), p = await plan('Cible assistant')
    const prop = await prisma.mcpProposal.create({ data: { organizationId: org.id, type: 'plan_action', targetType: 'RISQUE', targetId: r.id, payload: { titre: 'Durcir', description: 'Pourquoi' } } })
    en(rm)
    const inconnu = await deciderMcp(req('PATCH', { action: 'accept', completer: 'inconnu' }), ctx({ id: prop.id }))
    expect(inconnu.status).toBe(404)
    const rs = await Promise.all([1, 2].map(() => deciderMcp(req('PATCH', { action: 'accept', completer: p.id }), ctx({ id: prop.id }))))
    expect(rs.map(x => x.status).sort()).toEqual([200, 409])
    expect(await prisma.planActionAjustement.count({ where: { planActionId: p.id } })).toBe(1)
  })
  it('objet rattaché inconnu ou d’une autre organisation : refusé, rien n’est écrit', async () => {
    const p = await plan('Lien étranger')
    const rAutre = await prisma.riskItem.create({ data: { organizationId: autre.id, intitule: 'Risque étranger' } })
    en(rm)
    for (const lien of [{ type: 'RISQUE', targetId: rAutre.id }, { type: 'AUDIT', targetId: 'x' }, { type: 'ANALYSE', targetId: privee.id, ref: mesure.id }]) {
      expect((await ajout(p.id, { intitule: 'x', lien })).status, lien.type).toBe(404)
    }
    expect(await prisma.planActionAjustement.count({ where: { planActionId: p.id } })).toBe(0)
  })
})

describe('accord du responsable', () => {
  it('option active : proposé, ne couvre pas le constat, n’est pas rouvert ; accepté par le seul responsable, une fois', async () => {
    await accord(true)
    const c = await constat('Constat accord'), p = await plan('Accord', { statut: 'FAIT' })
    en(rm)
    const a = (await (await ajout(p.id, { intitule: 'À accepter', lien: { type: 'AUDIT', targetId: c.id } })).json()).ajustement
    expect(a.statut).toBe('PROPOSE')
    expect((await prisma.planAction.findUniqueOrThrow({ where: { id: p.id } })).statut).toBe('FAIT')
    expect((await items(rm)).some(i => i.sourceId === c.id && i.source === 'AUDIT' && !i.planActionId)).toBe(true)
    en(rm)
    expect((await reponse(p.id, a.id, { statut: 'RETENU' })).status).toBe(403)
    en(porteur)
    const rs = await Promise.all([reponse(p.id, a.id, { statut: 'RETENU' }), reponse(p.id, a.id, { statut: 'REFUSE', motifRefus: 'non' })])
    expect(rs.map(x => x.status).sort()).toEqual([200, 409])
  })
  it('refus motivé : le lien apporté est retiré, le constat garde sa ligne', async () => {
    await accord(true)
    const c = await constat('Constat refusé'), p = await plan('Refus')
    en(rm)
    const a = (await (await ajout(p.id, { intitule: 'Refusable', lien: { type: 'AUDIT', targetId: c.id } })).json()).ajustement
    en(porteur)
    expect((await reponse(p.id, a.id, { statut: 'REFUSE' })).status).toBe(400)
    expect((await reponse(p.id, a.id, { statut: 'REFUSE', motifRefus: 'Hors budget' })).status).toBe(200)
    expect(await prisma.planActionLien.count({ where: { planActionId: p.id } })).toBe(0)
    expect((await items(rm)).some(i => i.sourceId === c.id && !i.planActionId)).toBe(true)
  })
  it('responsable introuvable dans l’organisation : la gouvernance peut répondre', async () => {
    await accord(true)
    const p = await plan('Équipe réseau', { porteur: 'Équipe réseau' })
    en(rm)
    const a = (await (await ajout(p.id, { intitule: 'x' })).json()).ajustement
    expect(a.statut).toBe('PROPOSE')
    expect((await reponse(p.id, a.id, { statut: 'RETENU' })).status).toBe(200)
  })
  it('« vu » : seul le responsable efface la nouveauté', async () => {
    const p = await plan('Vu')
    en(rm); await ajout(p.id, { intitule: 'x' })
    const nouveaux = async () => (await items(rm)).find(i => i.planActionId === p.id)!.ajustements.nouveaux
    en(rm); expect((await vu(req('POST'), ctx({ orgId: org.id, id: p.id }))).status).toBe(200)
    expect(await nouveaux()).toBe(1)
    en(porteur); await vu(req('POST'), ctx({ orgId: org.id, id: p.id }))
    expect(await nouveaux()).toBe(0)
  })
})

describe('droits', () => {
  it('autre organisation : 404 par son organisation, 403 par la nôtre ; jamais dans sa liste', async () => {
    const p = await plan('Déployer le chiffrement des postes')
    en(etranger, autre.id)
    expect((await lireFiche(p.id, autre.id)).status).toBe(404)
    expect((await lireFiche(p.id)).status).toBe(403)
    expect((await ajout(p.id, { intitule: 'x' }, autre.id)).status).toBe(404)
    expect((await modifier(req('PATCH', { titre: 'x' }), ctx({ orgId: autre.id, id: p.id }))).status).toBe(404)
    const j = await (await proches(req('GET', undefined, 'http://test.local/api?titre=Chiffrement%20des%20postes'), ctx({ orgId: autre.id }))).json()
    expect(j.actions).toEqual([])
    expect((await items(etranger, '', autre.id)).some(i => i.planActionId === p.id)).toBe(false)
  })
  it('lecture seule : lit la fiche, n’ajoute ni ne répond', async () => {
    const p = await plan('Lecture seule')
    en(rm); const a = (await (await ajout(p.id, { intitule: 'x' })).json()).ajustement
    en(lecteur)
    expect((await (await lireFiche(p.id)).json()).droits).toEqual({ modifier: false, repondre: false })
    expect((await ajout(p.id, { intitule: 'y' })).status).toBe(403)
    expect((await reponse(p.id, a.id, { statut: 'FAIT' })).status).toBe(403)
    expect((await modifier(req('PATCH', { titre: 'x' }), ctx({ orgId: org.id, id: p.id }))).status).toBe(403)
  })
  it('action d’une seule analyse privée : 404 et hors suggestions ; réduite pour son responsable', async () => {
    const p = await plan('Cloisonner la fusion secrète', { description: 'Détail secret' }, [{ type: 'ANALYSE', targetId: privee.id, ref: mesure.id }])
    en(rm)
    expect((await lireFiche(p.id)).status).toBe(404)
    expect((await ajout(p.id, { intitule: 'x' })).status).toBe(404)
    expect((await (await proches(req('GET', undefined, 'http://test.local/api?titre=Cloisonner%20la%20fusion%20secr%C3%A8te'), ctx({ orgId: org.id }))).json()).actions).toEqual([])
    en(porteur)
    const f = await (await lireFiche(p.id)).json()
    expect(f).toMatchObject({ plan: { description: null, liens: [], reduit: true }, droits: { modifier: false, repondre: true } })
    expect(JSON.stringify(f)).not.toMatch(/Mesure secrète|Détail secret/)
    // La mesure couverte n'a plus de ligne pour l'auteur de l'analyse.
    expect((await items(auteur)).filter(i => i.sourceId === mesure.id || i.planActionId === p.id)).toHaveLength(1)
  })
  it('origine privée d’une action partagée : non nommée dans la liste, la fiche, l’export', async () => {
    const r = await risque('Risque partagé')
    const p = await plan('Action partagée', {}, [{ type: 'RISQUE', targetId: r.id }, { type: 'ANALYSE', targetId: privee.id }])
    en(auteur)
    // Un analyste ne gère pas les plans : l'ajustement privé est posé directement en base.
    await prisma.planActionAjustement.create({ data: { planActionId: p.id, intitule: 'Ajustement', motif: 'Raison secrète', lienType: 'ANALYSE', lienTargetId: privee.id, lienLabel: 'Fusion secrète' } })
    const l = (await items(rm)).find(i => i.planActionId === p.id)!
    expect(l.origines).toHaveLength(1)
    const f = await (await lireFiche(p.id)).json()
    expect(f.plan.ajustements[0]).toMatchObject({ motif: null, lienLabel: null, origineMasquee: true })
    const x = await exporter(req('GET', undefined, 'http://test.local/api/actions/export?q=Action%20partag%C3%A9e'), ctx({}))
    expect(x.status).toBe(200)
    const wb = new ExcelJS.Workbook(); await wb.xlsx.load(await x.arrayBuffer())
    const texte: string[] = []
    wb.eachSheet(ws => ws.eachRow(row => texte.push(JSON.stringify(row.values))))
    expect(wb.worksheets.map(w => w.rowCount)).toEqual([2, 2])
    expect(texte.join() + JSON.stringify(f) + JSON.stringify(l)).not.toMatch(/secrète/)
  })
  it('mesures promotables : celles d’une analyse privée ne sont pas listées', async () => {
    const cles = async (u: U) => { en(u); return ((await (await promotable(req('GET'), ctx({ orgId: org.id }))).json()).actions as { key: string }[]).map(a => a.key) }
    expect(await cles(rm)).not.toContain(`MESURE:${mesure.id}`)
    expect(await cles(auteur)).toContain(`MESURE:${mesure.id}`)
  })
})

describe('références externes et suggestions', () => {
  it('PATCH : https seulement ; identifiants validés ; relus dans la fiche', async () => {
    const p = await plan('Références')
    en(rm)
    const patch = (b: unknown) => modifier(req('PATCH', b), ctx({ orgId: org.id, id: p.id }))
    for (const lienExterne of ['http://x.example', 'javascript:alert(1)', `https://x.example/${'a'.repeat(600)}`]) expect((await patch({ lienExterne })).status).toBe(400)
    expect((await patch({ lienExterne: 'https://projet.example/1', referenceInterne: 'PRJ', identifiantsExternes: [{ systeme: 'SAP', valeur: '1' }] })).status).toBe(200)
    expect((await (await lireFiche(p.id)).json()).plan).toMatchObject({ lienExterne: 'https://projet.example/1', referenceInterne: 'PRJ', identifiantsExternes: [{ systeme: 'SAP', valeur: '1' }] })
    expect((await patch({ lienExterne: '' })).status).toBe(200)
    expect((await prisma.planAction.findUniqueOrThrow({ where: { id: p.id } }))).toMatchObject({ lienExterne: null, referenceInterne: 'PRJ' })
  })
  it('actions proches : ouvertes seulement', async () => {
    await plan('Déployer la supervision réseau'); await plan('Déploiement de la supervision réseau', { statut: 'FAIT' })
    en(rm)
    const j = await (await proches(req('GET', undefined, 'http://test.local/api?titre=Deploiement%20supervision%20reseau'), ctx({ orgId: org.id }))).json()
    expect(j.actions.map((a: { titre: string }) => a.titre)).toEqual(['Déployer la supervision réseau'])
  })
})
