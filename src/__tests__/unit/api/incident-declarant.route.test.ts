/** Recette 2026-12-16 — K3 : liste blanche des champs du déclarant ; K2 : les régimes enregistrés survivent à un PATCH qui ne les envoie pas. */
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { NextRequest } from 'next/server'

const m = vi.hoisted(() => ({ session: vi.fn(), load: vi.fn(), update: vi.fn(), audit: vi.fn(), avant: vi.fn() }))
vi.mock('next-auth', () => ({ getServerSession: m.session }))
vi.mock('@/lib/auth', () => ({ authOptions: {} }))
vi.mock('@/lib/prisma', () => {
  const prisma: Record<string, unknown> = {
    incident: { updateMany: vi.fn(async (a: { data: object }) => { m.update(a); return { count: 1 } }), findFirst: m.avant, findUniqueOrThrow: vi.fn(async () => ({ id: 'i1', statut: 'DECLARE' })) },
    processus: { findFirst: vi.fn() }, riskItem: { findFirst: vi.fn(async () => ({ id: 'r1' })), count: vi.fn(async () => 1) },
    incidentRisque: { findMany: vi.fn(async () => []), deleteMany: vi.fn(), createMany: vi.fn() },
  }
  prisma.$transaction = vi.fn(async (fn: (tx: unknown) => unknown) => fn(prisma))
  return { prisma }
})
vi.mock('@/lib/logger', () => ({ auditLog: m.audit, getClientIp: () => '127.0.0.1' }))
vi.mock('@/lib/incident-access.server', () => ({ loadIncidentInScope: m.load, peutQualifier: (role: string) => ['RISK_MANAGER', 'RSSI', 'ADMIN'].includes(role) }))
import { PATCH } from '@/app/api/incidents/[id]/route'

const params = { params: Promise.resolve({ id: 'i1' }) }
const patch = (body: unknown) => PATCH(new NextRequest('http://x/api/incidents/i1', { method: 'PATCH', body: JSON.stringify(body), headers: { 'content-type': 'application/json' } }), params)
const charge = (userRole: string, statut = 'DECLARE') => ({ userId: 'u1', userRole, secondeLigneActive: true,
  incident: { id: 'i1', organizationId: 'o1', statut, declarantId: 'u1', intitule: 'Fuite de données', pertes: [], recuperationsLignes: [], quasiIncident: false, champs: {}, taxonomieCode: null },
  incidentsConfig: {}, champsPersonnalises: {} })

beforeEach(() => {
  vi.clearAllMocks()
  m.session.mockResolvedValue({ user: { id: 'u1', role: 'LECTEUR' } })
  m.load.mockResolvedValue(charge('LECTEUR'))
  m.avant.mockResolvedValue({ id: 'i1', organizationId: 'o1', statut: 'DECLARE', intitule: 'Fuite de données', statutQualite: 'BROUILLON', attributs: { significatif: true, regimes: ['RGPD_33'] } })
})

describe('K3 — déclarant LECTEUR sur son incident DECLARE', () => {
  it('peut corriger les champs de sa déclaration', async () => {
    const res = await patch({ description: 'Précision', dateSurvenance: '2026-12-01', dateDetection: '2026-12-02', entite: 'Siège', impactEstime: 2, attributs: { significatif: true, donneesPersonnelles: true } })
    expect(res!.status).toBe(200)
    expect(m.update.mock.calls[0][0].data).toMatchObject({ description: 'Précision', entite: 'Siège', impactEstime: 2 })
  })
  it.each([
    ['doraClasseMajeurLe', '2026-12-02T10:00:00.000Z'], ['doraInitialeSoumiseLe', '2026-12-02T10:00:00.000Z'],
    ['doraIntermediaireSoumiseLe', '2026-12-02T10:00:00.000Z'], ['doraFinaleSoumiseLe', '2026-12-02T10:00:00.000Z'],
    ['montantBrut', 999999], ['recuperations', 10], ['pertes', [{ type: 'PERTE_DIRECTE', montant: 5, devise: 'EUR', statut: 'ESTIME' }]],
    ['taxonomieCode', 'CYBER'], ['riskItemIds', ['r1']], ['causeRacine', 'HUMAINE'], ['leconsApprises', 'x'], ['dateReglement', '2026-12-10'],
  ])('refuse %s (403, rien n’est écrit)', async (champ, valeur) => {
    const res = await patch({ description: 'ok', [champ]: valeur })
    expect(res!.status).toBe(403)
    expect(m.update).not.toHaveBeenCalled()
  })
  it('refuse l’ajout d’un régulateur (attributs.regimes)', async () => {
    expect((await patch({ attributs: { significatif: true, regimes: ['NIS2'] } }))!.status).toBe(403)
    expect(m.update).not.toHaveBeenCalled()
  })
  it('un rôle de 2ᵉ ligne écrit ces champs', async () => {
    m.load.mockResolvedValue({ ...charge('RSSI'), incident: { ...charge('RSSI').incident, declarantId: 'u0' } })
    const res = await patch({ doraInitialeSoumiseLe: '2026-12-02T10:00:00.000Z', montantBrut: 1200, taxonomieCode: 'CYBER', attributs: { regimes: ['NIS2'] } })
    expect(res!.status).toBe(200)
    expect(m.update.mock.calls[0][0].data).toMatchObject({ montantBrut: 1200, taxonomieCode: 'CYBER', attributs: { significatif: true, regimes: ['NIS2'] } })
  })
  it('un déclarant qui est aussi de 2ᵉ ligne n’est pas restreint', async () => {
    m.load.mockResolvedValue(charge('RISK_MANAGER'))
    expect((await patch({ montantBrut: 50 }))!.status).toBe(200)
  })
})

describe('K2 — régimes conservés côté serveur', () => {
  it('un PATCH de qualification sans `regimes` ne les efface pas', async () => {
    m.load.mockResolvedValue({ ...charge('RSSI'), incident: { ...charge('RSSI').incident, declarantId: 'u0' } })
    const res = await patch({ taxonomieCode: 'CYBER', statut: 'QUALIFIE', attributs: { significatif: true, donneesPersonnelles: false, contractuel: false } })
    expect(res!.status).toBe(200)
    expect(m.update.mock.calls[0][0].data.attributs).toEqual({ significatif: true, regimes: ['RGPD_33'] })
  })
})
