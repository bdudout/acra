/**
 * Annuaire des comptes : la recherche d'invitation et le partage d'une analyse ne proposent, ne
 * révèlent et ne rattachent que des comptes du périmètre d'organisation du demandeur.
 * La base simulée évalue réellement les filtres Prisma : le test porte sur les comptes renvoyés.
 */
import { beforeEach, describe, it, expect, vi } from 'vitest'
import { NextRequest } from 'next/server'

type Ligne = Record<string, unknown>
const m = vi.hoisted(() => {
  const orgs = [
    { id: 'G', path: '/G/', parentId: null }, // groupe
    { id: 'F1', path: '/G/F1/', parentId: 'G' },
    { id: 'F2', path: '/G/F2/', parentId: 'G' }, // filiale sœur
    { id: 'X', path: '/X/', parentId: null }, // autre client
  ]
  const membres: [string, string, 'NODE' | 'SUBTREE'][] = [
    ['groupe', 'G', 'SUBTREE'], ['siege', 'G', 'NODE'], ['f1a', 'F1', 'NODE'], ['f1b', 'F1', 'NODE'],
    ['f2a', 'F2', 'NODE'], ['x1', 'X', 'NODE'], ['parti', 'F1', 'NODE'],
  ]
  const memberships = membres.map(([userId, organizationId, scope]) => ({ userId, organizationId, scope, role: 'ANALYSTE', organization: { nom: organizationId } }))
  const acces = [{ userId: 'x1', analyseId: 'partagee' }]
  const users = ['groupe', 'siege', 'f1a', 'f1b', 'f2a', 'x1', 'parti', 'seul', 'root'].map(id => ({
    id, name: `Nom ${id}`, email: `${id}@exemple.test`, isActive: id !== 'parti',
    memberships: memberships.filter(x => x.userId === id), accesAnalyses: acces.filter(x => x.userId === id),
  }))
  const ok = (row: Ligne, where: Ligne = {}): boolean => Object.entries(where).every(([k, v]) => {
    if (k === 'AND') return (v as Ligne[]).every(w => ok(row, w))
    if (k === 'OR') return (v as Ligne[]).some(w => ok(row, w))
    const val = row[k]
    if (v === null || typeof v !== 'object') return val === v
    return Object.entries(v as Ligne).every(([op, arg]) => {
      if (op === 'in') return (arg as unknown[]).includes(val)
      if (op === 'not') return val !== arg
      if (op === 'contains') return String(val).toLowerCase().includes(String(arg).toLowerCase())
      if (op === 'startsWith') return String(val).startsWith(String(arg))
      if (op === 'some') return (val as Ligne[]).some(r => ok(r, arg as Ligne))
      if (op === 'mode') return true
      throw new Error(`opérateur non simulé : ${op}`)
    })
  })
  const table = (rows: Ligne[]) => ({
    findMany: vi.fn(async (a: { where?: Ligne } = {}) => rows.filter(r => ok(r, a.where))),
    findFirst: vi.fn(async (a: { where?: Ligne } = {}) => rows.find(r => ok(r, a.where)) ?? null),
    findUnique: vi.fn(async (a: { where?: Ligne } = {}) => rows.find(r => ok(r, a.where)) ?? null),
  })
  return {
    rateLimit: vi.fn(async (_cle: string, _limite: number, _fenetre: number) => ({ allowed: true, remaining: 9, resetAt: 0 })),
    session: { user: { id: 'f1a', role: 'ANALYSTE' } } as { user: { id: string; role: string } },
    db: {
      user: table(users), organization: table(orgs), orgMembership: table(memberships),
      analyse: { findFirst: vi.fn() }, analyseAcces: { upsert: vi.fn() },
    },
  }
})
vi.mock('next-auth', () => ({ getServerSession: vi.fn(async () => m.session) }))
vi.mock('next/headers', () => ({ cookies: async () => ({ get: () => undefined }) }))
vi.mock('@/lib/auth', () => ({ authOptions: {} }))
vi.mock('@/lib/prisma', () => ({ prisma: m.db }))
vi.mock('@/lib/rate-limit', async orig => ({ ...(await orig<object>()), rateLimit: m.rateLimit }))
vi.mock('@/lib/org-config.server', () => ({ getOrgConfig: vi.fn(async () => ({ gelApresAcceptationActive: false })) }))
vi.mock('@/lib/logger', () => ({ auditLog: vi.fn(), getClientIp: () => '10.0.0.2' }))

import { GET } from '@/app/api/users/search/route'
import { GET as listerAcces, POST } from '@/app/api/analyses/[id]/access/route'
import { GET as detailAnalyse } from '@/app/api/analyses/[id]/route'

const chercher = async (id: string, role = 'ANALYSTE', q = 'exemple') => {
  m.session = { user: { id, role } }
  const res = await GET(new NextRequest(`http://localhost/api/users/search?q=${q}`))
  expect(res.status).toBe(200)
  return ((await res.json()).users as { id: string }[]).map(u => u.id).sort()
}
const inviter = (id: string, email: string, analyseId = 'an1', role = 'ANALYSTE') => {
  m.session = { user: { id, role } }
  m.db.analyse.findFirst.mockResolvedValue({ id: analyseId, organizationId: 'F1', userId: 'f1a', statut: 'BROUILLON', methode: 'EBIOS_RM', risquesResiduelsStatut: null, deletedAt: null, accesUtilisateurs: [] })
  return POST(new NextRequest(`http://localhost/api/analyses/${analyseId}/access`, { method: 'POST', body: JSON.stringify({ email, permission: 'LECTURE' }), headers: { 'content-type': 'application/json' } }), { params: Promise.resolve({ id: analyseId }) })
}

beforeEach(() => {
  vi.clearAllMocks()
  m.db.analyseAcces.upsert.mockResolvedValue({ id: 'acc' })
})

describe('GET /api/users/search — périmètre', () => {
  it('membre d\'une filiale : collègues et membres « sous-arbre » du groupe ; ni sœur, ni siège seul, ni autre client, ni compte inactif', async () => {
    expect(await chercher('f1a')).toEqual(['f1b', 'groupe'])
  })
  it('`moi=1` : la personne connectée peut se proposer elle-même, dans le même périmètre', async () => {
    expect(await chercher('f1a', 'ANALYSTE', 'exemple&moi=1')).toEqual(['f1a', 'f1b', 'groupe'])
    expect(await chercher('seul', 'ANALYSTE', 'exemple&moi=1')).toEqual([])
  })
  it('membre « sous-arbre » du groupe : tout le groupe, jamais un autre client', async () => {
    expect(await chercher('groupe')).toEqual(['f1a', 'f1b', 'f2a', 'siege'])
  })
  it('compte sans organisation → liste vide, sans lire les comptes', async () => {
    expect(await chercher('seul')).toEqual([])
    expect(m.db.user.findMany).not.toHaveBeenCalled()
  })
  it('adresse exacte d\'un compte hors périmètre → rien', async () => {
    expect(await chercher('f1a', 'ANALYSTE', 'x1@exemple.test')).toEqual([])
  })
  it('rôle ADMIN d\'instance sans SUPER_ADMIN → même périmètre', async () => {
    expect(await chercher('f1a', 'ADMIN')).toEqual(['f1b', 'groupe'])
  })
  it('SUPER_ADMIN → vue instance', async () => {
    expect(await chercher('root', 'SUPER_ADMIN')).toEqual(['f1a', 'f1b', 'f2a', 'groupe', 'seul', 'siege', 'x1'])
  })
})

describe('POST /api/analyses/[id]/access — périmètre', () => {
  it('collègue → 201', async () => {
    expect((await inviter('f1a', 'f1b@exemple.test')).status).toBe(201)
    expect(m.db.analyseAcces.upsert).toHaveBeenCalledTimes(1)
  })
  it.each(['x1', 'f2a'])('compte %s hors périmètre → 404 identique à un compte inexistant, rien n\'est écrit', async cible => {
    const horsPerimetre = await inviter('f1a', `${cible}@exemple.test`)
    const inexistant = await inviter('f1a', 'personne@exemple.test')
    expect([horsPerimetre.status, inexistant.status]).toEqual([404, 404])
    expect((await horsPerimetre.json()).error.replace(cible, 'personne')).toBe((await inexistant.json()).error)
    expect(m.db.analyseAcces.upsert).not.toHaveBeenCalled()
  })
  it('collaborateur externe déjà habilité sur CETTE analyse : permission modifiable', async () => {
    expect((await inviter('f1a', 'x1@exemple.test', 'partagee')).status).toBe(201)
  })
  it('débit borné par auteur : 30 partages / 10 min, puis 429 sans lecture de compte', async () => {
    await inviter('f1a', 'f1b@exemple.test')
    expect(m.rateLimit).toHaveBeenCalledWith('analyse-partage:f1a', 30, 600_000)
    m.db.user.findFirst.mockClear()
    m.rateLimit.mockResolvedValueOnce({ allowed: false, remaining: 0, resetAt: 0 })
    expect((await inviter('f1a', 'f1b@exemple.test')).status).toBe(429)
    expect(m.db.user.findFirst).not.toHaveBeenCalled()
  })
  it('le rôle d\'instance du collaborateur n\'est jamais demandé (partage, liste des accès, détail de l\'analyse)', async () => {
    const attendu = { select: { id: true, name: true, email: true } }
    await inviter('f1a', 'f1b@exemple.test')
    expect(m.db.analyseAcces.upsert.mock.calls[0][0].include.user).toEqual(attendu)
    const route = { params: Promise.resolve({ id: 'an1' }) }
    m.db.analyse.findFirst.mockClear()
    expect((await listerAcces(new NextRequest('http://localhost/api/analyses/an1/access'), route)).status).toBe(200)
    expect(m.db.analyse.findFirst.mock.lastCall?.[0].select.accesUtilisateurs.include.user).toEqual(attendu)
    expect((await detailAnalyse(new NextRequest('http://localhost/api/analyses/an1'), route)).status).toBe(200)
    expect(m.db.analyse.findFirst.mock.lastCall?.[0].include.accesUtilisateurs.include.user).toEqual(attendu)
  })
  it('SUPER_ADMIN : tout compte de l\'instance', async () => {
    expect((await inviter('root', 'x1@exemple.test', 'an1', 'SUPER_ADMIN')).status).toBe(201)
  })
})
