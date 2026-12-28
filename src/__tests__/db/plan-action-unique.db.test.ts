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
import { GET as fiche, PATCH as modifier, DELETE as supprimerPlan } from '@/app/api/organizations/[orgId]/plans-actions/[id]/route'
import { POST as ajuster } from '@/app/api/organizations/[orgId]/plans-actions/[id]/ajustements/route'
import { PATCH as repondre } from '@/app/api/organizations/[orgId]/plans-actions/[id]/ajustements/[ajId]/route'
import { POST as vu } from '@/app/api/organizations/[orgId]/plans-actions/[id]/vu/route'
import { PATCH as avancer } from '@/app/api/organizations/[orgId]/plans-actions/[id]/avancement/route'
import { GET as actionsDuRisque, POST as actionRisque } from '@/app/api/risk-items/[id]/actions/route'
import { DELETE as supprimerAction, PATCH as modifierActionRisque } from '@/app/api/risk-items/[id]/actions/[actionId]/route'
import { PATCH as deciderMcp } from '@/app/api/mcp-proposals/[id]/route'
import { GET as brute, POST as creer } from '@/app/api/organizations/[orgId]/plans-actions/route'
import { GET as plansRisqueAnalyse, POST as planRisqueAnalyse } from '@/app/api/analyses/[id]/risques/[riskId]/plans/route'
import { PATCH as modifierPlanAnalyse, DELETE as supprimerPlanAnalyse } from '@/app/api/analyses/[id]/risques/[riskId]/plans/[planId]/route'
import { PATCH as profil } from '@/app/api/user/profile/route'
import { GET as promotable } from '@/app/api/organizations/[orgId]/action-items/promotable/route'
import { GET as risquesAnalyse } from '@/app/api/analyses/[id]/risques/route'
import { GET as plansProjet } from '@/app/api/analyses/[id]/plans-projet/route'
import { GET as preconisations } from '@/app/api/preconisations/route'
import { GET as testsResilience } from '@/app/api/tests-resilience/route'
import { riskActionsByRiskItem } from '@/lib/plan-action.server'
import { loadDirectReport } from '@/lib/rapport-methode-directe.server'
import { loadMaturityProfile } from '@/lib/maturity.server'
import { gatherActionItems } from '@/lib/action-items.server'

type U = { id: string; role: string; name: string }
let org: { id: string }, autre: { id: string }
let admin: U, rm: U, porteur: U, lecteur: U, auteur: U, etranger: U
let mission: { id: string }, privee: { id: string }, mesure: { id: string }
const en = (u: U, o = org.id) => { session.user = { id: u.id, role: u.role }; session.activeOrg = o }
const ctx = (params: Record<string, string>) => ({ params: Promise.resolve(params) }) as never
let n = 0
const req = (method: string, body?: unknown, url = 'http://test.local/api') => new NextRequest(url, {
  method, headers: { 'content-type': 'application/json', 'x-forwarded-for': `10.8.${++n % 250}.${(n * 7) % 250}` }, ...(body ? { body: JSON.stringify(body) } : {}),
}) as never
const accord = (actif: boolean) => prisma.organizationConfig.update({ where: { id: org.id }, data: { ajustementsAccordPorteurActive: actif } })
const plan = (titre: string, o: Record<string, unknown> = {}, liens: { type: string; targetId: string; ref?: string }[] = []) =>
  prisma.planAction.create({ data: { organizationId: org.id, titre, porteur: porteur.name, ...('porteur' in o ? {} : { porteurId: porteur.id }), statut: 'A_FAIRE', ...o, liens: { create: liens } } })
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
  admin = await mk('ADMIN', 'Ada'); rm = await mk('RISK_MANAGER', 'Rita'); porteur = await mk('METIER', 'Paul'); lecteur = await mk('LECTEUR', 'Lea'); auteur = await mk('ANALYSTE', 'Anne'); etranger = await mk('RISK_MANAGER', 'Eva', autre.id)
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
    expect((await r.json()).ajustement).toMatchObject({ statut: 'RETENU', nouveau: false, lienLabel: 'Constat comptes de service' })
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
    const nouveaux = async (u = porteur) => (await items(u)).find(i => i.planActionId === p.id)!.ajustements.nouveaux
    expect([await nouveaux(), await nouveaux(rm)]).toEqual([1, 0])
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
    expect((await (await lireFiche(p.id)).json()).droits).toEqual({ modifier: false, repondre: false, avancer: false })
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
    expect(f).toMatchObject({ plan: { description: null, liens: [], reduit: true }, droits: { modifier: false, repondre: true, avancer: true } })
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

describe('avancement indiqué par le responsable', () => {
  const avance = (id: string, body: unknown, o = org.id) => avancer(req('PATCH', body), ctx({ orgId: o, id }))
  const statut = async (id: string) => (await prisma.planAction.findUniqueOrThrow({ where: { id } })).statut

  it('le compte désigné change l’avancement, et rien d’autre ; journal écrit', async () => {
    const p = await plan('Action de l’analyste', { porteur: auteur.name, porteurId: auteur.id })
    en(auteur)
    expect((await (await lireFiche(p.id)).json()).droits).toEqual({ modifier: false, repondre: true, avancer: true })
    const r = await avance(p.id, { statut: 'EN_COURS', titre: 'Détourné', echeance: '2030-01-01', porteur: 'X', priorite: 'CRITIQUE' })
    expect(r.status).toBe(200)
    expect(await r.json()).toEqual({ statut: 'EN_COURS' })
    expect(await prisma.planAction.findUniqueOrThrow({ where: { id: p.id } })).toMatchObject({ statut: 'EN_COURS', titre: p.titre, echeance: null, porteur: auteur.name, porteurId: auteur.id, priorite: p.priorite })
    const j = await prisma.auditLog.findFirst({ where: { action: 'PLAN_ACTION_UPDATED', targetId: p.id }, orderBy: { createdAt: 'desc' } })
    expect(j).toMatchObject({ userId: auteur.id })
    expect(JSON.stringify(j!.details)).toContain('avancement')
    for (const s of ['FAIT', 'A_FAIRE']) { expect((await avance(p.id, { statut: s })).status).toBe(200); expect(await statut(p.id)).toBe(s) }
    // La modification complète et la suppression restent à la gouvernance.
    expect((await modifier(req('PATCH', { titre: 'Autre' }), ctx({ orgId: org.id, id: p.id }))).status).toBe(403)
    expect((await supprimerPlan(req('DELETE'), ctx({ orgId: org.id, id: p.id }))).status).toBe(403)
  })
  it('refusé sur l’action d’un autre, même en prenant son nom ; la gouvernance peut', async () => {
    const p = await plan('Action de Paul')
    await prisma.user.update({ where: { id: auteur.id }, data: { name: porteur.name } })
    try {
      for (const u of [auteur, lecteur]) {
        en(u)
        expect((await avance(p.id, { statut: 'FAIT' })).status).toBe(403)
        expect((await (await lireFiche(p.id)).json()).droits.avancer).toBe(false)
      }
    } finally { await prisma.user.update({ where: { id: auteur.id }, data: { name: auteur.name } }) }
    expect(await statut(p.id)).toBe('A_FAIRE')
    en(rm)
    expect((await avance(p.id, { statut: 'EN_COURS' })).status).toBe(200)
  })
  it('autre organisation, action fermée ou responsable retiré : refusé', async () => {
    const p = await plan('Action cloisonnée')
    en(etranger, autre.id)
    expect((await avance(p.id, { statut: 'FAIT' }, autre.id)).status).toBe(404)
    expect((await avance(p.id, { statut: 'FAIT' })).status).toBe(403)
    const secrete = await plan('Action secrète', {}, [{ type: 'RISQUE_ANALYSE', targetId: 'r', ref: privee.id }])
    en(lecteur)
    expect((await avance(secrete.id, { statut: 'FAIT' })).status).toBe(404)
    en(porteur) // responsable d'une action dont la source lui est fermée : il indique quand même son avancement
    expect((await avance(secrete.id, { statut: 'EN_COURS' })).status).toBe(200)
    await prisma.planAction.update({ where: { id: p.id }, data: { porteur: 'DSI', porteurId: null } })
    expect((await avance(p.id, { statut: 'FAIT' })).status).toBe(403)
    expect(await statut(p.id)).toBe('A_FAIRE')
  })
  it('statut inconnu ou absent : 400, rien n’est écrit', async () => {
    const p = await plan('Action valide'); en(porteur)
    for (const c of [{ statut: 'EN_RETARD' }, {}, { statut: ['FAIT'] }, null]) expect((await avance(p.id, c)).status).toBe(400)
    expect(await statut(p.id)).toBe('A_FAIRE')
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

// ─── Relecture adversariale du 2026-12-26 : un scénario par constat ───
describe('relecture adversariale', () => {
  const ctxPlan = (id: string) => ctx({ orgId: org.id, id })
  const patch = (id: string, b: unknown) => modifier(req('PATCH', b), ctxPlan(id))
  const listeBrute = async (u: U, q = '') => { en(u); return (await (await brute(req('GET', undefined, `http://test.local/api${q}`), ctx({ orgId: org.id }))).json()).plans as { id: string; titre: string; liens: { type: string; targetId: string; label: string | null; enAttente?: boolean }[] }[] }
  const analyseDirecte = async (nom: string, o: Record<string, unknown> = {}) => {
    const a = await prisma.analyse.create({ data: { userId: auteur.id, nom, organizationId: org.id, statut: 'EN_COURS', methode: 'ISO_27005', ...o } as never })
    const k = await prisma.risque.create({ data: { analyseId: a.id, nom: `Risque de ${nom}`, gravite: 3, vraisemblance: 3, niveauRisque: 9 } as never })
    return { a, k }
  }
  const relire = (id: string) => prisma.planAction.findUnique({ where: { id }, include: { liens: true, ajustements: true } })

  it('1. compléter depuis un risque du registre ne donne pas le droit de modifier l’action', async () => {
    const r1 = await risque('Élévation'), r2 = await risque('Origine')
    const p = await plan('Action d’autrui', { porteur: 'Direction' }, [{ type: 'RISQUE', targetId: r2.id }])
    const o = await plan('Née sans origine', { porteur: 'Direction' })
    for (const x of [p, o]) {
      en(porteur)
      expect((await actionRisque(req('POST', { intitule: 'y', completer: x.id }), ctx({ id: r1.id }))).status).toBe(201)
      const m = await modifierActionRisque(req('PATCH', { intitule: 'Détournée', responsable: porteur.name, statut: 'FAIT' }), ctx({ id: r1.id, actionId: x.id }))
      expect([m.status, (await m.json()).error]).toEqual([403, 'action_partagee'])
      // Même par le risque d'origine : l'action a désormais une autre origine.
      if (x === p) expect((await modifierActionRisque(req('PATCH', { intitule: 'Détournée' }), ctx({ id: r2.id, actionId: x.id }))).status).toBe(403)
      expect((await relire(x.id))!.titre).toBe(x.titre)
      en(rm)
      expect((await modifierActionRisque(req('PATCH', { intitule: x.titre, responsable: 'Direction' }), ctx({ id: r1.id, actionId: x.id }))).status).toBe(200)
    }
    const seule = await plan('Seule', {}, [{ type: 'RISQUE', targetId: r1.id }])
    en(porteur)
    expect((await modifierActionRisque(req('PATCH', { intitule: 'Renommée' }), ctx({ id: r1.id, actionId: seule.id }))).status).toBe(200)
  })

  it('1 et 2. depuis un risque d’analyse : complète, ne modifie pas, détache sans supprimer', async () => {
    const { a, k } = await analyseDirecte('Directe'), p = await plan('Cible analyse', { porteur: 'Direction' })
    en(auteur)
    const c = await planRisqueAnalyse(req('POST', { titre: 'Ajouter', description: 'Pourquoi', completer: p.id }), ctx({ id: a.id, riskId: k.id }))
    expect(c.status).toBe(201)
    expect(await c.json()).toMatchObject({ plan: { id: p.id, titre: 'Cible analyse' }, ajustementStatut: 'RETENU' })
    expect((await relire(p.id))!.liens).toMatchObject([{ type: 'RISQUE_ANALYSE', targetId: k.id, ref: a.id }])
    const cp = ctx({ id: a.id, riskId: k.id, planId: p.id })
    const m = await modifierPlanAnalyse(req('PATCH', { titre: 'Détournée' }), cp)
    expect([m.status, (await m.json()).error]).toEqual([403, 'action_partagee'])
    expect(await (await supprimerPlanAnalyse(req('DELETE'), cp)).json()).toEqual({ ok: true, effet: 'detachee' })
    expect(await relire(p.id)).toMatchObject({ titre: 'Cible analyse', liens: [] })
    expect((await planRisqueAnalyse(req('POST', { titre: 'x', completer: 'inconnu' }), ctx({ id: a.id, riskId: k.id }))).status).toBe(404)
  })

  it('2. une action née ailleurs, ou qui porte un autre ajustement, n’est jamais supprimée depuis un risque', async () => {
    const r = await risque('Suppression')
    const nee = await plan('Née sans origine 2')
    en(porteur); await actionRisque(req('POST', { intitule: 'y', completer: nee.id }), ctx({ id: r.id }))
    expect((await (await supprimerAction(req('DELETE'), ctx({ id: r.id, actionId: nee.id }))).json()).effet).toBe('detachee')
    const native = await plan('Native ajustée', {}, [{ type: 'RISQUE', targetId: r.id }])
    en(rm); await ajout(native.id, { intitule: 'Sans origine' })
    const d = await supprimerAction(req('DELETE'), ctx({ id: r.id, actionId: native.id }))
    expect([d.status, (await d.json()).error]).toEqual([409, 'action_partagee'])
    expect((await relire(native.id))!.liens).toHaveLength(1)
    expect(await prisma.planAction.count({ where: { id: { in: [nee.id, native.id] } } })).toBe(2)
  })

  it('2. retirer la dernière origine native, privée, n’ouvre pas l’action à toute l’organisation', async () => {
    const { a, k } = await analyseDirecte('Privée 2'), b = await analyseDirecte('Privée 2 bis')
    const p = await plan('Titre réservé 2', { porteur: 'Direction' }, [{ type: 'RISQUE_ANALYSE', targetId: k.id, ref: a.id }])
    en(auteur)
    expect((await planRisqueAnalyse(req('POST', { titre: 'x', completer: p.id }), ctx({ id: b.a.id, riskId: b.k.id }))).status).toBe(201)
    const d = await supprimerPlanAnalyse(req('DELETE'), ctx({ id: a.id, riskId: k.id, planId: p.id }))
    expect([d.status, (await d.json()).error]).toEqual([409, 'action_partagee'])
    expect((await relire(p.id))!.liens).toHaveLength(2)
    en(rm); expect((await lireFiche(p.id)).status).toBe(404)
    expect((await items(rm)).some(i => i.planActionId === p.id)).toBe(false)
    en(auteur); expect((await lireFiche(p.id)).status).toBe(200)
  })

  it('3. gouvernance sans accès à l’analyse : ni modifier, ni ouvrir par un lien, ni supprimer', async () => {
    const p = await plan('Privée', { description: 'Détail secret' }, [{ type: 'ANALYSE', targetId: privee.id }])
    en(rm)
    for (const b of [{ priorite: 'MODERE' }, { addLien: { type: 'RISQUE', targetId: (await risque('Ouvreur')).id } }]) expect((await patch(p.id, b)).status).toBe(404)
    expect((await supprimerPlan(req('DELETE'), ctxPlan(p.id))).status).toBe(404)
    expect((await relire(p.id))!.liens).toHaveLength(1)
  })
  it('3. action partagée : réponse sans l’origine privée, lien privé intouchable, suppression refusée', async () => {
    const p = await plan('Partagée 3', {}, [{ type: 'RISQUE', targetId: (await risque('Public 3')).id }])
    const prive = await prisma.planActionLien.create({ data: { planActionId: p.id, type: 'ANALYSE', targetId: privee.id, label: 'Fusion secrète' } })
    en(rm)
    const m = await patch(p.id, { priorite: 'MODERE' })
    expect(m.status).toBe(200)
    const corps = JSON.stringify(await m.json())
    expect(corps).toContain('Public 3')
    expect(corps).not.toMatch(/secrète/); expect(corps).not.toContain(privee.id)
    const rr = await patch(p.id, { removeLienId: prive.id })
    expect([rr.status, (await rr.json()).error]).toEqual([403, 'origine_non_lisible'])
    const d = await supprimerPlan(req('DELETE'), ctxPlan(p.id))
    expect([d.status, (await d.json()).error]).toEqual([409, 'origine_non_lisible'])
    expect((await relire(p.id))!.liens).toHaveLength(2)
    for (const addLien of [{ type: 'ANALYSE', targetId: privee.id, ref: mesure.id }, { type: 'AUDIT', targetId: 'x' }, { type: 'RISQUE', targetId: 'x' }]) expect((await patch(p.id, { addLien })).status).toBe(404)
    const libre = await plan('Libre 3')
    expect((await supprimerPlan(req('DELETE'), ctxPlan(libre.id))).status).toBe(200)
  })

  it('4. compléter depuis une analyse privée ne masque pas l’action aux autres, et ne montre pas l’origine', async () => {
    const { a, k } = await analyseDirecte('Privée 4')
    const o = await plan('Supervision des journaux applicatifs'), r = await plan('Registre 4', {}, [{ type: 'RISQUE', targetId: (await risque('R4')).id }])
    en(auteur)
    for (const x of [o, r]) expect((await planRisqueAnalyse(req('POST', { titre: 'Ajout discret', completer: x.id }), ctx({ id: a.id, riskId: k.id }))).status).toBe(201)
    const vus = (await items(rm)).filter(i => i.planActionId === o.id || i.planActionId === r.id)
    expect(vus.map(i => i.titre).sort()).toEqual(['Registre 4', 'Supervision des journaux applicatifs'])
    const b = (await listeBrute(rm)).filter(p => p.id === o.id || p.id === r.id)
    expect(b).toHaveLength(2)
    expect(JSON.stringify([vus, b])).not.toMatch(/Privée 4/); expect(JSON.stringify([vus, b])).not.toContain(k.id)
    expect((await lireFiche(o.id)).status).toBe(200)
    const pr = await (await proches(req('GET', undefined, 'http://test.local/api?titre=Supervision%20des%20journaux%20applicatifs'), ctx({ orgId: org.id }))).json()
    expect(pr.actions.map((x: { id: string }) => x.id)).toContain(o.id)
    // Le filtre de la liste brute ne sert pas à deviner une origine masquée.
    expect(await listeBrute(rm, `?type=RISQUE_ANALYSE&targetId=${k.id}`)).toEqual([])
  })
  it('4. une action née dans une analyse privée reste privée, même complétée depuis un risque public', async () => {
    const { a, k } = await analyseDirecte('Privée 4b'), pub = await risque('Public 4b')
    const p = await plan('Titre réservé 4b', { porteur: 'Direction' }, [{ type: 'RISQUE_ANALYSE', targetId: k.id, ref: a.id }])
    en(auteur)
    expect((await actionRisque(req('POST', { intitule: 'x', completer: p.id }), ctx({ id: pub.id }))).status).toBe(201)
    expect((await items(rm)).some(i => i.planActionId === p.id)).toBe(false)
    expect((await listeBrute(rm)).some(i => i.id === p.id)).toBe(false)
    expect((await lireFiche(p.id)).status).toBe(404)
    const vues = async (u: U) => { en(u); return JSON.stringify(await (await actionsDuRisque(req('GET'), ctx({ id: pub.id }))).json()) }
    expect(await vues(rm)).not.toContain('Titre réservé')
    expect(await vues(auteur)).toContain('Titre réservé')
    en(auteur)
    expect(JSON.stringify(await (await plansRisqueAnalyse(req('GET'), ctx({ id: a.id, riskId: k.id }))).json())).toContain('Titre réservé')
    en(rm)
    expect((await modifierActionRisque(req('PATCH', { intitule: 'x' }), ctx({ id: pub.id, actionId: p.id }))).status).toBe(404)
  })

  it('5. prendre le nom du responsable dans son profil ne permet ni de répondre, ni de marquer « vu »', async () => {
    await accord(true)
    const p = await plan('Usurpation')
    en(rm); const a = (await (await ajout(p.id, { intitule: 'aj' })).json()).ajustement
    en(lecteur)
    try {
      expect((await profil(req('PATCH', { name: porteur.name }), ctx({}))).status).toBe(200)
      expect((await reponse(p.id, a.id, { statut: 'RETENU' })).status).toBe(403)
      expect((await (await lireFiche(p.id)).json())).toMatchObject({ estResponsable: false, droits: { repondre: false } })
      await vu(req('POST'), ctxPlan(p.id))
      expect((await relire(p.id))!.ajustements[0].vuLe).toBeNull()
      // Une modification sans rapport ne réattribue pas l'action.
      en(rm); await patch(p.id, { porteur: porteur.name, priorite: 'CRITIQUE' })
      expect((await relire(p.id))!.porteurId).toBe(porteur.id)
    } finally { await prisma.user.update({ where: { id: lecteur.id }, data: { name: lecteur.name } }) }
  })
  it('5. responsable résolu à l’écriture : par e-mail exact d’un membre actif, jamais par le nom', async () => {
    en(rm)
    const cree = async (b: Record<string, unknown>) => (await (await creer(req('POST', { titre: 'Résolu', ...b }), ctx({ orgId: org.id }))).json()).plan as { id: string }
    const lu = async (x: { id: string }) => { const p = (await relire(x.id))!; return [p.porteur, p.porteurId] }
    const mail = async (u: U) => (await prisma.user.findUniqueOrThrow({ where: { id: u.id } })).email
    const [mP, mL, mE] = [await mail(porteur), await mail(lecteur), await mail(etranger)]
    const p = await cree({ porteur: porteur.name })
    expect(await lu(p)).toEqual([porteur.name, null])
    // N6 : même nom affiché, mais l'e-mail est donné : le compte est relié ; un nouvel enregistrement sans rapport le garde.
    await patch(p.id, { porteur: `${porteur.name} <${mP.toUpperCase()}>` }); expect(await lu(p)).toEqual([porteur.name, porteur.id])
    await patch(p.id, { porteur: porteur.name, priorite: 'CRITIQUE' }); expect(await lu(p)).toEqual([porteur.name, porteur.id])
    await patch(p.id, { porteur: mL }); expect(await lu(p)).toEqual([mL, lecteur.id])
    for (const inconnu of ['Équipe réseau', lecteur.name, `${porteur.name} <${mP}>; ${lecteur.name} <${mL}>`, etranger.name, mE, `Eva <${mE}>`]) { await patch(p.id, { porteur: mL }); await patch(p.id, { porteur: inconnu }); expect(await lu(p), inconnu).toEqual([inconnu, null]) }
    await patch(p.id, { porteur: '' }); expect(await lu(p)).toEqual([null, null])
    const long = 'N'.repeat(110); await patch(p.id, { porteur: `${long} <${mL}>` }); expect(await lu(p)).toEqual([long, lecteur.id])
    const r = await risque('Résolu')
    const j = await (await actionRisque(req('POST', { intitule: 'x', responsable: `${porteur.name} <${mP}>` }), ctx({ id: r.id }))).json()
    expect(await lu(j)).toEqual([porteur.name, porteur.id])
    await modifierActionRisque(req('PATCH', { intitule: 'x', responsable: 'Personne' }), ctx({ id: r.id, actionId: j.id }))
    expect(await lu(j)).toEqual(['Personne', null])
    // Un compte nommé comme l'e-mail d'un autre ne le remplace pas.
    await prisma.user.update({ where: { id: porteur.id }, data: { name: mL } })
    try { expect((await lu(await cree({ porteur: mL })))[1]).toBe(lecteur.id) } finally { await prisma.user.update({ where: { id: porteur.id }, data: { name: porteur.name } }) }
  })
  it('5. action antérieure sans identifiant de responsable : la gouvernance répond, pas l’homonyme', async () => {
    await accord(true)
    const p = await plan('Ancienne', { porteur: porteur.name })
    en(rm); const a = (await (await ajout(p.id, { intitule: 'x' })).json()).ajustement
    en(porteur); expect((await reponse(p.id, a.id, { statut: 'RETENU' })).status).toBe(403)
    expect((await items(porteur, '?mine=1')).some(i => i.planActionId === p.id)).toBe(true)
    en(rm); expect((await reponse(p.id, a.id, { statut: 'RETENU' })).status).toBe(200)
  })

  it('6. liste brute : le libellé d’un constat non lisible n’est pas livré', async () => {
    const c = await constat('Constat réservé 6')
    const p = await plan('Sans origine 6')
    en(rm); expect((await ajout(p.id, { intitule: 'x', lien: { type: 'AUDIT', targetId: c.id } })).status).toBe(201)
    expect((await listeBrute(porteur)).find(x => x.id === p.id)?.liens).toEqual([])
    expect((await listeBrute(rm)).find(x => x.id === p.id)?.liens).toMatchObject([{ type: 'AUDIT', targetId: c.id, label: 'Constat réservé 6' }])
  })
  it('7. origine illisible : motif et motif de refus masqués, intitulé visible', async () => {
    const p = await plan('Action 7', {}, [{ type: 'RISQUE', targetId: (await risque('R7')).id }])
    await prisma.planActionAjustement.create({ data: { planActionId: p.id, intitule: 'Demande', motif: 'M privé', motifRefus: 'Refus privé', statut: 'REFUSE', lienType: 'ANALYSE', lienTargetId: privee.id } })
    en(rm)
    expect((await (await lireFiche(p.id)).json()).plan.ajustements[0]).toMatchObject({ intitule: 'Demande', motif: null, motifRefus: null, origineMasquee: true })
    const x = await exporter(req('GET', undefined, 'http://test.local/api/actions/export?q=Action%207'), ctx({}))
    const wb = new ExcelJS.Workbook(); await wb.xlsx.load(await x.arrayBuffer())
    const ligne = JSON.stringify(wb.worksheets[1].getRow(2).values)
    expect(ligne).toMatch(/Demande/); expect(ligne).not.toMatch(/privé/)
  })
  it('8. la ligne reprend les champs de l’action, quelle que soit l’origine qui l’affiche', async () => {
    await prisma.organizationConfig.update({ where: { id: org.id }, data: { conformiteActive: true } })
    const p = await plan('Titre 8', { priorite: 'CRITIQUE', entite: 'DSI', statut: 'EN_COURS' }, [{ type: 'CONFORMITE', targetId: 'ISO27001', ref: 'A.5.1' }])
    expect((await items(rm)).find(i => i.planActionId === p.id)).toMatchObject({ titre: 'Titre 8', priorite: 'CRITIQUE', entite: 'DSI', porteur: porteur.name, statut: 'EN_COURS' })
  })
  it('9. le responsable d’un constat garde sa ligne dans « Mes actions », avec un renvoi vers l’action', async () => {
    const c = await prisma.auditConstat.create({ data: { organizationId: org.id, missionId: mission.id, intitule: 'Constat 9', recommandation: 'Constat 9', responsableAction: lecteur.name } })
    const p = await plan('Action 9', {}, [{ type: 'AUDIT', targetId: c.id }])
    expect((await items(lecteur, '?mine=1')).filter(i => i.sourceId === c.id)).toMatchObject([{ titre: 'Constat 9', couvertePar: { planActionId: p.id, titre: 'Action 9' } }])
    expect((await items(lecteur)).filter(i => i.sourceId === c.id)).toEqual([])
    expect((await items(porteur, '?mine=1')).filter(i => i.sourceId === c.id || i.planActionId === p.id)).toHaveLength(1)
  })
  it('10. analyse gelée : aucun nouveau lien vers elle', async () => {
    await prisma.organizationConfig.update({ where: { id: org.id }, data: { gelApresAcceptationActive: true } })
    const { a, k } = await analyseDirecte('Gelée', { risquesResiduelsStatut: 'ACCEPTES', userId: rm.id })
    const p = await plan('Action 10'); en(rm)
    for (const lien of [{ type: 'ANALYSE', targetId: a.id }, { type: 'RISQUE_ANALYSE', targetId: k.id, ref: a.id }]) {
      for (const r of [await ajout(p.id, { intitule: 'x', lien }), await patch(p.id, { addLien: lien }), await creer(req('POST', { titre: 'x', liens: [lien] }), ctx({ orgId: org.id }))]) expect([r.status, (await r.json()).error]).toEqual([403, 'ANALYSE_GELEE'])
    }
    expect((await relire(p.id))!.liens).toEqual([])
  })
  it('11. accord exigé : un rattachement direct attend aussi la réponse, et ne couvre rien d’ici là', async () => {
    await accord(true)
    const c = await constat('Constat 11'), p = await plan('Action 11'), k = await risque('Risque 11'); en(rm)
    const r = await patch(p.id, { addLien: { type: 'AUDIT', targetId: c.id } })
    expect((await r.json()).ajustement).toMatchObject({ statut: 'PROPOSE' })
    await patch(p.id, { addLien: { type: 'RISQUE', targetId: k.id } })
    expect((await items(rm)).some(i => i.sourceId === c.id && !i.planActionId)).toBe(true)
    expect((await riskActionsByRiskItem(prisma, org.id)).get(k.id)).toBeUndefined()
    expect((await listeBrute(rm)).find(x => x.id === p.id)!.liens.map(l => l.enAttente)).toEqual([true, true])
    en(porteur)
    for (const a of (await relire(p.id))!.ajustements) expect((await reponse(p.id, a.id, { statut: 'RETENU' })).status).toBe(200)
    expect((await items(rm)).some(i => i.sourceId === c.id && !i.planActionId)).toBe(false)
    expect((await riskActionsByRiskItem(prisma, org.id)).get(k.id)).toHaveLength(1)
  })
  it('11. sans accord : rattachement immédiat, tracé, sans rouvrir une action terminée ; rejouer n’ajoute rien', async () => {
    const c = await constat('Constat 11b'), p = await plan('Action 11b', { statut: 'FAIT' }); en(rm)
    for (let i = 0; i < 2; i++) expect((await patch(p.id, { addLien: { type: 'AUDIT', targetId: c.id } })).status).toBe(200)
    expect(await relire(p.id)).toMatchObject({ statut: 'FAIT', liens: [{ targetId: c.id }], ajustements: [{ statut: 'FAIT', intitule: 'Constat 11b' }] })
  })
  it('13. actions proches : équivalence trouvée même derrière plus de 5000 actions plus récentes', async () => {
    const p = await plan('Authentification multifacteur des prestataires', { updatedAt: new Date('2020-01-01') })
    const lot = await prisma.planAction.createManyAndReturn({ data: Array.from({ length: 5100 }, (_, i) => ({ organizationId: org.id, titre: `Sujet sans rapport ${i}` })), select: { id: true } })
    en(rm)
    const j = await (await proches(req('GET', undefined, 'http://test.local/api?titre=MFA%20des%20prestataires'), ctx({ orgId: org.id }))).json()
    expect(j.actions.map((a: { id: string }) => a.id)).toContain(p.id)
    await prisma.planAction.deleteMany({ where: { id: { in: lot.map(x => x.id) } } })
  })

  // ─── Contre-vérification du commit af50010c ───
  describe.each(['depuis le risque', 'par removeLienId'])('N1, N2. dernière origine native, %s', voie => {
    const retirer = async (planId: string, a: { id: string }, k: { id: string }) => {
      const l = (await relire(planId))!.liens.find(x => x.targetId === k.id)!
      en(admin)
      return voie === 'par removeLienId' ? patch(planId, { removeLienId: l.id }) : supprimerPlanAnalyse(req('DELETE'), ctx({ id: a.id, riskId: k.id, planId }))
    }
    it.each(['un ajustement sans objet', 'un lien en attente', 'un lien actif'])('reste %s : 409, l’action privée reste privée', async cas => {
      await accord(cas === 'un lien en attente')
      const { a, k } = await analyseDirecte(`N1 ${voie} ${cas}`)
      const p = await plan(`Réservé N1 ${voie} ${cas}`, { porteur: 'Direction' }, [{ type: 'RISQUE_ANALYSE', targetId: k.id, ref: a.id }])
      en(admin)
      const lien = cas === 'un ajustement sans objet' ? {} : { lien: { type: 'RISQUE', targetId: (await risque(`Public ${cas}`)).id } }
      expect((await ajout(p.id, { intitule: 'aj', ...lien })).status).toBe(201)
      const avant = await relire(p.id)
      const d = await retirer(p.id, a, k)
      expect([d.status, (await d.json()).error]).toEqual([409, 'action_partagee'])
      expect(await relire(p.id)).toEqual(avant)
      en(rm); expect((await lireFiche(p.id)).status).toBe(404)
      expect((await items(rm)).some(i => i.planActionId === p.id)).toBe(false)
      expect((await listeBrute(rm)).some(i => i.id === p.id)).toBe(false)
    })
  })
  it('N1. retirer la seule origine d’une action sans autre demande : refusé, elle s’ouvrirait à toute l’organisation', async () => {
    const { a, k } = await analyseDirecte('N1 seule'), p = await plan('Réservé seule', {}, [{ type: 'RISQUE_ANALYSE', targetId: k.id, ref: a.id }])
    en(admin)
    const d = await patch(p.id, { titre: 'Ouvert', removeLienId: (await relire(p.id))!.liens[0].id })
    expect(d.status).toBe(409)
    expect(await relire(p.id)).toMatchObject({ titre: p.titre, liens: [{ targetId: k.id }] })
  })
  it('N1. échanger la dernière origine native en une seule requête : refusé, rien n’est écrit', async () => {
    const { a, k } = await analyseDirecte('N1 échange'), p = await plan('Réservé échange', {}, [{ type: 'RISQUE_ANALYSE', targetId: k.id, ref: a.id }])
    en(admin)
    const d = await patch(p.id, { titre: 'Ouvert', removeLienId: (await relire(p.id))!.liens[0].id, addLien: { type: 'RISQUE', targetId: (await risque('Échange')).id } })
    expect(d.status).toBe(409)
    expect(await relire(p.id)).toMatchObject({ titre: 'Réservé échange', liens: [{ targetId: k.id }], ajustements: [] })
  })

  it('N3. action privée : prendre le nom du responsable n’ouvre ni la fiche, ni la ligne', async () => {
    const { a, k } = await analyseDirecte('N3')
    const liens = [[{ type: 'RISQUE_ANALYSE', targetId: k.id, ref: a.id }], [{ type: 'ANALYSE', targetId: privee.id }]]
    for (const [i, l] of liens.entries()) {
      const nom = await plan(`Réservé N3 nom ${i}`, { porteur: porteur.name }, l), id = await plan(`Réservé N3 id ${i}`, { porteur: 'Autre libellé', porteurId: porteur.id }, l)
      en(porteur)
      expect([(await lireFiche(nom.id)).status, (await lireFiche(id.id)).status]).toEqual([404, 200])
      for (const q of ['', '?mine=1']) {
        const vus = (await items(porteur, q)).map(x => x.planActionId)
        expect([vus.includes(nom.id), vus.includes(id.id)], `${i} ${q}`).toEqual([false, true])
      }
      expect(JSON.stringify(await items(porteur, '?mine=1'))).not.toContain('porteurId')
    }
  })

  it('N5. origine disparue ou en corbeille : l’administrateur garde l’accès complet, personne d’autre', async () => {
    const { a, k } = await analyseDirecte('N5 corbeille')
    const inc = await prisma.incident.create({ data: { organizationId: org.id, intitule: 'Incident N5', declarantId: rm.id } })
    const corbeille = await plan('Perdue corbeille', { porteur: 'Direction' }, [{ type: 'RISQUE_ANALYSE', targetId: k.id, ref: a.id }])
    const disparu = await plan('Perdue incident', { porteur: 'Direction' }, [{ type: 'INCIDENT', targetId: inc.id }])
    const vivante = await plan('Encore privée', { porteur: 'Direction' }, [{ type: 'ANALYSE', targetId: privee.id }])
    await prisma.analyse.update({ where: { id: a.id }, data: { deletedAt: new Date() } }); await prisma.incident.delete({ where: { id: inc.id } })
    for (const p of [corbeille, disparu]) {
      for (const [u, attendu] of [[admin, 200], [rm, 404], [auteur, 404]] as const) {
        en(u); expect((await lireFiche(p.id)).status, u.name).toBe(attendu)
        expect((await items(u)).some(i => i.planActionId === p.id), u.name).toBe(attendu === 200)
        expect((await listeBrute(u)).some(i => i.id === p.id), u.name).toBe(attendu === 200)
      }
      en(rm); expect((await patch(p.id, { titre: 'x' })).status).toBe(404); expect((await supprimerPlan(req('DELETE'), ctxPlan(p.id))).status).toBe(404)
      en(admin)
      expect((await (await lireFiche(p.id)).json())).toMatchObject({ plan: { reduit: false }, droits: { modifier: true } })
      expect((await patch(p.id, { titre: `${p.titre} bis` })).status).toBe(200)
      expect((await supprimerPlan(req('DELETE'), ctxPlan(p.id))).status).toBe(200)
    }
    en(rm); expect((await lireFiche(vivante.id)).status).toBe(404)
  })

  it('N6. « nouveau » : seulement pour le compte désigné, liste, fiche et récapitulatif', async () => {
    const nomSeul = await plan('N6 nom', { porteur: porteur.name }), relie = await plan('N6 relié', { porteur: 'Libellé', porteurId: porteur.id })
    en(rm); for (const p of [nomSeul, relie]) await ajout(p.id, { intitule: 'aj' })
    const mod = { incidentsActive: false, controlePermanentActive: false, auditInterneActive: false, registreRisquesActive: true, conformiteActive: false }
    const { email } = await prisma.user.findUniqueOrThrow({ where: { id: porteur.id } })
    const recap = await gatherActionItems(org.id, mod, { userId: porteur.id, role: 'METIER', scope: { visibleOrgIds: [org.id], isSuperAdmin: false }, mien: { name: porteur.name, email } })
    for (const [p, n] of [[nomSeul, 0], [relie, 1]] as const) {
      expect((await items(porteur, '?mine=1')).find(i => i.planActionId === p.id)!.ajustements).toMatchObject({ total: 1, nouveaux: n })
      expect(recap.find(i => i.planActionId === p.id)?.ajustements?.nouveaux).toBe(n)
      en(porteur); expect((await (await lireFiche(p.id)).json()).plan.ajustements[0].nouveau).toBe(n === 1)
      en(rm); expect((await (await lireFiche(p.id)).json()).plan.ajustements[0].nouveau).toBe(false)
    }
  })

  it('10. proposition d’assistant : analyse gelée ou origine fermée, ni création ni complément', async () => {
    await prisma.organizationConfig.update({ where: { id: org.id }, data: { gelApresAcceptationActive: true } })
    const { a } = await analyseDirecte('Gelée MCP', { risquesResiduelsStatut: 'ACCEPTES', userId: rm.id }), p = await plan('Cible MCP 10')
    for (const [targetId, attendu] of [[a.id, [403, 'ANALYSE_GELEE']], [privee.id, [404, 'origine_introuvable']]] as const) {
      const prop = await prisma.mcpProposal.create({ data: { organizationId: org.id, type: 'plan_action', targetType: 'ANALYSE', targetId, payload: { titre: `MCP ${targetId}` } } })
      en(rm)
      for (const b of [{ action: 'accept' }, { action: 'accept', completer: p.id }]) { const r = await deciderMcp(req('PATCH', b), ctx({ id: prop.id })); expect([r.status, (await r.json()).error]).toEqual(attendu) }
      expect((await prisma.mcpProposal.findUniqueOrThrow({ where: { id: prop.id } })).statut).toBe('EN_ATTENTE')
      expect(await prisma.planAction.count({ where: { titre: `MCP ${targetId}` } })).toBe(0)
    }
    expect((await relire(p.id))!.ajustements).toEqual([])
  })

  it('11. un lien en attente d’accord ne compte ni ne s’affiche nulle part ; il compte une fois accepté', async () => {
    await prisma.organizationConfig.update({ where: { id: org.id }, data: { reglementaireActive: true, conformiteActive: true } })
    await accord(true)
    const { a, k } = await analyseDirecte('Projet 11', { methode: 'PROJET_360', userId: admin.id })
    await prisma.organizationConfig.update({ where: { id: org.id }, data: { projets360Active: true } })
    const pr = await prisma.preconisation.create({ data: { organizationId: org.id, intitule: 'Préco 11' } })
    const te = await prisma.testResilience.create({ data: { organizationId: org.id, annee: new Date().getUTCFullYear(), intitule: 'Test 11', type: 'TLPT', constats: [{ description: 'c', severite: 2, corrige: false }] } })
    const p = await plan('Cible 11 lecteurs')
    en(admin)
    for (const lien of [{ type: 'RISQUE_ANALYSE', targetId: k.id, ref: a.id }, { type: 'PRECONISATION', targetId: pr.id }, { type: 'TEST_RESILIENCE', targetId: te.id, ref: 'constat:0' }, { type: 'CONFORMITE', targetId: 'ISO27001', ref: 'A.5.1' }]) expect((await ajout(p.id, { intitule: 'aj', lien })).status, lien.type).toBe(201)
    const compte = async () => {
      en(admin)
      const json = async (x: Promise<Response>) => { const r = await x; expect(r.status).toBe(200); return r.json() }
      return {
        risques: (await json(risquesAnalyse(req('GET'), ctx({ id: a.id })) as Promise<Response>)).risques[0].plansCount,
        projet: (await json(plansProjet(req('GET'), ctx({ id: a.id })) as Promise<Response>)).plans.length,
        precos: (await json(preconisations(req('GET')))).preconisations.find((x: { id: string }) => x.id === pr.id).plansAction.length,
        tests: Object.keys((await json(testsResilience(req('GET')))).actionsParConstat).filter(x => x === te.id).length,
        rapport: JSON.stringify(await loadDirectReport({ id: a.id, nom: a.nom, methode: 'ISO_27005', organizationId: org.id, cadrage: null, risques: [], mesures: [] } as never, { id: admin.id, role: 'ADMIN' })).split('Cible 11 lecteurs').length - 1,
        maturite: (await loadMaturityProfile(org.id, 'ISO27001', 'fr')).actions['A.5.1']?.total ?? 0,
      }
    }
    const { risques, projet, precos, tests, rapport } = await compte()
    expect({ risques, projet, precos, tests, rapport }).toEqual({ risques: 0, projet: 0, precos: 0, tests: 0, rapport: 0 })
    const matAvant = (await compte()).maturite
    en(porteur); for (const x of (await relire(p.id))!.ajustements) expect((await reponse(p.id, x.id, { statut: 'RETENU' })).status).toBe(200)
    expect(await compte()).toEqual({ risques: 1, projet: 1, precos: 1, tests: 1, rapport: 1, maturite: matAvant + 1 })
  })
})
