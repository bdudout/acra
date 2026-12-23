// GET /api/reglementaire/dora : un incident horodaté « majeur » mais désormais non majeur est signalé (JSON et CSV).
import { beforeEach, expect, it, vi } from 'vitest'
import { NextRequest } from 'next/server'

const db = vi.hoisted(() => ({ incident: { findMany: vi.fn() } }))
vi.mock('next-auth', () => ({ getServerSession: vi.fn(async () => ({ user: { id: 'u', role: 'RSSI' } })) }))
vi.mock('@/lib/auth', () => ({ authOptions: {} }))
vi.mock('@/lib/prisma', () => ({ prisma: db }))
vi.mock('@/lib/export-debit.server', () => ({ refusDebitExport: vi.fn(async () => null) }))
vi.mock('@/lib/org-context.server', () => ({ getAnalyseScope: vi.fn(async () => ({ role: 'RSSI', activeOrgId: 'o' })) }))
vi.mock('@/lib/org-config.server', () => ({ getOrgConfig: vi.fn(async () => ({ reglementaireActive: true })) }))

import { GET } from '@/app/api/reglementaire/dora/route'

const row = (id: string, doraClasseMajeurLe: Date | null) => ({
  id, intitule: id, statut: 'QUALIFIE', dateSurvenance: null, createdAt: new Date('2026-10-01'), montantBrut: null, recuperations: null,
  doraCriteres: { serviceCritique: true, clientsAffectes: 5000 }, dateDetection: null, doraClasseMajeurLe,
  doraInitialeSoumiseLe: null, doraIntermediaireSoumiseLe: null, doraFinaleSoumiseLe: null,
})
beforeEach(() => { db.incident.findMany.mockResolvedValue([row('ancien', new Date('2026-10-01')), row('autre', null)]) })

it('JSON : aReevaluer par incident ; les horodatages nécessaires sont lus', async () => {
  const j = await (await GET(new NextRequest('http://x/api/reglementaire/dora'))).json()
  expect(j.incidents.map((i: { aReevaluer: boolean }) => i.aReevaluer)).toEqual([true, false])
  expect(db.incident.findMany.mock.calls[0][0].select).toMatchObject({ doraClasseMajeurLe: true, doraInitialeSoumiseLe: true })
})
it('CSV : colonne aReevaluer en dernier', async () => {
  const lignes = (await (await GET(new NextRequest('http://x/api/reglementaire/dora?format=csv'))).text()).split('\r\n')
  expect(lignes[0].endsWith(',aReevaluer')).toBe(true)
  expect(lignes[1].endsWith(',OUI')).toBe(true)
  expect(lignes[2].endsWith(',')).toBe(true)
})
