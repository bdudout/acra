/** Stratégie créée depuis un modèle ou un référentiel, sur base réelle : contenu, droits, cloisonnement entre organisations. */
import { describe, it, expect, vi, beforeAll, afterAll } from 'vitest'
import { prisma } from '@/lib/prisma'
import { makeOrg, makeUser, jsonRequest } from './helpers'

const session = vi.hoisted(() => ({ user: null as null | { id: string; role: string }, activeOrg: undefined as string | undefined }))
vi.mock('next-auth', () => ({ getServerSession: vi.fn(async () => (session.user ? { user: session.user } : null)) }))
vi.mock('@/lib/auth', () => ({ authOptions: {} }))
vi.mock('next/headers', () => ({ cookies: async () => ({ get: () => (session.activeOrg ? { value: session.activeOrg } : undefined) }), headers: async () => new Headers() }))

import { POST } from '@/app/api/strategies/route'
import { GET } from '@/app/api/strategies/modeles/route'

afterAll(async () => { await prisma.$disconnect() })
let orgId: string, admin: { id: string }, lecteur: { id: string }
const exigences = [
  { ref: 'A1', nom: 'Annuaire', description: '', type: '', categorie: 'Accès' }, { ref: 'A2', nom: 'MFA', description: '', type: '', categorie: 'Accès' },
  { ref: 'B1', nom: 'Sauvegardes', description: '', type: '', categorie: 'Continuité' },
]
beforeAll(async () => {
  const org = await makeOrg('Stratégie départ'), autre = await makeOrg('Stratégie autre')
  orgId = org.id
  for (const id of [org.id, autre.id]) await prisma.organizationConfig.upsert({ where: { id }, create: { id, strategieActive: true }, update: { strategieActive: true } })
  admin = await makeUser('ANALYSTE', [{ id: org.id, role: 'ADMIN' }]); lecteur = await makeUser('LECTEUR', [{ id: org.id, role: 'LECTEUR' }])
  await prisma.referentiel.create({ data: { organizationId: org.id, code: 'MA-POLITIQUE', nom: 'Ma politique', exigences } })
  await prisma.referentiel.create({ data: { organizationId: org.id, code: 'ARRETE', nom: 'Arrêté', exigences, actif: false } })
  await prisma.referentiel.create({ data: { organizationId: autre.id, code: 'SECRET-AUTRE', nom: 'Secret autre', exigences } })
  session.user = { id: admin.id, role: 'ANALYSTE' }; session.activeOrg = org.id
})
const ctx = { params: Promise.resolve({}) } as never
const creer = (modele?: object) => POST(jsonRequest({ titre: 'Cap 2027', type: 'CYBER', ...(modele && { modele }) }) as never, ctx)
const axes = (id: string) => prisma.axeStrategique.findMany({ where: { strategieId: id }, include: { objectifs: true }, orderBy: { ordre: 'asc' } })

describe('point de départ d’une stratégie (base réelle)', () => {
  it('les référentiels proposés sont ceux de l’organisation, actifs seulement', async () => {
    const j = JSON.stringify(await (await GET(jsonRequest({}) as never, ctx)).json())
    expect(j).toContain('MA-POLITIQUE'); expect(j).not.toMatch(/SECRET-AUTRE|ARRETE/)
  })
  it('depuis un référentiel : une famille par axe, exigences en objectifs', async () => {
    const r = await creer({ source: 'REFERENTIEL', code: 'MA-POLITIQUE', exigences: true }); const j = await r.json()
    expect(r.status, JSON.stringify(j)).toBe(201)
    expect((await axes(j.strategie.id)).map(a => a.objectifs.length)).toEqual([2, 1])
    expect(j.strategie).toMatchObject({ statut: 'BROUILLON', organizationId: orgId })
  })
  it('depuis un modèle type : axes et objectifs ; sans modèle : vide', async () => {
    const type = await (await creer({ source: 'TYPE', cle: 'ESSENTIEL' })).json()
    const a = await axes(type.strategie.id)
    expect(a.length).toBeGreaterThan(1); expect(a.every(x => x.objectifs.length > 0)).toBe(true)
    expect(await axes((await (await creer()).json()).strategie.id)).toEqual([])
  })
  it('modèle type avec période : échéances réparties ; sans période : aucune', async () => {
    const r = await POST(jsonRequest({ titre: 'Cap daté', type: 'CYBER', periodeDebut: '2027-01-01', periodeFin: '2027-12-31', modele: { source: 'TYPE', cle: 'ESSENTIEL' } }) as never, ctx)
    const dates = (await axes((await r.json()).strategie.id)).flatMap(a => a.objectifs.map(o => o.echeance?.getUTCFullYear()))
    expect(new Set(dates)).toEqual(new Set([2027]))
    const sans = await (await creer({ source: 'TYPE', cle: 'ESSENTIEL' })).json()
    expect((await axes(sans.strategie.id)).flatMap(a => a.objectifs).every(o => o.echeance === null)).toBe(true)
  })
  it.each(['SECRET-AUTRE', 'ARRETE', 'INCONNU'])('%s : refusé, rien n’est créé', async code => {
    const avant = await prisma.strategie.count()
    const r = await creer({ source: 'REFERENTIEL', code, exigences: false })
    expect(r.status).toBe(400); expect((await r.json()).error).toBe('modele_introuvable')
    expect(await prisma.strategie.count()).toBe(avant)
  })
  it('un lecteur ne peut ni lister les modèles ni créer', async () => {
    session.user = { id: lecteur.id, role: 'LECTEUR' }
    expect([(await creer({ source: 'TYPE', cle: 'ESSENTIEL' })).status, (await GET(jsonRequest({}) as never, ctx)).status]).toEqual([403, 403])
  })
})
