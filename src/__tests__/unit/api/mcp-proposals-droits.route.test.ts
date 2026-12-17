/**
 * File des propositions MCP (GET /api/mcp-proposals) filtrée selon les droits du relecteur
 * sur la ressource cible (MCP-4) — même règle que l'acceptation :
 *  - risque / mesure / import → analyse visible ET éditable (rôle effectif, accès granulaire) ;
 *  - plan d'action, PSSI, conformité, projet 360, nouvelle analyse → rôle de l'organisation.
 */
import { beforeEach, describe, it, expect, vi } from 'vitest'

vi.mock('next-auth', () => ({ getServerSession: vi.fn(async () => ({ user: { id: 'u1', role: 'ANALYSTE' } })) }))
vi.mock('@/lib/auth', () => ({ authOptions: {} }))

const proposalFindMany = vi.fn()
const analyseFindMany = vi.fn()
const proposalUpdateMany = vi.fn(async (..._a: unknown[]) => ({ count: 0 }))
vi.mock('@/lib/prisma', () => ({
  prisma: {
    mcpProposal: { findMany: (...a: unknown[]) => proposalFindMany(...a), updateMany: (...a: unknown[]) => proposalUpdateMany(...a) },
    analyse: { findMany: (...a: unknown[]) => analyseFindMany(...a) },
    organization: { findUnique: vi.fn(async () => ({ nom: 'Org A' })) },
  },
}))
const role = { value: 'ANALYSTE' }
vi.mock('@/lib/org-context.server', () => ({
  getAnalyseScope: vi.fn(async () => ({ role: role.value, activeOrgId: 'orgA', scope: {}, memberships: [] })),
  roleSurRessource: vi.fn(async () => role.value),
  getAccessibleOrgIds: vi.fn(async () => ({ all: false, ids: ['orgA'] })),
}))
vi.mock('@/lib/org-config.server', () => ({ optionsStructure: vi.fn(async () => ({ petiteStructure: false })) }))

import { GET } from '@/app/api/mcp-proposals/route'

const row = (id: string, type: string, targetType: string, targetId: string) => ({ id, type, targetType, targetId, payload: {}, createdAt: new Date(0), apiKeyId: null })
const ids = async () => ((await (await GET(new Request('http://x/api/mcp-proposals'))).json()) as { proposals: { id: string }[] }).proposals.map(p => p.id).sort()

beforeEach(() => {
  vi.clearAllMocks()
  role.value = 'ANALYSTE'
  proposalFindMany.mockResolvedValue([
    row('r-own', 'risk', 'ANALYSE', 'an-own'),
    row('r-other', 'measure', 'ANALYSE', 'an-other'),
    row('r-shared', 'analysis_import', 'ANALYSE', 'an-shared'),
    row('pa', 'plan_action', 'RISQUE', 'ri1'),
    row('pssi', 'pssi', 'ORGANISATION', 'orgA'),
    row('p360', 'projet360', 'ORGANISATION', 'orgA'),
  ])
  analyseFindMany.mockResolvedValue([
    { id: 'an-own', nom: 'Mienne', organizationId: 'orgA', userId: 'u1', accesUtilisateurs: [] },
    { id: 'an-other', nom: 'Autre', organizationId: 'orgA', userId: 'u2', accesUtilisateurs: [] },
    { id: 'an-shared', nom: 'Partagée', organizationId: 'orgA', userId: 'u2', accesUtilisateurs: [{ userId: 'u1', permission: 'EDITION' }] },
  ])
})

describe('GET /api/mcp-proposals — file filtrée par droits', () => {
  it('ANALYSTE : ses analyses et celles partagées en édition, projet 360 ; ni plan d’action ni PSSI', async () => {
    expect(await ids()).toEqual(['p360', 'r-own', 'r-shared'])
  })
  it('LECTEUR : seulement l’analyse partagée avec lui en édition (accès granulaire, comme l’acceptation)', async () => {
    role.value = 'LECTEUR'
    expect(await ids()).toEqual(['r-shared'])
  })
  it('ADMIN : tout', async () => {
    role.value = 'ADMIN'
    expect(await ids()).toEqual(['p360', 'pa', 'pssi', 'r-other', 'r-own', 'r-shared'])
  })
  it('analyse hors périmètre ou en corbeille (non chargée) → proposition masquée, même pour un ADMIN', async () => {
    role.value = 'ADMIN'
    analyseFindMany.mockResolvedValue([{ id: 'an-own', nom: 'Mienne', organizationId: 'orgA', userId: 'u1', accesUtilisateurs: [] }])
    expect(await ids()).toEqual(['p360', 'pa', 'pssi', 'r-own'])
    expect(analyseFindMany.mock.calls[0][0]).toMatchObject({ where: { organizationId: 'orgA', deletedAt: null } })
  })
})

describe('GET /api/mcp-proposals — file jamais vidée par le filtre de droits', () => {
  it('types ancrés à l’organisation filtrés DANS la requête (types non validables jamais chargés)', async () => {
    await ids()
    const where = (proposalFindMany.mock.calls[0][0] as { where: { organizationId: string; AND: [{ statut: string }, { OR: unknown[] }] } }).where
    expect(where.organizationId).toBe('orgA')
    expect(where.AND[0].statut).toBe('EN_ATTENTE')
    expect(where.AND[1].OR).toEqual([
      { type: { in: ['projet360', 'analysis_create'] } },
      { type: { in: ['risk', 'measure', 'analysis_import'] }, targetType: 'ANALYSE' },
    ])
  })
  it('lot entier non visible (analyses non éditables) → lot suivant lu, jusqu’à trouver des propositions visibles', async () => {
    const invisibles = Array.from({ length: 200 }, (_, i) => row(`x${i}`, 'risk', 'ANALYSE', 'an-other'))
    proposalFindMany.mockReset()
    proposalFindMany.mockResolvedValueOnce(invisibles).mockResolvedValueOnce([row('r-own', 'risk', 'ANALYSE', 'an-own')])
    expect(await ids()).toEqual(['r-own'])
    expect(proposalFindMany).toHaveBeenCalledTimes(2)
    expect(proposalFindMany.mock.calls[1][0]).toMatchObject({ cursor: { id: 'x199' }, skip: 1 })
  })
  it('réservations EN_COURS échues de l’organisation libérées avant lecture (réapparaissent dans la file)', async () => {
    await ids()
    expect(proposalUpdateMany.mock.calls[0][0]).toMatchObject({ where: { organizationId: 'orgA', statut: 'EN_COURS' }, data: { statut: 'EN_ATTENTE' } })
  })
})

describe('GET /api/mcp-proposals — valideur lecteur (A6) : propositions qu’il peut seulement REJETER', () => {
  type P = { id: string; peutAccepter: boolean }
  const liste = async () => ((await (await GET(new Request('http://x/api/mcp-proposals'))).json()) as { proposals: P[] }).proposals
  beforeEach(() => {
    proposalFindMany.mockResolvedValue([
      row('r-soumise', 'risk', 'ANALYSE', 'an-soumise'),
      row('r-encours', 'measure', 'ANALYSE', 'an-encours'),
      row('r-own', 'risk', 'ANALYSE', 'an-own'),
    ])
    analyseFindMany.mockResolvedValue([
      { id: 'an-soumise', nom: 'Soumise', organizationId: 'orgA', userId: 'u2', statut: 'SOUMIS', accesUtilisateurs: [] },
      { id: 'an-encours', nom: 'Brouillon', organizationId: 'orgA', userId: 'u2', statut: 'EN_COURS', accesUtilisateurs: [] },
      { id: 'an-own', nom: 'Partagée en édition', organizationId: 'orgA', userId: 'u2', statut: 'EN_COURS', accesUtilisateurs: [{ userId: 'u1', permission: 'EDITION' }] },
    ])
  })
  for (const r of ['RISK_MANAGER', 'RSSI']) {
    it(`${r} : analyse publiée lisible → listée avec peutAccepter=false ; brouillon d’autrui masqué ; celle partagée en édition acceptable`, async () => {
      role.value = r
      const ps = await liste()
      expect(ps.map(p => p.id).sort()).toEqual(['r-own', 'r-soumise'])
      expect(ps.find(p => p.id === 'r-soumise')?.peutAccepter).toBe(false)
      expect(ps.find(p => p.id === 'r-own')?.peutAccepter).toBe(true)
    })
  }
  it('AUDITEUR (lecteur non valideur) : rien de ce qu’il ne peut pas éditer', async () => {
    role.value = 'AUDITEUR'
    expect((await liste()).map(p => p.id)).toEqual(['r-own'])
  })
  it('ADMIN : peutAccepter=true (édition)', async () => {
    role.value = 'ADMIN'
    expect((await liste()).every(p => p.peutAccepter)).toBe(true)
  })
  it('lecture de l’analyse bornée à l’organisation active, statut chargé', async () => {
    role.value = 'RISK_MANAGER'
    await liste()
    expect(analyseFindMany.mock.calls[0][0]).toMatchObject({ where: { organizationId: 'orgA', deletedAt: null }, select: { statut: true } })
  })
})
