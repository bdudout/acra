/**
 * Titres d'actions et droits de lecture (docs/specs/plan-action-unique.md, R4 et R7), sur base réelle : relances, page
 * « À traiter », tableau de bord mensuel, actions déjà ouvertes, compte désigné par son adresse exacte. Se renommer comme
 * le responsable n'ouvre rien ; une action née dans une analyse privée revient à son propriétaire, sinon à l'administrateur.
 */
import { describe, it, expect, vi, beforeAll, beforeEach, afterAll } from 'vitest'
import { NextRequest } from 'next/server'
import { prisma } from '@/lib/prisma'
import { makeOrg, makeUser } from './helpers'

const mail = vi.hoisted(() => ({ send: vi.fn(async () => ({ ok: true })) }))
vi.mock('@/lib/email', () => ({ sendEmail: mail.send }))
const session = vi.hoisted(() => ({ user: null as null | { id: string; role: string }, activeOrg: undefined as string | undefined }))
vi.mock('next-auth', () => ({ getServerSession: vi.fn(async () => (session.user ? { user: session.user } : null)) }))
vi.mock('@/lib/auth', () => ({ authOptions: {} }))
vi.mock('next/headers', () => ({ cookies: async () => ({ get: () => (session.activeOrg ? { value: session.activeOrg } : undefined) }), headers: async () => new Headers() }))

import { elementsATraiter, executerRelances, invaliderATraiter } from '@/lib/relances.server'
import { envoyerTableauBordMensuel, TACHE_TABLEAU_BORD } from '@/lib/tableau-bord-mensuel.server'
import { champsPorteur } from '@/lib/plan-action-porteur.server'
import { gatherActionItems } from '@/lib/action-items.server'
import { POST as actionDuConstat } from '@/app/api/tests-resilience/[id]/actions/route'

type U = { id: string; email: string; name: string }
type Envoye = { to: string; text: string }
let org: { id: string }, admin: U, rm: U, rssi: U, porteur: U, usurpateur: U, auteur: U, parti: U
let privee: { id: string }, orpheline: { id: string }
const texte = (u: U) => (mail.send.mock.calls as unknown as [Envoye][]).map(c => c[0]).filter(m => m.to === u.email).map(m => m.text).join('\n')
const retard = new Date(Date.now() - 5 * 86_400_000)
const plan = (titre: string, o: Record<string, unknown> = {}, liens: { type: string; targetId: string; ref?: string }[] = []) =>
  prisma.planAction.create({ data: { organizationId: org.id, titre, echeance: retard, ...o, liens: { create: liens } } })
const mk = async (role: string, name: string, o = org.id): Promise<U> => {
  const u = await makeUser('ANALYSTE', [{ id: o, role: role as never }])
  await prisma.user.update({ where: { id: u.id }, data: { name } })
  return { id: u.id, email: u.email, name }
}
const relancer = async () => { mail.send.mockClear(); await executerRelances() }

beforeAll(async () => {
  org = await makeOrg('Destinataires')
  await prisma.organizationConfig.create({ data: { id: org.id, registreRisquesActive: true, reglementaireActive: true, mcpActive: true } })
  admin = await mk('ADMIN', 'Ada'); rm = await mk('RISK_MANAGER', 'Rita'); rssi = await mk('RSSI', 'Rose'); porteur = await mk('METIER', 'Paul Durand')
  usurpateur = await mk('LECTEUR', 'Paul Durand'); auteur = await mk('ANALYSTE', 'Anne'); parti = await mk('ANALYSTE', 'Parti')
  await prisma.user.update({ where: { id: parti.id }, data: { isActive: false } })
  privee = await prisma.analyse.create({ data: { userId: auteur.id, nom: 'Fusion secrète', organizationId: org.id, statut: 'EN_COURS' } })
  orpheline = await prisma.analyse.create({ data: { userId: parti.id, nom: 'Analyse sans propriétaire', organizationId: org.id, statut: 'EN_COURS' } })
})
beforeEach(async () => { mail.send.mockClear(); invaliderATraiter(); await prisma.planAction.deleteMany({ where: { organizationId: org.id } }) })
afterAll(async () => { await prisma.$disconnect() })

describe('relances et page « À traiter »', () => {
  it('compte désigné : lui seul, même si une autre personne porte le même nom', async () => {
    await plan('Cloisonner T1', { porteur: porteur.name, porteurId: porteur.id }, [{ type: 'ANALYSE', targetId: privee.id }])
    expect((await elementsATraiter(usurpateur.email)).map(i => i.intitule)).not.toContain('Cloisonner T1')
    expect((await elementsATraiter(porteur.email)).map(i => i.intitule)).toContain('Cloisonner T1')
    await relancer()
    expect(texte(porteur)).toContain('Cloisonner T1')
    for (const u of [usurpateur, rm, rssi, admin, auteur]) expect(texte(u)).not.toContain('Cloisonner T1')
  })
  it('responsable en texte seul : un nom ou une adresse ne compte que si la personne lit l’action ; sinon le propriétaire de l’analyse', async () => {
    await plan('Cloisonner T2', { porteur: usurpateur.name }, [{ type: 'ANALYSE', targetId: privee.id }])
    await plan('Cloisonner T3', { porteur: rm.email }, [{ type: 'ANALYSE', targetId: privee.id }])
    await plan('Action ouverte T4', { porteur: usurpateur.name })
    await relancer()
    for (const t of ['Cloisonner T2', 'Cloisonner T3']) {
      expect(texte(auteur)).toContain(t)
      for (const u of [usurpateur, porteur, rm, rssi, admin]) expect(texte(u)).not.toContain(t)
    }
    expect(texte(usurpateur)).toContain('Action ouverte T4')
  })
  it('propriétaire parti : l’administrateur seul ; compte désigné parti : même repli', async () => {
    await plan('Cloisonner T5', {}, [{ type: 'ANALYSE', targetId: orpheline.id }])
    await plan('Cloisonner T6', { porteur: 'Parti', porteurId: parti.id }, [{ type: 'ANALYSE', targetId: privee.id }])
    await plan('Action ouverte T7', { porteur: 'Prestataire' })
    await relancer()
    expect(texte(admin)).toContain('Cloisonner T5')
    for (const u of [rm, rssi, auteur]) expect(texte(u)).not.toContain('Cloisonner T5')
    expect(texte(auteur)).toContain('Cloisonner T6')
    expect(texte(rssi)).not.toContain('Cloisonner T6')
    for (const u of [admin, rm, rssi]) expect(texte(u)).toContain('Action ouverte T7')
  })
  it('responsable d’une préconisation ajoutée après coup à une action fermée : pas de titre', async () => {
    const pr = await prisma.preconisation.create({ data: { organizationId: org.id, intitule: 'Préco T8', responsableId: usurpateur.id } })
    const p = await plan('Cloisonner T8', {}, [{ type: 'ANALYSE', targetId: privee.id }])
    const le = new Date()
    await prisma.planActionLien.create({ data: { planActionId: p.id, type: 'PRECONISATION', targetId: pr.id, createdAt: le } })
    await prisma.planActionAjustement.create({ data: { planActionId: p.id, intitule: 'aj', lienType: 'PRECONISATION', lienTargetId: pr.id, statut: 'RETENU', createdAt: le } as never })
    await relancer()
    expect(texte(usurpateur)).not.toContain('Cloisonner T8')
    expect(texte(auteur)).toContain('Cloisonner T8')
  })
  it('filiale sans administrateur direct : celui du groupe est relancé ; personne d’autre au groupe', async () => {
    const groupe = await makeOrg('Groupe'), adminGroupe = await mk('ADMIN', 'Alix', groupe.id), rmGroupe = await mk('RISK_MANAGER', 'Remi', groupe.id)
    await prisma.orgMembership.updateMany({ where: { organizationId: groupe.id }, data: { scope: 'SUBTREE' } })
    const filiale = await makeOrg('Filiale')
    await prisma.organization.update({ where: { id: filiale.id }, data: { parentId: groupe.id, path: `/${groupe.id}/${filiale.id}/` } })
    await prisma.organizationConfig.create({ data: { id: filiale.id, registreRisquesActive: true, mcpActive: true } })
    const a = await prisma.analyse.create({ data: { userId: parti.id, nom: 'Privée filiale', organizationId: filiale.id, statut: 'EN_COURS' } })
    const pa = await prisma.planAction.create({ data: { organizationId: filiale.id, titre: 'Cloisonner T17', echeance: retard, liens: { create: [{ type: 'ANALYSE', targetId: a.id }] } } })
    const pm = await prisma.mcpProposal.create({ data: { organizationId: filiale.id, type: 'risk', targetType: 'ANALYSE', targetId: a.id, payload: { title: 'Rachat T18' }, createdAt: new Date(Date.now() - 10 * 86_400_000) } })
    await relancer()
    for (const t of ['Cloisonner T17', 'Rachat T18']) { expect(texte(adminGroupe)).toContain(t); expect(texte(rmGroupe)).not.toContain(t) }
    await prisma.mcpProposal.delete({ where: { id: pm.id } }); await prisma.planAction.delete({ where: { id: pa.id } })
  })
  it('proposition sans aucun destinataire : non marquée comme relancée', async () => {
    const seule = await makeOrg('Seule'); await prisma.organizationConfig.create({ data: { id: seule.id, mcpActive: true } })
    const a = await prisma.analyse.create({ data: { userId: parti.id, nom: 'Seule', organizationId: seule.id, statut: 'EN_COURS' } })
    const pm = await prisma.mcpProposal.create({ data: { organizationId: seule.id, type: 'risk', targetType: 'ANALYSE', targetId: a.id, payload: { title: 'T19' }, createdAt: new Date(Date.now() - 10 * 86_400_000) } })
    await relancer()
    expect((await prisma.mcpProposal.findUniqueOrThrow({ where: { id: pm.id } })).rappelLe).toBeNull()
    await prisma.mcpProposal.delete({ where: { id: pm.id } })
  })
  it('proposition d’un agent sur une analyse privée dont l’auteur est parti : administrateur seul', async () => {
    const pm = await prisma.mcpProposal.create({ data: { organizationId: org.id, type: 'risk', targetType: 'ANALYSE', targetId: orpheline.id, payload: { title: 'Rachat T9' }, createdAt: new Date(Date.now() - 10 * 86_400_000) } })
    await relancer()
    expect(texte(admin)).toContain('Rachat T9')
    for (const u of [rm, rssi]) expect(texte(u)).not.toContain('Rachat T9')
    await prisma.mcpProposal.delete({ where: { id: pm.id } })
  })
})

describe('tableau de bord mensuel', () => {
  it('seules les actions lisibles par ce destinataire sont nommées ; le nombre reste celui de l’organisation', async () => {
    await prisma.analyse.update({ where: { id: privee.id }, data: { accesUtilisateurs: { create: { userId: rm.id, permission: 'LECTURE' } } } as never })
    await plan('Cloisonner T10', { echeance: new Date('2025-01-10') }, [{ type: 'ANALYSE', targetId: privee.id }])
    await plan('Action ouverte T11', { echeance: new Date('2025-02-10') })
    await prisma.envoiPeriodique.deleteMany({ where: { tache: TACHE_TABLEAU_BORD, periode: '2025-03' } })
    await envoyerTableauBordMensuel(new Date('2025-04-01T08:00:00Z'))
    await prisma.analyseAcces.deleteMany({ where: { analyseId: privee.id } })
    for (const u of [rm, rssi]) { expect(texte(u)).toContain('Action ouverte T11'); expect(texte(u)).toMatch(/Plans d’action en retard : 2/) }
    expect(texte(rm)).toContain('Cloisonner T10')
    expect(texte(rssi)).not.toContain('Cloisonner T10')
  })
})

describe('compte désigné et actions existantes', () => {
  it('adresse : « _ » et « % » ne sont pas des jokers ; la casse est ignorée', async () => {
    const cle = Date.now().toString(36)
    const u = await prisma.user.create({ data: { email: `Jean-Dupont.${cle}@test.acra`, name: 'Jean', role: 'ANALYSTE', memberships: { create: { organizationId: org.id, role: 'METIER', scope: 'NODE' } } } })
    for (const e of [`jean_dupont.${cle}@test.acra`, `%.${cle}@test.acra`]) expect((await champsPorteur(org.id, e)).porteurId, e).toBeNull()
    expect((await champsPorteur(org.id, `Jean <jean-dupont.${cle}@TEST.acra>`)).porteurId).toBe(u.id)
  })
  it('constat de test déjà couvert par une action non lisible : ni titre ni identifiant, aucune action créée', async () => {
    const te = await prisma.testResilience.create({ data: { organizationId: org.id, annee: 2026, intitule: 'Bascule', type: 'SCENARIO', testeur: 'Interne', constats: [{ description: 'KO', severite: 3, corrige: false }] } as never })
    const p = await plan('Cloisonner T12', {}, [{ type: 'ANALYSE', targetId: privee.id }])
    const le = new Date(), lien = { targetId: te.id, ref: 'constat:0' }
    await prisma.planActionLien.create({ data: { planActionId: p.id, type: 'TEST_RESILIENCE', ...lien, createdAt: le } })
    await prisma.planActionAjustement.create({ data: { planActionId: p.id, intitule: 'aj', lienType: 'TEST_RESILIENCE', lienTargetId: te.id, lienRef: 'constat:0', statut: 'RETENU', createdAt: le } as never })
    const poster = async (u: U) => {
      session.user = { id: u.id, role: 'ANALYSTE' }; session.activeOrg = org.id
      const r = await actionDuConstat(new NextRequest('http://test.local/api', { method: 'POST', body: JSON.stringify({ constatIndex: 0 }) }), { params: Promise.resolve({ id: te.id }) })
      return { status: r.status, corps: await r.json() }
    }
    expect(await poster(rssi)).toEqual({ status: 200, corps: { existing: true } })
    expect(await poster(admin)).toMatchObject({ status: 200, corps: { existing: true, id: p.id, titre: 'Cloisonner T12' } })
    expect(await prisma.planAction.count({ where: { organizationId: org.id } })).toBe(1)
  })
  it('mesure d’une analyse non lisible : adresse exacte seulement, jamais le nom', async () => {
    const mk1 = (nom: string, responsable: string) => prisma.mesure.create({ data: { analyseId: privee.id, nom, responsable, statut: 'A_FAIRE' } })
    await mk1('Mesure T13', usurpateur.name); await mk1('Mesure T14', `DSI ; ${usurpateur.email.toUpperCase()}`)
    const lus = (await gatherActionItems(org.id, { incidentsActive: false, controlePermanentActive: false, auditInterneActive: false, registreRisquesActive: true, conformiteActive: false },
      { userId: usurpateur.id, role: 'LECTEUR', scope: { visibleOrgIds: [org.id], isSuperAdmin: false } })).map(i => i.titre)
    expect(lus).toContain('Mesure T14')
    expect(lus).not.toContain('Mesure T13')
  })
  it('traitement de conformité fermé au rôle : adresse exacte seulement, jamais le nom', async () => {
    const mk1 = (intitule: string, responsable: string) => prisma.conformiteTraitement.create({ data: { organizationId: org.id, type: 'PLAN_ACTION', referentiel: 'ISO27001', refs: ['A.5.1'], intitule, responsable } })
    await mk1('Traitement T15', usurpateur.name); await mk1('Traitement T16', `Équipe ; ${usurpateur.email.toUpperCase()}`)
    const lus = (await gatherActionItems(org.id, { incidentsActive: false, controlePermanentActive: false, auditInterneActive: false, registreRisquesActive: false, conformiteActive: true },
      { userId: usurpateur.id, role: 'LECTEUR', scope: { visibleOrgIds: [org.id], isSuperAdmin: false } })).map(i => i.titre)
    expect(lus).toContain('Traitement T16')
    expect(lus).not.toContain('Traitement T15')
  })
})
