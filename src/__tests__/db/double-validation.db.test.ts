/**
 * Double validation (quatre yeux) activable par organisation, sur base réelle :
 *  - acceptation des risques résiduels d'une analyse HORS APPÉTIT → demande ; le demandeur ne peut pas l'approuver ;
 *    une seconde Direction métier approuve → acceptation enregistrée ;
 *  - registre : statut ACCEPTE d'un risque hors appétit → demande (statut inchangé) ; approuvé par un RISK_MANAGER ;
 *  - suppression d'un contrat TIC CRITIQUE → demande ; rejet sans motif refusé ; approbation → supprimé ;
 *  - hors périmètre (contrat non critique, option désactivée) : action directe.
 */
import { describe, it, expect, vi, beforeAll, afterAll } from 'vitest'
import { NextRequest } from 'next/server'
import { prisma } from '@/lib/prisma'
import { makeOrg, makeUser, jsonRequest } from './helpers'

const session = vi.hoisted(() => ({ user: null as null | { id: string; role: string }, activeOrg: undefined as string | undefined }))
vi.mock('next-auth', () => ({ getServerSession: vi.fn(async () => (session.user ? { user: session.user } : null)) }))
vi.mock('@/lib/auth', () => ({ authOptions: {} }))
vi.mock('next/headers', () => ({ cookies: async () => ({ get: () => (session.activeOrg ? { value: session.activeOrg } : undefined) }), headers: async () => new Headers() }))

import { POST as accepter } from '@/app/api/analyses/[id]/accept-residual-risks/route'
import { PATCH as patchRisque } from '@/app/api/risk-items/[id]/route'
import { POST as creerRisque } from '@/app/api/risk-items/route'
import { DELETE as supprimerContrat } from '@/app/api/reglementaire/registre-tic/[id]/route'
import { POST as trancher } from '@/app/api/validations/[id]/route'
import { GET as lister } from '@/app/api/validations/route'
import { PATCH as patchContrat } from '@/app/api/reglementaire/registre-tic/[id]/route'
import { creerDemande } from '@/lib/double-validation.server'

afterAll(async () => { await prisma.$disconnect() })

type U = { id: string; role: string }
let org: { id: string }, auteur: U, dirA: U, dirB: U, rssi: U, rm: U, analyseId: string, risqueId: string
const en = (u: U) => { session.user = { id: u.id, role: u.role }; session.activeOrg = org.id }
const ctx = (params: Record<string, string>) => ({ params: Promise.resolve(params) }) as never
const req = (method: string, body?: unknown) => new Request('http://test.local/api', { method, headers: { 'content-type': 'application/json', 'x-forwarded-for': `10.8.${Math.floor(Math.random() * 250)}.${Math.floor(Math.random() * 250)}` }, ...(body ? { body: JSON.stringify(body) } : {}) }) as never
const decider = (id: string, decision: string, motif?: string) => trancher(jsonRequest({ decision, ...(motif ? { motif } : {}) }), ctx({ id }))

beforeAll(async () => {
  org = await makeOrg('Banque 4 yeux')
  await prisma.organizationConfig.upsert({
    where: { id: org.id },
    create: { id: org.id, doubleValidationActive: true, acceptationRisquesActive: true, reglementaireActive: true, registreRisquesActive: true, appetitRisque: { seuilGlobal: 6, parCategorie: {} } },
    update: { doubleValidationActive: true, acceptationRisquesActive: true, reglementaireActive: true, registreRisquesActive: true, appetitRisque: { seuilGlobal: 6, parCategorie: {} } },
  })
  const mk = async (r: string) => { const u = await makeUser('ANALYSTE', [{ id: org.id, role: r as never }]); return { id: u.id, role: 'ANALYSTE' } }
  auteur = await mk('ANALYSTE'); dirA = await mk('DIRECTION_METIER'); dirB = await mk('DIRECTION_METIER'); rssi = await mk('RSSI'); rm = await mk('RISK_MANAGER')
  analyseId = (await prisma.analyse.create({ data: { userId: auteur.id, nom: 'Paiements instantanés', organizationId: org.id, statut: 'SOUMIS' } })).id
  await prisma.risque.createMany({ data: [
    { analyseId, nom: 'Fraude', gravite: 3, vraisemblance: 3, niveauRisque: 9, graviteResiduelle: 3, vraisemblanceResiduelle: 3, niveauResiduel: 9 },
    { analyseId, nom: 'Indisponibilité', gravite: 2, vraisemblance: 2, niveauRisque: 4, graviteResiduelle: 2, vraisemblanceResiduelle: 1, niveauResiduel: 2 },
  ] })
  risqueId = (await prisma.riskItem.create({ data: { organizationId: org.id, intitule: 'Fraude au virement', graviteResiduelle: 3, vraisemblanceResiduelle: 3, statut: 'TRAITE' } })).id
})

describe('double validation (base réelle)', () => {
  it('analyse : acceptation hors appétit → demande ; auto-validation refusée ; approuvée par une 2ᵉ Direction métier', async () => {
    en(dirA)
    const r = await accepter(req('POST', { action: 'ACCEPTER', commentaire: 'Risque assumé jusqu’au T2' }), ctx({ id: analyseId }))
    const j = await r.json()
    expect(r.status, JSON.stringify(j)).toBe(202)
    expect(j).toMatchObject({ doubleValidation: true, horsAppetit: 1, existante: false })
    expect((await prisma.analyse.findUnique({ where: { id: analyseId } }))!.risquesResiduelsStatut).not.toBe('ACCEPTES')
    // Une seconde demande identique ne crée pas de doublon.
    expect((await (await accepter(req('POST', { action: 'ACCEPTER' }), ctx({ id: analyseId }))).json()).existante).toBe(true)

    expect((await decider(j.demandeId, 'APPROUVER')).status).toBe(403) // le demandeur
    en(rssi); expect((await decider(j.demandeId, 'APPROUVER')).status).toBe(403) // pas habilité à accepter
    en(dirB)
    const liste = await (await lister(new NextRequest('http://test.local/api/validations') as never, ctx({}))).json()
    expect(liste.demandes.find((d: { id: string }) => d.id === j.demandeId)).toMatchObject({ peutDecider: true, type: 'ACCEPTATION_RISQUES_ANALYSE' })
    expect((await decider(j.demandeId, 'APPROUVER')).status).toBe(200)
    const a = await prisma.analyse.findUnique({ where: { id: analyseId } })
    expect(a).toMatchObject({ risquesResiduelsStatut: 'ACCEPTES', risquesResiduelsPar: dirA.id, risquesResiduelsCommentaire: 'Risque assumé jusqu’au T2' })
    expect((await decider(j.demandeId, 'APPROUVER')).status).toBe(409) // déjà tranchée
  })

  it('registre : ACCEPTE hors appétit → demande, statut inchangé ; approuvé par le gestionnaire des risques', async () => {
    en(rssi)
    const corps = { intitule: 'Fraude au virement', graviteResiduelle: 3, vraisemblanceResiduelle: 3, statut: 'ACCEPTE', description: 'Mise à jour' }
    const r = await patchRisque(req('PATCH', corps), ctx({ id: risqueId }))
    const j = await r.json()
    expect(r.status, JSON.stringify(j)).toBe(202)
    expect(await prisma.riskItem.findUnique({ where: { id: risqueId }, select: { statut: true, description: true } })).toEqual({ statut: 'TRAITE', description: 'Mise à jour' })
    en(rm)
    expect((await decider(j.demandeId, 'APPROUVER')).status).toBe(200)
    expect((await prisma.riskItem.findUnique({ where: { id: risqueId } }))!.statut).toBe('ACCEPTE')
  })

  it('registre : création directe au statut ACCEPTE hors appétit → enregistré EVALUE + demande (pas de contournement)', async () => {
    en(rssi)
    const r = await creerRisque(req('POST', { intitule: 'Rançongiciel', graviteResiduelle: 4, vraisemblanceResiduelle: 2, statut: 'ACCEPTE' }), ctx({}))
    const j = await r.json()
    expect(r.status, JSON.stringify(j)).toBe(201)
    expect(j).toMatchObject({ statut: 'EVALUE', doubleValidation: true })
    expect(await prisma.demandeValidation.count({ where: { cibleId: j.id, type: 'ACCEPTATION_RISQUE_REGISTRE', statut: 'EN_ATTENTE' } })).toBe(1)
  })

  it('contrat TIC critique : demande ; rejet motivé ; nouvelle demande approuvée → supprimé ; non critique : direct', async () => {
    const critique = await prisma.arrangementTic.create({ data: { organizationId: org.id, reference: 'C-CRIT', prestataireNom: 'Hébergeur cœur bancaire', criticite: 'CRITIQUE' } })
    const banal = await prisma.arrangementTic.create({ data: { organizationId: org.id, reference: 'C-STD', prestataireNom: 'Papeterie', criticite: 'NON_CRITIQUE' } })
    en(rssi)
    const r = await supprimerContrat(req('DELETE'), ctx({ id: critique.id }))
    const { demandeId } = await r.json()
    expect(r.status).toBe(202)
    en(rm)
    expect((await decider(demandeId, 'REJETER')).status).toBe(400) // motif requis
    expect((await decider(demandeId, 'REJETER', 'Contrat encore utilisé par la paie')).status).toBe(200)
    expect(await prisma.arrangementTic.count({ where: { id: critique.id } })).toBe(1)

    en(rssi)
    const r2 = await (await supprimerContrat(req('DELETE'), ctx({ id: critique.id }))).json()
    expect(r2.existante).toBe(false)
    en(rm)
    expect((await decider(r2.demandeId, 'APPROUVER')).status).toBe(200)
    expect(await prisma.arrangementTic.count({ where: { id: critique.id } })).toBe(0)

    en(rssi)
    expect((await supprimerContrat(req('DELETE'), ctx({ id: banal.id }))).status).toBe(200)
    expect(await prisma.arrangementTic.count({ where: { id: banal.id } })).toBe(0)
  })

  it('option désactivée : action directe', async () => {
    await prisma.organizationConfig.update({ where: { id: org.id }, data: { doubleValidationActive: false } })
    const c = await prisma.arrangementTic.create({ data: { organizationId: org.id, reference: 'C-CRIT2', prestataireNom: 'Cloud', criticite: 'CRITIQUE' } })
    en(rssi)
    expect((await supprimerContrat(req('DELETE'), ctx({ id: c.id }))).status).toBe(200)
    expect(await prisma.arrangementTic.count({ where: { id: c.id } })).toBe(0)
  })
})

describe('durcissement (lot L1 : SEC-1, MET-11, SEC-2, SEC-5, SEC-6)', () => {
  beforeAll(async () => { await prisma.organizationConfig.update({ where: { id: org.id }, data: { doubleValidationActive: true } }) })
  const listerIds = async () => ((await (await lister(new NextRequest('http://test.local/api/validations?statut=toutes') as never, ctx({}))).json()).demandes as { id: string }[]).map(d => d.id)

  it('SEC-1 : risque déjà ACCEPTE re-coté hors appétit → demande, statut EVALUE ; cotation inchangée → direct', async () => {
    const id = (await prisma.riskItem.create({ data: { organizationId: org.id, intitule: 'Fuite de données', graviteResiduelle: 2, vraisemblanceResiduelle: 2, statut: 'ACCEPTE' } })).id
    en(rssi)
    const r = await patchRisque(req('PATCH', { intitule: 'Fuite de données', graviteResiduelle: 4, vraisemblanceResiduelle: 2, statut: 'ACCEPTE' }), ctx({ id }))
    const j = await r.json()
    expect(r.status, JSON.stringify(j)).toBe(202)
    expect(await prisma.riskItem.findUnique({ where: { id }, select: { statut: true, graviteResiduelle: true } })).toEqual({ statut: 'EVALUE', graviteResiduelle: 4 })
    en(rm); expect((await decider(j.demandeId, 'APPROUVER')).status).toBe(200)
    en(rssi)
    const r2 = await patchRisque(req('PATCH', { intitule: 'Fuite de données', description: 'Texte', graviteResiduelle: 4, vraisemblanceResiduelle: 2, statut: 'ACCEPTE' }), ctx({ id }))
    expect(r2.status).toBe(200)
  })

  it('MET-11 : passage à ACCEPTE sans cotation résiduelle refusé (400)', async () => {
    const id = (await prisma.riskItem.create({ data: { organizationId: org.id, intitule: 'Non coté', statut: 'IDENTIFIE' } })).id
    en(rssi)
    const r = await patchRisque(req('PATCH', { intitule: 'Non coté', statut: 'ACCEPTE' }), ctx({ id }))
    expect(r.status).toBe(400)
    expect((await r.json()).error).toBe('cotation_residuelle_requise')
    expect((await prisma.riskItem.findUnique({ where: { id } }))!.statut).toBe('IDENTIFIE')
    expect((await creerRisque(req('POST', { intitule: 'Créé accepté non coté', statut: 'ACCEPTE' }), ctx({}))).status).toBe(400)
  })

  it('SEC-2 : abaisser un contrat CRITIQUE en NON_CRITIQUE → demande, criticité inchangée ; approuvée → abaissée', async () => {
    const c = await prisma.arrangementTic.create({ data: { organizationId: org.id, reference: 'C-ABAISSE', prestataireNom: 'Infogérant', criticite: 'CRITIQUE' } })
    en(rssi)
    const r = await patchContrat(req('PATCH', { reference: 'C-ABAISSE', prestataireNom: 'Infogérant SA', criticite: 'NON_CRITIQUE' }), ctx({ id: c.id }))
    const j = await r.json()
    expect(r.status, JSON.stringify(j)).toBe(202)
    expect(await prisma.arrangementTic.findUnique({ where: { id: c.id }, select: { criticite: true, prestataireNom: true } })).toEqual({ criticite: 'CRITIQUE', prestataireNom: 'Infogérant SA' })
    // La suppression reste soumise à validation tant que l'abaissement n'est pas approuvé.
    expect((await supprimerContrat(req('DELETE'), ctx({ id: c.id }))).status).toBe(202)
    expect((await decider(j.demandeId, 'APPROUVER')).status).toBe(403) // le demandeur
    en(rm); expect((await decider(j.demandeId, 'APPROUVER')).status).toBe(200)
    expect((await prisma.arrangementTic.findUnique({ where: { id: c.id } }))!.criticite).toBe('NON_CRITIQUE')
  })

  it('SEC-5 : la liste ne montre que les demandes émises, tranchées ou que l’utilisateur peut trancher', async () => {
    const c = await prisma.arrangementTic.create({ data: { organizationId: org.id, reference: 'C-LISTE', prestataireNom: 'Cloud', criticite: 'CRITIQUE' } })
    en(rssi)
    const { demandeId } = await (await supprimerContrat(req('DELETE'), ctx({ id: c.id }))).json()
    expect(await listerIds()).toContain(demandeId) // demandeur
    en(rm); expect(await listerIds()).toContain(demandeId) // habilité
    en(auteur); expect(await listerIds()).not.toContain(demandeId) // analyste : ni demandeur ni habilité
  })

  it('SEC-6 : deux demandes concurrentes pour la même cible → une seule EN_ATTENTE', async () => {
    const cibleId = `course-${Date.now()}`
    const input = { organizationId: org.id, type: 'SUPPRESSION_CONTRAT_TIC' as const, cibleId, libelle: 'Course', demandeurId: rssi.id, demandeurRole: 'RSSI' }
    const [a, b] = await Promise.all([creerDemande(input), creerDemande(input)])
    expect(a.demande.id).toBe(b.demande.id)
    expect(await prisma.demandeValidation.count({ where: { cibleId, statut: 'EN_ATTENTE' } })).toBe(1)
    await expect(prisma.demandeValidation.create({ data: { ...input, demandeurRole: undefined } as never })).rejects.toMatchObject({ code: 'P2002' })
  })
})

describe('lot L1-bis : l’état approuvé est l’état demandé', () => {
  beforeAll(async () => { await prisma.organizationConfig.update({ where: { id: org.id }, data: { doubleValidationActive: true } }) })
  const enAttente = (cibleId: string) => prisma.demandeValidation.findMany({ where: { cibleId, type: 'ACCEPTATION_RISQUE_REGISTRE' }, orderBy: { createdAt: 'asc' }, select: { id: true, statut: true, motifDecision: true, payload: true } })

  it('approbation après re-cotation hors parcours → 409 cible_modifiee, risque non accepté, demande annulée', async () => {
    const id = (await prisma.riskItem.create({ data: { organizationId: org.id, intitule: 'Fraude carte', graviteResiduelle: 3, vraisemblanceResiduelle: 4, statut: 'TRAITE' } })).id
    en(rssi)
    const j = await (await patchRisque(req('PATCH', { intitule: 'Fraude carte', graviteResiduelle: 3, vraisemblanceResiduelle: 4, statut: 'ACCEPTE' }), ctx({ id }))).json()
    expect((await enAttente(id))[0].payload).toEqual({ graviteResiduelle: 3, vraisemblanceResiduelle: 4, taxonomieCode: null })
    await prisma.riskItem.update({ where: { id }, data: { graviteResiduelle: 5, vraisemblanceResiduelle: 5 } }) // chemin indirect
    en(rm)
    const r = await decider(j.demandeId, 'APPROUVER')
    expect(r.status).toBe(409)
    expect((await r.json()).error).toBe('cible_modifiee')
    expect((await prisma.riskItem.findUnique({ where: { id } }))!.statut).toBe('TRAITE')
    expect((await enAttente(id))[0]).toMatchObject({ statut: 'ANNULEE', motifDecision: 'cible_modifiee' })
  })

  it('re-cotation par le registre : la demande obsolète est annulée (et remplacée si l’acceptation est redemandée)', async () => {
    const id = (await prisma.riskItem.create({ data: { organizationId: org.id, intitule: 'Fraude chèque', graviteResiduelle: 3, vraisemblanceResiduelle: 4, statut: 'TRAITE' } })).id
    en(rssi)
    const corps = { intitule: 'Fraude chèque', graviteResiduelle: 3, vraisemblanceResiduelle: 4, statut: 'ACCEPTE' }
    const d1 = (await (await patchRisque(req('PATCH', corps), ctx({ id }))).json()).demandeId
    // A re-cote à 5×5 en redemandant l'acceptation : nouvelle demande sur 5×5, l'ancienne (3×4) est annulée.
    const j2 = await (await patchRisque(req('PATCH', { ...corps, graviteResiduelle: 5, vraisemblanceResiduelle: 5 }), ctx({ id }))).json()
    expect(j2).toMatchObject({ doubleValidation: true, existante: false })
    expect(j2.demandeId).not.toBe(d1)
    // A re-cote encore (statut EVALUE, sans redemander) : la demande sur 5×5 est annulée.
    expect((await patchRisque(req('PATCH', { ...corps, statut: 'EVALUE', graviteResiduelle: 4, vraisemblanceResiduelle: 4 }), ctx({ id }))).status).toBe(200)
    const ds = await enAttente(id)
    expect(ds.map(d => d.statut)).toEqual(['ANNULEE', 'ANNULEE'])
    en(rm); expect((await decider(j2.demandeId, 'APPROUVER')).status).toBe(409)
  })

  it('contrat TIC : criticité omise du PATCH → conservée (pas d’abaissement implicite en NON_CRITIQUE)', async () => {
    const c = await prisma.arrangementTic.create({ data: { organizationId: org.id, reference: 'C-OMIS', prestataireNom: 'Cloud', criticite: 'CRITIQUE' } })
    en(rssi)
    const r = await patchContrat(req('PATCH', { reference: 'C-OMIS', prestataireNom: 'Cloud SA' }), ctx({ id: c.id }))
    expect(r.status).toBe(200)
    expect(await prisma.arrangementTic.findUnique({ where: { id: c.id }, select: { criticite: true, prestataireNom: true } })).toEqual({ criticite: 'CRITIQUE', prestataireNom: 'Cloud SA' })
  })
})
