// Lot G5a : GET /api/actions?mine=1 — « Mes actions » (filtre serveur sur l'utilisateur de la session) et demandes de
// validation qui lui reviennent, dans l'organisation courante uniquement.
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { NextRequest } from 'next/server'

const h = vi.hoisted(() => ({
  gather: vi.fn(),
  scope: vi.fn(),
  peutTrancher: vi.fn(),
  etatsCiblesQualite: vi.fn(async (_t: string, ids: string[]) => new Map(ids.map(id => [id, { quatreYeuxRequis: true, dejaComptes: id === 'cDeja' ? ['u1'] : [] }]))),
  correspondance: 'NOM_OU_EMAIL',
  demandes: [] as Record<string, unknown>[],
  prisma: {
    entite: { findMany: vi.fn(async () => []) },
    user: { findUnique: vi.fn(async () => ({ name: 'Jean Dupont', email: 'jean.dupont@exemple.fr' })) },
    demandeValidation: { findMany: vi.fn() },
    risque: { findMany: vi.fn(async () => []) },
    analyse: { findMany: vi.fn(async () => []) },
  },
}))
vi.mock('@/lib/prisma', () => ({ prisma: h.prisma }))
vi.mock('next-auth', () => ({ getServerSession: vi.fn(async () => ({ user: { id: 'u1', role: 'RISK_MANAGER' } })) }))
vi.mock('@/lib/auth', () => ({ authOptions: {} }))
vi.mock('@/lib/org-context.server', () => ({ getAnalyseScope: h.scope, roleSurRessource: vi.fn(async () => 'RISK_MANAGER') }))
vi.mock('@/lib/org-config.server', () => ({ getOrgConfig: vi.fn(async () => ({ incidentsActive: true, controlePermanentActive: false, auditInterneActive: false, registreRisquesActive: true, conformiteActive: false, strategieActive: false, optionsGolden: { mesActions: { correspondance: h.correspondance } } })) }))
vi.mock('@/lib/action-items.server', () => ({ gatherActionItems: h.gather, axesStrategiquesActifs: vi.fn(async () => []) }))
vi.mock('@/lib/double-validation.server', () => ({ peutTrancher: h.peutTrancher, etatsCiblesQualite: h.etatsCiblesQualite }))

import { GET } from '@/app/api/actions/route'

const item = (id: string, porteur: string | null, o: Record<string, unknown> = {}) => ({ id, source: 'PLAN_ACTION', origine: 'orpheline', sourceId: id, titre: `Action ${id}`, description: null, porteur, entite: null, entiteId: null, echeance: null, statut: 'A_FAIRE', priorite: 'MAJEUR', lien: null, riskItemId: null, ...o })
const appel = (q = '') => GET(new NextRequest(`http://localhost/api/actions${q}`))
const base = { statut: 'EN_ATTENTE', libelle: 'Valider', createdAt: new Date('2026-11-01'), payload: {}, valideurId: null, demandeurId: 'u9', organizationId: 'o1', cibleId: 'c' }

beforeEach(() => {
  vi.clearAllMocks()
  h.correspondance = 'NOM_OU_EMAIL'
  h.scope.mockResolvedValue({ activeOrgId: 'o1', role: 'RISK_MANAGER', scope: { visibleOrgIds: ['o1', 'o2'], isSuperAdmin: false } })
  h.gather.mockResolvedValue([
    item('a', 'Jean Dupont', { echeance: new Date('2020-01-01') }),
    item('b', 'Jean'),
    item('c', 'jean.dupont@exemple.fr'),
    item('d', 'Marie Martin'),
    item('e', null),
  ])
  h.demandes = [
    { ...base, id: 'd1', type: 'SUPPRESSION_CONTRAT_TIC' }, // non désignée, droit de trancher
    { ...base, id: 'd2', type: 'ACCEPTATION_RISQUE_REGISTRE', valideurId: 'u1' }, // désignée
    { ...base, id: 'd3', type: 'SUPPRESSION_CONTRAT_TIC', demandeurId: 'u1' }, // demandeur : exclue
    { ...base, id: 'd4', type: 'SUPPRESSION_CONTRAT_TIC', valideurId: 'u3' }, // désignée à un autre
    { ...base, id: 'd5', type: 'SUPPRESSION_CONTRAT_TIC', organizationId: 'o2' }, // autre organisation : jamais
    { ...base, id: 'd6', type: 'ACCEPTATION_RISQUES_ANALYSE' }, // pas le droit
    { ...base, id: 'd7', type: 'ACCEPTATION_RISQUES_ANALYSE', valideurId: 'u1' }, // désignée mais pas le droit : exclue
  ]
  h.prisma.demandeValidation.findMany.mockImplementation(async () => h.demandes)
  h.peutTrancher.mockImplementation(async (d: { type: string }) => d.type !== 'ACCEPTATION_RISQUES_ANALYSE')
})

describe('GET /api/actions?mine=1', () => {
  it('sans mine : comportement inchangé, aucune demande de validation lue', async () => {
    const j = await (await appel('?page=1')).json()
    expect(j.pagination.total).toBe(5)
    expect(j.validations).toBeUndefined()
    expect(h.prisma.demandeValidation.findMany).not.toHaveBeenCalled()
  })

  it('filtre serveur avant pagination : nom complet ou e-mail, jamais un prénom seul ; totaux cohérents', async () => {
    const j = await (await appel('?page=1&taille=25&mine=1')).json()
    expect(j.items.map((i: { id: string }) => i.id).sort()).toEqual(['a', 'c'])
    expect(j.pagination.total).toBe(2)
    expect(j.synthese).toMatchObject({ total: 2, enRetard: 1 })
    expect(h.prisma.user.findUnique).toHaveBeenCalledWith(expect.objectContaining({ where: { id: 'u1' } }))
  })

  it('option EMAIL_SEUL de l’organisation : seule l’adresse complète compte', async () => {
    h.correspondance = 'EMAIL_SEUL'
    const j = await (await appel('?page=1&mine=1')).json()
    expect(j.items.map((i: { id: string }) => i.id)).toEqual(['c'])
  })

  it('correspondance de l’organisation transmise à gatherActionItems (actions du porteur hors périmètre lisible)', async () => {
    h.correspondance = 'EMAIL_SEUL'
    await appel('?mine=1')
    expect(h.gather.mock.calls[0][2]).toMatchObject({ userId: 'u1', correspondance: 'EMAIL_SEUL' })
  })

  it('validations : désignées à l’utilisateur ou non désignées qu’il peut trancher ; demandeur exclu ; lien vers /validations', async () => {
    const j = await (await appel('?page=1&mine=1')).json()
    expect(j.validations.map((v: { id: string }) => v.id)).toEqual(['d1', 'd2'])
    expect(j.validations[0]).toMatchObject({ type: 'SUPPRESSION_CONTRAT_TIC', libelle: 'Valider', lien: '/validations' })
    expect(j.validations[0].createdAt).toBe('2026-11-01T00:00:00.000Z')
  })

  it('IDOR : requête bornée à l’organisation courante, et une demande d’une autre organisation n’est jamais renvoyée', async () => {
    const j = await (await appel('?mine=1')).json()
    const where = h.prisma.demandeValidation.findMany.mock.calls[0][0].where
    expect(where).toMatchObject({ organizationId: { in: ['o1'] }, statut: 'EN_ATTENTE', demandeurId: { not: 'u1' } })
    expect(j.validations.some((v: { id: string }) => v.id === 'd5')).toBe(false)
    // Sans pagination : { items, validations }.
    expect(Object.keys(j).sort()).toEqual(['items', 'validations'])
  })

  it('lecture par lots : plus de 100 demandes non tranchables puis une tranchable → retenue ; borne dure de lecture', async () => {
    const bloquees = Array.from({ length: 150 }, (_, i) => ({ ...base, id: `x${String(i).padStart(3, '0')}`, type: 'ACCEPTATION_RISQUES_ANALYSE' }))
    h.demandes = [...bloquees, { ...base, id: 'ok', type: 'SUPPRESSION_CONTRAT_TIC' }]
    h.prisma.demandeValidation.findMany.mockImplementation(async (args: { take: number; skip?: number; cursor?: { id: string } }) => {
      const debut = args.cursor ? h.demandes.findIndex(d => d.id === args.cursor!.id) + (args.skip ?? 0) : 0
      return h.demandes.slice(debut, debut + args.take)
    })
    const j = await (await appel('?mine=1')).json()
    expect(j.validations.map((v: { id: string }) => v.id)).toEqual(['ok'])
    expect(h.prisma.demandeValidation.findMany.mock.calls.length).toBeGreaterThan(1)
    for (const [a] of h.prisma.demandeValidation.findMany.mock.calls) expect(a.take).toBeLessThanOrEqual(100)
  })

  it('IDOR : seules les actions de l’organisation courante sont agrégées', async () => {
    await appel('?page=1&mine=1')
    expect(h.gather).toHaveBeenCalledTimes(1)
    expect(h.gather.mock.calls[0][0]).toBe('o1')
  })

  it('utilisateur sans organisation accessible : 400, rien n’est lu', async () => {
    h.scope.mockResolvedValue({ activeOrgId: null, role: 'LECTEUR', scope: { visibleOrgIds: [], isSuperAdmin: false } })
    const r = await appel('?page=1&mine=1')
    expect(r.status).toBe(400)
    expect(h.gather).not.toHaveBeenCalled()
    expect(h.prisma.demandeValidation.findMany).not.toHaveBeenCalled()
  })

  it('demande qualité sur une analyse invisible : masquée (même règle que la page Validations)', async () => {
    h.demandes = [{ ...base, id: 'q1', type: 'VALIDATION_4_YEUX', cibleId: 'aCachee', payload: { cibleType: 'ANALYSE', etape: 1 } }]
    h.prisma.analyse.findMany.mockResolvedValueOnce([{ id: 'aCachee', organizationId: 'o1', userId: 'u2', statut: 'EN_COURS', deletedAt: null, accesUtilisateurs: [] }] as never)
    const { roleSurRessource } = await import('@/lib/org-context.server')
    vi.mocked(roleSurRessource).mockResolvedValueOnce('LECTEUR')
    const j = await (await appel('?mine=1')).json()
    expect(j.validations).toEqual([])
  })
})

describe('GET /api/actions?mine=1 — recette 2026-12-16 D-6', () => {
  it('étape 2 d’une validation qualité : le valideur de l’étape 1 ne la voit pas « à faire »', async () => {
    h.demandes = [
      { ...base, id: 'q1', type: 'VALIDATION_4_YEUX', cibleId: 'cDeja', payload: { cibleType: 'INCIDENT', etape: 2 } },
      { ...base, id: 'q2', type: 'VALIDATION_4_YEUX', cibleId: 'cAutre', payload: { cibleType: 'INCIDENT', etape: 2 } },
    ]
    const j = await (await appel('?mine=1')).json()
    expect(j.validations.map((v: { id: string }) => v.id)).toEqual(['q2'])
  })
})
