// @vitest-environment node
// PUT /api/analyses/[id]/tiers : mise à jour par identifiant des seuls champs envoyés (aucune cotation, description ni lien
// perdus), ids stables, droit d'écriture avec gel, conflit de révision (atelier 3) sans rien écrire.
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { NextRequest } from 'next/server'

type Ligne = Record<string, unknown> & { id: string; analyseId: string }
const m = vi.hoisted(() => ({
  user: { id: 'auteur', role: 'ANALYSTE' }, analyse: {} as Record<string, unknown>, gel: false, tiersAutorises: ['t1'],
  db: { lignes: [] as Record<string, unknown>[], revision: 0 }, ecritures: [] as string[],
}))
vi.mock('next-auth', () => ({ getServerSession: vi.fn(async () => ({ user: m.user })) }))
vi.mock('@/lib/auth', () => ({ authOptions: {} }))
vi.mock('@/lib/org-context.server', () => ({ analyseAccessWhere: vi.fn(async () => ({})), getEffectiveRoleForOrg: vi.fn(async () => 'ANALYSTE'), getAnalyseScope: vi.fn() }))
vi.mock('@/lib/analyse-lecture.server', () => ({ droitLectureAnalyse: vi.fn(async () => ({ role: 'ANALYSTE', lisible: true })) }))
vi.mock('@/lib/org-config.server', () => ({ getOrgConfig: vi.fn(async () => ({ gelApresAcceptationActive: m.gel })) }))
vi.mock('@/lib/rate-limit', () => ({ rateLimit: vi.fn(async () => ({ allowed: true, remaining: 9, resetAt: 0 })), rateLimitHeaders: () => ({}), LIMIT_API_WRITE: { limit: 100, windowMs: 1 } }))
vi.mock('@/lib/prisma', () => {
  const tx = {
    analyse: {
      updateMany: vi.fn(async ({ where }: { where: { revisionAtelier3?: number } }) => {
        if (where.revisionAtelier3 !== undefined && where.revisionAtelier3 !== m.db.revision) return { count: 0 }
        m.db.revision += 1
        return { count: 1 }
      }),
      findUnique: vi.fn(async () => ({ revisionAtelier3: m.db.revision })),
    },
    partiePrenante: {
      findMany: vi.fn(async ({ where }: { where: { id: { in: string[] } } }) => m.db.lignes.filter(l => where.id.in.includes(l.id as string))),
      update: vi.fn(async ({ where, data }: { where: { id: string; analyseId: string }; data: object }) => {
        const l = m.db.lignes.find(x => x.id === where.id && x.analyseId === where.analyseId)
        if (!l) throw Object.assign(new Error('absent'), { code: 'P2025' })
        m.ecritures.push(where.id); Object.assign(l, data)
      }),
      createMany: vi.fn(async ({ data }: { data: Record<string, unknown>[] }) => { m.db.lignes.push(...data) }),
    },
  }
  return { prisma: {
    ...tx,
    analyse: { ...tx.analyse, findFirst: vi.fn(async () => m.analyse) },
    tierOrganization: { findMany: vi.fn(async ({ where }: { where: { tierId: { in: string[] } } }) => m.tiersAutorises.filter(t => where.tierId.in.includes(t)).map(tierId => ({ tierId }))) },
    $transaction: vi.fn(async (f: (t: typeof tx) => unknown) => f(tx)),
  } }
})

import { PUT } from '@/app/api/analyses/[id]/tiers/route'

const P1 = { id: 'p1', analyseId: 'a1', nom: 'Hébergeur', nomCourt: 'HEB', type: 'FOURNISSEUR', description: 'IaaS', rang: 2, cle: 'c1', parentCle: 'c0', tierId: 't-retire',
  dependance: 4, penetration: 3, maturite: 2, confiance: 1, exposition: 12, fiabilite: 2, critique: true, createdAt: new Date('2026-01-01') }
const put = (parties: unknown, ifMatch?: number) => PUT(
  new NextRequest('http://x', { method: 'PUT', body: JSON.stringify({ partiesPrenantes: parties }), headers: ifMatch === undefined ? {} : { 'if-match': String(ifMatch) } }),
  { params: Promise.resolve({ id: 'a1' }) })
const ligne = (id: string) => m.db.lignes.find(l => l.id === id) as Ligne

beforeEach(() => {
  m.db = { lignes: [{ ...P1 }, { ...P1, id: 'autre', analyseId: 'a2', nom: 'Secret' }], revision: 4 }
  m.ecritures = []; m.gel = false
  m.user = { id: 'auteur', role: 'ANALYSTE' }
  m.analyse = { id: 'a1', userId: 'auteur', organizationId: 'org1', methode: 'PROJET_360', statut: 'EN_COURS', approuveLe: null, deletedAt: null, risquesResiduelsStatut: null, accesUtilisateurs: [] }
})

describe('PUT /api/analyses/[id]/tiers', () => {
  it('ne modifie que les champs envoyés : cotation, description, criticité, clés et lien vers l’entité conservés', async () => {
    const res = await put([{ id: 'p1', nom: 'Hébergeur renommé', type: 'FOURNISSEUR' }], 4)
    expect(res.status).toBe(200)
    expect(await res.json()).toEqual({ ok: true, revision: 5 })
    expect(ligne('p1')).toEqual({ ...P1, nom: 'Hébergeur renommé' })
  })
  it('une cotation envoyée recalcule les valeurs dérivées avec les notes conservées', async () => {
    await put([{ id: 'p1', dependance: 2 }])
    expect(ligne('p1')).toEqual({ ...P1, dependance: 2, exposition: 6 })
  })
  it('un tiers absent de l’envoi (importé entre-temps) est gardé ; un nouveau est créé avec son id', async () => {
    expect((await put([{ id: 'nouveau-1', nom: 'Paie', type: 'PRESTATAIRE' }])).status).toBe(200)
    expect(ligne('p1')).toEqual(P1)
    expect(ligne('nouveau-1')).toMatchObject({ analyseId: 'a1', nom: 'Paie', type: 'PRESTATAIRE', dependance: 2, exposition: 4 })
  })
  it('ligne inchangée : pas de réécriture', async () => {
    await put([{ id: 'p1', nom: 'Hébergeur', type: 'FOURNISSEUR' }])
    expect(m.ecritures).toEqual([])
  })
  it('id d’une autre analyse : ligne d’origine intacte, id de remplacement stable d’un envoi à l’autre', async () => {
    await put([{ id: 'autre', nom: 'X', type: 'PRESTATAIRE' }]); await put([{ id: 'autre', nom: 'Y', type: 'PRESTATAIRE' }])
    expect(ligne('autre')).toMatchObject({ analyseId: 'a2', nom: 'Secret' })
    expect(m.db.lignes.filter(l => l.analyseId === 'a1' && l.id !== 'p1').map(l => l.nom)).toEqual(['Y'])
  })
  it('lien vers une entité non autorisée : détaché et compté, seulement s’il est envoyé', async () => {
    expect(await (await put([{ id: 'p1', tierId: 't1' }])).json()).not.toHaveProperty('tierLinksDropped')
    expect(ligne('p1').tierId).toBe('t1')
    expect(await (await put([{ id: 'p1', tierId: 'interdit' }])).json()).toMatchObject({ tierLinksDropped: 1 })
    expect(ligne('p1').tierId).toBeNull()
  })
  it('révision dépassée : 409 CONFLIT_EDITION, rien écrit', async () => {
    const res = await put([{ id: 'p1', nom: 'Écrasé' }], 3)
    expect(res.status).toBe(409)
    expect(await res.json()).toEqual({ error: 'CONFLIT_EDITION', revision: 4 })
    expect(ligne('p1')).toEqual(P1)
  })
  it('analyse gelée après acceptation des risques résiduels : 403 ANALYSE_GELEE', async () => {
    m.gel = true; m.analyse.risquesResiduelsStatut = 'ACCEPTES'
    const res = await put([{ id: 'p1', nom: 'Z' }])
    expect(res.status).toBe(403); expect((await res.json()).error).toBe('ANALYSE_GELEE')
    expect(ligne('p1')).toEqual(P1)
  })
  it('sans droit d’édition : 403', async () => {
    m.user = { id: 'lecteur', role: 'ANALYSTE' }
    m.analyse.accesUtilisateurs = [{ userId: 'lecteur', permission: 'LECTURE' }]
    expect((await put([{ id: 'p1', nom: 'Z' }])).status).toBe(403)
  })
  it('corps invalide : 400', async () => {
    expect((await put('x')).status).toBe(400)
    expect((await put([null])).status).toBe(400)
  })
})
