/** Import de tiers (CSV) sur base réelle : aperçu sans écriture, création, second passage, droits, cloisonnement du groupe. */
import { describe, it, expect, vi, beforeAll, afterAll } from 'vitest'
import { prisma } from '@/lib/prisma'
import { makeOrg, makeUser, jsonRequest } from './helpers'

const session = vi.hoisted(() => ({ user: null as null | { id: string; role: string }, activeOrg: undefined as string | undefined }))
vi.mock('next-auth', () => ({ getServerSession: vi.fn(async () => (session.user ? { user: session.user } : null)) }))
vi.mock('@/lib/auth', () => ({ authOptions: {} }))
vi.mock('next/headers', () => ({ cookies: async () => ({ get: () => (session.activeOrg ? { value: session.activeOrg } : undefined) }), headers: async () => new Headers() }))

import { POST } from '@/app/api/tier-registry/import/route'

afterAll(async () => { await prisma.$disconnect() })
const LEI = 'Z'.repeat(17) + '123', LEI_AUTRE = 'Y'.repeat(17) + '123'
let orgId: string, autreId: string, admin: { id: string }, lecteur: { id: string }
beforeAll(async () => {
  const org = await makeOrg('Import tiers'), autre = await makeOrg('Autre groupe')
  orgId = org.id; autreId = autre.id
  admin = await makeUser('ANALYSTE', [{ id: org.id, role: 'ADMIN' }]); lecteur = await makeUser('LECTEUR', [{ id: org.id, role: 'LECTEUR' }])
  // Tiers d'un autre groupe et tiers du même groupe non partagé avec l'organisation.
  await prisma.tier.create({ data: { rootOrganizationId: autre.id, nom: 'Secret Autre Groupe', lei: LEI } })
  await prisma.tier.create({ data: { rootOrganizationId: org.id, nom: 'Tiers réservé', lei: LEI_AUTRE } })
  session.user = { id: admin.id, role: 'ANALYSTE' }; session.activeOrg = org.id
})
const csv = ['Nom;LEI;Pays;Autres noms;Services', `Alpha Paiement;${LEI};France;Alpha | AP;Passerelle | Support`, 'Beta Hébergement;;DE;;', `Gamma;${LEI_AUTRE};;;`, ';;;;Orphelin'].join('\n')
const envoi = (o: object = {}) => POST(jsonRequest({ filename: 'tiers.csv', data: Buffer.from(csv, 'utf8').toString('base64'), dryRun: false, ...o }) as never, { params: Promise.resolve({}) } as never)

describe('import de tiers (base réelle)', () => {
  it('un lecteur est refusé', async () => {
    session.user = { id: lecteur.id, role: 'LECTEUR' }
    expect((await envoi({ dryRun: true })).status).toBe(403)
    session.user = { id: admin.id, role: 'ANALYSTE' }
  })
  it('aperçu : aucune écriture, aucune fuite de nom', async () => {
    const r = await envoi({ dryRun: true }); const j = await r.json()
    expect(r.status, JSON.stringify(j)).toBe(200)
    expect(j.counts).toEqual({ ready: 2, existing: 0, possibleDuplicate: 0, rejected: 2 })
    expect(JSON.stringify(j)).not.toMatch(/Secret Autre Groupe|réservé/)
    expect(await prisma.tierOrganization.count({ where: { organizationId: orgId } })).toBe(0)
    // Une ligne réservée au groupe : l'aperçu laisse une trace, sans le LEI.
    const trace = JSON.stringify((await prisma.auditLog.findMany({ where: { organizationId: orgId } })).map(l => l.details))
    expect(trace).toContain('import_preview'); expect(trace).not.toContain(LEI_AUTRE)
  })
  it('création avec services, dans la bonne organisation, et journal d’audit', async () => {
    const r = await envoi(); const j = await r.json()
    expect(r.status, JSON.stringify(j)).toBe(201); expect(j).toMatchObject({ created: 2, services: 2 })
    const t = await prisma.tier.findFirstOrThrow({ where: { rootOrganizationId: orgId, lei: LEI }, include: { services: { orderBy: { nom: 'asc' } }, organizations: true } })
    expect(t).toMatchObject({ nom: 'Alpha Paiement', pays: 'FR', aliases: ['Alpha', 'AP'] })
    expect(t.services.map(s => [s.nom, s.typeService])).toEqual([['Passerelle', 'AUTRE'], ['Support', 'AUTRE']])
    expect(t.organizations.map(o => o.organizationId)).toEqual([orgId])
    expect(await prisma.tierOrganization.count({ where: { organizationId: autreId } })).toBe(0)
  })
  it('second passage : rien n’est recréé', async () => {
    const j = await (await envoi()).json()
    expect(j.created).toBe(0); expect(j.counts).toMatchObject({ existing: 1, possibleDuplicate: 1 })
    expect(await prisma.tier.count({ where: { rootOrganizationId: orgId } })).toBe(3)
  })
  it('fichier sans colonne de nom : refusé', async () => {
    const r = await envoi({ data: Buffer.from('Montant;Devise\n1;EUR').toString('base64') })
    expect(r.status).toBe(400); expect((await r.json()).error).toBe('name_column_missing')
  })
})
