/**
 * Rejeu 16 (fuite API), sur base réelle (seule la session est simulée) : les lectures de données de conformité d'une
 * organisation (état + historique, suivis, traitements) suivent `peutLireDonneesConformite` sur le rôle EFFECTIF dans
 * l'organisation visée ; AUDITEUR, CONTROLEUR et DIRECTION_METIER gardent l'historique du tableau de bord. Lecteur et Métier refusés même quand l'option SoA en lecture seule leur ouvre l'écran restreint ;
 * un RSSI d'instance qui n'est que Lecteur de l'organisation est refusé ; une autre organisation reste fermée.
 */
import { describe, it, expect, vi, beforeAll, afterAll } from 'vitest'
import { NextRequest } from 'next/server'
import { prisma } from '@/lib/prisma'
import { makeOrg, makeUser } from './helpers'

const session = vi.hoisted(() => ({ user: null as null | { id: string; role: string }, activeOrg: undefined as string | undefined }))
vi.mock('next-auth', () => ({ getServerSession: vi.fn(async () => (session.user ? { user: session.user } : null)) }))
vi.mock('@/lib/auth', () => ({ authOptions: {} }))
vi.mock('next/headers', () => ({ cookies: async () => ({ get: () => (session.activeOrg ? { value: session.activeOrg } : undefined) }), headers: async () => new Headers() }))

import { GET as conformite } from '@/app/api/organizations/[orgId]/conformite/route'
import { GET as suivis } from '@/app/api/organizations/[orgId]/conformite/suivis/route'
import { GET as traitements } from '@/app/api/organizations/[orgId]/conformite/traitements/route'

afterAll(async () => { await prisma.$disconnect() })

type U = { id: string; role: string }
let org: { id: string }, autre: { id: string }
const users: Record<string, U> = {}
const en = (u: U) => { session.user = { id: u.id, role: u.role }; session.activeOrg = org.id }
const ROUTES = { conformite, suivis, traitements }
const appel = (name: keyof typeof ROUTES, orgId: string) => {
  const suffixe = name === 'conformite' ? '' : `/${name}`
  return ROUTES[name](new NextRequest(`http://x/api/organizations/${orgId}/conformite${suffixe}?referentiel=ISO27001`), { params: Promise.resolve({ orgId }) })
}

beforeAll(async () => {
  org = await makeOrg('Conformité lecture')
  autre = await makeOrg('Conformité autre org')
  await prisma.organizationConfig.upsert({ where: { id: org.id }, create: { id: org.id, soaLectureSeuleActive: true }, update: { soaLectureSeuleActive: true } })
  for (const o of [org, autre]) await prisma.conformite.create({ data: { organizationId: o.id, referentiel: 'ISO27001', entries: [{ ref: 'A.5.1', statut: 'conforme' }] } })
  for (const r of ['LECTEUR', 'METIER', 'RSSI', 'RISK_MANAGER', 'CONFORMITE', 'ANALYSTE', 'AUDITEUR', 'CONTROLEUR', 'DIRECTION_METIER'] as const) {
    const u = await makeUser(r, [{ id: org.id, role: r }]); users[r] = { id: u.id, role: r }
  }
  const rssiLecteur = await makeUser('RSSI', [{ id: org.id, role: 'LECTEUR' }]); users.RSSI_LECTEUR = { id: rssiLecteur.id, role: 'RSSI' }
})

describe.each(Object.keys(ROUTES) as (keyof typeof ROUTES)[])('GET %s — base réelle', name => {
  it('Lecteur et Métier : 403 forbidden malgré l’option SoA en lecture seule', async () => {
    for (const r of ['LECTEUR', 'METIER']) {
      en(users[r])
      const res = await appel(name, org.id)
      expect(res.status).toBe(403)
      expect((await res.json()).error).toBe('forbidden')
    }
  })
  it('RSSI d’instance mais Lecteur de l’organisation : 403 (rôle effectif)', async () => {
    en(users.RSSI_LECTEUR)
    expect((await appel(name, org.id)).status).toBe(403)
  })
  it('RSSI, RISK_MANAGER, CONFORMITE, ANALYSTE : 200', async () => {
    for (const r of ['RSSI', 'RISK_MANAGER', 'CONFORMITE', 'ANALYSTE']) {
      en(users[r])
      expect((await appel(name, org.id)).status).toBe(200)
    }
  })
  it('AUDITEUR, CONTROLEUR, DIRECTION_METIER : 200 (historique du tableau de bord conservé)', async () => {
    for (const r of ['AUDITEUR', 'CONTROLEUR', 'DIRECTION_METIER']) {
      en(users[r])
      expect((await appel(name, org.id)).status).toBe(200)
    }
  })
  it('RSSI de l’organisation : autre organisation refusée (403)', async () => {
    en(users.RSSI)
    expect((await appel(name, autre.id)).status).toBe(403)
  })
})

it('état courant : le RSSI lit bien le taux et les évaluations', async () => {
  en(users.RSSI)
  const body = await (await appel('conformite', org.id)).json()
  expect(body.entries).toEqual([expect.objectContaining({ ref: 'A.5.1' })])
  expect(body.current).not.toBeNull()
})
