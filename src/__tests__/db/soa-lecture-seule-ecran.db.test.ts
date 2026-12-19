/**
 * SoA en lecture seule (option `soaLectureSeuleActive`), sur base réelle (seule la session est simulée) :
 *  - /conformite : Lecteur redirigé si l'option est éteinte ; option active → écran restreint aux liens de SA
 *    organisation, jamais ceux d'une autre organisation (même si l'option y est active) ;
 *  - /api/modules : l'option de l'organisation active alimente le menu ;
 *  - téléchargement : un Lecteur d'une autre organisation reste refusé (403).
 */
import { describe, it, expect, vi, beforeAll, afterAll } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'
import { NextRequest } from 'next/server'
import { prisma } from '@/lib/prisma'
import { makeOrg, makeUser } from './helpers'

const session = vi.hoisted(() => ({ user: null as null | { id: string; role: string }, activeOrg: undefined as string | undefined }))
vi.mock('next-auth', () => ({ getServerSession: vi.fn(async () => (session.user ? { user: session.user } : null)) }))
vi.mock('@/lib/auth', () => ({ authOptions: {} }))
vi.mock('next/headers', () => ({ cookies: async () => ({ get: () => (session.activeOrg ? { value: session.activeOrg } : undefined) }), headers: async () => new Headers() }))
vi.mock('next/navigation', () => ({ redirect: vi.fn((to: string) => { throw new Error(`redirect:${to}`) }) }))
vi.mock('@/components/Navbar', () => ({ default: () => null }))

import ConformiteGlobalPage from '@/app/conformite/page'
import { GET as modules } from '@/app/api/modules/route'
import { GET as soa } from '@/app/api/organizations/[orgId]/conformite/soa/route'

afterAll(async () => { await prisma.$disconnect() })

type U = { id: string; role: string }
let org: { id: string }, autre: { id: string }, lecteur: U, lecteurAutre: U
const en = (u: U, o: string) => { session.user = { id: u.id, role: u.role }; session.activeOrg = o }
const option = (orgId: string, v: boolean) => prisma.organizationConfig.upsert({ where: { id: orgId }, create: { id: orgId, soaLectureSeuleActive: v }, update: { soaLectureSeuleActive: v } })
const page = async () => renderToStaticMarkup(await ConformiteGlobalPage())

beforeAll(async () => {
  org = await makeOrg('SoA lecture seule')
  autre = await makeOrg('SoA autre org')
  for (const o of [org, autre]) await prisma.conformite.create({ data: { organizationId: o.id, referentiel: 'ISO27001', entries: [{ ref: 'A.5.1', statut: 'CONFORME' }] } })
  const u = await makeUser('LECTEUR', [{ id: org.id, role: 'LECTEUR' }]); lecteur = { id: u.id, role: 'LECTEUR' }
  const v = await makeUser('LECTEUR', [{ id: autre.id, role: 'LECTEUR' }]); lecteurAutre = { id: v.id, role: 'LECTEUR' }
})

describe('SoA en lecture seule — écran, menu et isolation (base réelle)', () => {
  it('option éteinte : /conformite redirige le Lecteur, le menu n’a pas l’option', async () => {
    await option(org.id, false)
    en(lecteur, org.id)
    await expect(page()).rejects.toThrow('redirect:/dashboard')
    expect((await (await modules()).json()).soaLectureSeuleActive).toBe(false)
  })

  it('option active dans les deux organisations : chaque Lecteur ne voit que la SoA de la sienne', async () => {
    await option(org.id, true); await option(autre.id, true)
    en(lecteur, org.id)
    expect((await (await modules()).json()).soaLectureSeuleActive).toBe(true)
    const html = await page()
    expect(html).toContain(`/api/organizations/${org.id}/conformite/soa?referentiel=ISO27001&amp;format=pdf`)
    expect(html).not.toContain(autre.id)
    expect(html).not.toMatch(/\d+\s?%/)
    en(lecteurAutre, autre.id)
    const html2 = await page()
    expect(html2).toContain(`/api/organizations/${autre.id}/conformite/soa`)
    expect(html2).not.toContain(org.id)
  })

  it('téléchargement direct de la SoA d’une autre organisation : refusé', async () => {
    await option(org.id, true)
    en(lecteurAutre, autre.id)
    const res = await soa(new NextRequest(`http://test.local/api/organizations/${org.id}/conformite/soa?referentiel=ISO27001`), { params: Promise.resolve({ orgId: org.id }) })
    expect(res.status).toBe(403)
  })
})
