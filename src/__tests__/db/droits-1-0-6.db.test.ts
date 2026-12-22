/**
 * Arbitrages de droits 1.0.6, sur base réelle (routes appelées directement, seule la session est simulée) :
 *  - LOT 1 (A7) : un RISK_MANAGER sans partage, qui a pu approuver l'analyse, la marque terminée ; un LECTEUR non ;
 *  - LOT 3 : plans d'une analyse privée — CONTROLEUR de l'organisation ne les voit qu'avec l'option, en lecture seule ;
 *    une autre organisation ne voit rien, option comprise ;
 *  - LOT 4 : N1 ≠ N2 — la personne qui a validé l'étape 1 ne valide pas l'étape 2 par appel direct (403
 *    valideur_deja_compte), sauf option « même personne aux deux niveaux ».
 */
import { describe, it, expect, vi, beforeAll, afterAll } from 'vitest'
import { NextRequest } from 'next/server'
import { prisma } from '@/lib/prisma'
import { makeOrg, makeUser, jsonRequest } from './helpers'

const session = vi.hoisted(() => ({ user: null as null | { id: string; role: string }, activeOrg: undefined as string | undefined }))
vi.mock('next-auth', () => ({ getServerSession: vi.fn(async () => (session.user ? { user: session.user } : null)) }))
vi.mock('@/lib/auth', () => ({ authOptions: {} }))
vi.mock('next/headers', () => ({ cookies: async () => ({ get: () => (session.activeOrg ? { value: session.activeOrg } : undefined) }), headers: async () => new Headers() }))

import { POST as approbation } from '@/app/api/analyses/[id]/approbation/route'
import { PATCH as patchAnalyse } from '@/app/api/analyses/[id]/route'
import { POST as trancher } from '@/app/api/validations/[id]/route'
import { GET as actions } from '@/app/api/actions/route'
import { creerDemande } from '@/lib/double-validation.server'

afterAll(async () => { await prisma.$disconnect() })

type U = { id: string; role: string }
let org: { id: string }, autre: { id: string }, auteur: U, rm: U, lecteur: U, ctl: U, ctlAutre: U
const en = (u: U, o = org.id) => { session.user = { id: u.id, role: u.role }; session.activeOrg = o }
const ctx = (params: Record<string, string>) => ({ params: Promise.resolve(params) }) as never
const corps = (method: string, body?: unknown) => new Request('http://test.local/api', { method, headers: { 'content-type': 'application/json', 'x-forwarded-for': `10.7.${Math.floor(Math.random() * 250)}.${Math.floor(Math.random() * 250)}` }, ...(body ? { body: JSON.stringify(body) } : {}) }) as never
const option = (data: Record<string, unknown>) => prisma.organizationConfig.update({ where: { id: org.id }, data })

beforeAll(async () => {
  org = await makeOrg('Droits 106')
  autre = await makeOrg('Autre org 106')
  await prisma.organizationConfig.upsert({ where: { id: org.id }, create: { id: org.id, quatreYeuxNiveau: 'ACTIF' }, update: { quatreYeuxNiveau: 'ACTIF' } })
  const mk = async (r: string, o = org.id) => { const u = await makeUser('ANALYSTE', [{ id: o, role: r as never }]); return { id: u.id, role: 'ANALYSTE' } }
  auteur = await mk('ANALYSTE'); rm = await mk('RISK_MANAGER'); lecteur = await mk('LECTEUR'); ctl = await mk('CONTROLEUR'); ctlAutre = await mk('CONTROLEUR', autre.id)
})

describe('LOT 1 (A7) : l’approbateur peut marquer l’analyse terminée', () => {
  it('RISK_MANAGER sans partage : approuve puis termine ; un LECTEUR ne termine pas', async () => {
    const a = await prisma.analyse.create({ data: { userId: auteur.id, nom: 'A7', organizationId: org.id, statut: 'SOUMIS' } })
    en(rm)
    const r1 = await approbation(jsonRequest({ action: 'APPROUVER' }), ctx({ id: a.id }))
    expect(r1.status, JSON.stringify(await r1.clone().json())).toBe(200)
    en(lecteur)
    expect((await patchAnalyse(corps('PATCH', { statut: 'TERMINE' }), ctx({ id: a.id }))).status).toBe(403)
    en(rm)
    const r2 = await patchAnalyse(corps('PATCH', { statut: 'TERMINE' }), ctx({ id: a.id }))
    expect(r2.status, JSON.stringify(await r2.clone().json())).toBe(200)
    expect((await prisma.analyse.findUniqueOrThrow({ where: { id: a.id } })).statut).toBe('TERMINE')
    // Aucun droit d'édition gagné : le contenu reste refusé.
    expect((await patchAnalyse(corps('PATCH', { description: 'x' }), ctx({ id: a.id }))).status).toBe(403)
  })
})

describe('LOT 3 : plans d’une analyse privée et 2ᵉ ligne', () => {
  let mesureId: string
  beforeAll(async () => {
    const privee = await prisma.analyse.create({ data: { userId: auteur.id, nom: 'Privée', organizationId: org.id, statut: 'EN_COURS' } })
    mesureId = (await prisma.mesure.create({ data: { analyseId: privee.id, nom: 'Chiffrer les sauvegardes', statut: 'A_FAIRE' } })).id
  })
  const ids = async (u: U, o = org.id) => {
    en(u, o)
    const r = await actions(new NextRequest('http://test.local/api/actions'), ctx({}))
    expect(r.status).toBe(200)
    return ((await r.json()).items as { sourceId: string; lien: string | null }[])
  }
  it('défaut : le CONTROLEUR ne voit pas le plan de l’analyse privée', async () => {
    expect((await ids(ctl)).map(i => i.sourceId)).not.toContain(mesureId)
  })
  it('option : le CONTROLEUR le voit, sans lien vers l’analyse ; un CONTROLEUR d’une autre organisation ne voit rien', async () => {
    await option({ plansPrivesSecondeLigneActive: true })
    try {
      const vus = await ids(ctl)
      const it = vus.find(i => i.sourceId === mesureId)
      expect(it).toBeTruthy()
      expect(it!.lien ?? null).toBeNull()
      expect((await ids(ctlAutre, autre.id)).map(i => i.sourceId)).not.toContain(mesureId)
    } finally { await option({ plansPrivesSecondeLigneActive: false }) }
  })
})

describe('LOT 4 : N1 ≠ N2 par appel direct à l’API', () => {
  it('étape 2 par la personne de l’étape 1 : 403 valideur_deja_compte ; avec l’option : validée', async () => {
    const a = await prisma.analyse.create({ data: { userId: auteur.id, nom: 'Quatre yeux', organizationId: org.id, statut: 'SOUMIS' } })
    const r = await prisma.risque.create({ data: { analyseId: a.id, nom: 'Fraude', gravite: 4, vraisemblance: 4, niveauRisque: 16 } })
    const d1 = await creerDemande({ organizationId: org.id, type: 'VALIDATION_4_YEUX', cibleId: a.id, libelle: 'Quatre yeux', payload: { cibleType: 'ANALYSE', etape: 1 }, demandeurId: auteur.id, demandeurRole: 'ANALYSTE' })
    en(rm)
    const r1 = await trancher(jsonRequest({ decision: 'APPROUVER' }), ctx({ id: d1.demande.id }))
    expect(r1.status, JSON.stringify(await r1.clone().json())).toBe(200)
    const d2 = await prisma.demandeValidation.findFirstOrThrow({ where: { cibleId: a.id, statut: 'EN_ATTENTE' } })
    const r2 = await trancher(jsonRequest({ decision: 'APPROUVER' }), ctx({ id: d2.id }))
    expect(r2.status).toBe(403)
    expect((await r2.json()).error).toBe('valideur_deja_compte')
    expect((await prisma.demandeValidation.findUniqueOrThrow({ where: { id: d2.id } })).statut).toBe('EN_ATTENTE')
    expect((await prisma.risque.findUniqueOrThrow({ where: { id: r.id } })).statutQualite).toBe('VALIDE')
    await option({ memeValideurDeuxNiveauxActive: true })
    try {
      const r3 = await trancher(jsonRequest({ decision: 'APPROUVER' }), ctx({ id: d2.id }))
      expect(r3.status, JSON.stringify(await r3.clone().json())).toBe(200)
      expect((await prisma.risque.findUniqueOrThrow({ where: { id: r.id } })).statutQualite).toBe('VALIDE_4_YEUX')
    } finally { await option({ memeValideurDeuxNiveauxActive: false }) }
  })
})
