/**
 * Risques proposés par la qualification (/api/analyses/[id]/qualification-risks).
 * GET : propositions traduites + état (déjà créé). POST : sélection ∪ imposés,
 * idempotent par règle, atomique ; EBIOS RM → atelier 5 (400) ; gel (403) ;
 * droit d'édition (403) ; hors périmètre (404).
 */
import { beforeEach, describe, it, expect, vi } from 'vitest'

vi.mock('next-auth', () => ({ getServerSession: vi.fn(async () => ({ user: { id: 'u1', role: 'ANALYSTE' } })) }))
vi.mock('@/lib/auth', () => ({ authOptions: {} }))

const analyseFindFirst = vi.fn()
const createMany = vi.fn(async (..._a: unknown[]) => ({ count: 0 }))
vi.mock('@/lib/prisma', () => ({
  prisma: {
    analyse: { findFirst: (...a: unknown[]) => analyseFindFirst(...a) },
    $transaction: async (fn: (tx: unknown) => unknown) => fn({ risque: { createMany: (...a: unknown[]) => createMany(...a) } }),
  },
}))
const effRole = { value: 'ANALYSTE' as string | null }
vi.mock('@/lib/org-context.server', () => ({
  analyseAccessWhere: vi.fn(async () => ({})),
  getEffectiveRoleForOrg: vi.fn(async () => effRole.value),
}))
const gel = { value: false }
const RULES = [
  { id: 'cyber-personal-data', when: { questionId: 'donneesPersonnelles', equals: true }, risk: { category: 'CYBER', title: '', titleKey: 'personalData', gravity: 4, likelihood: 2, strategy: 'REDUIRE' } },
  { id: 'fraude', mandatory: true, when: { questionId: 'donneesPersonnelles', equals: true }, risk: { category: 'FRAUD', title: 'Fraude au président', gravity: 3, likelihood: 2, strategy: 'REDUIRE' } },
  { id: 'expo', when: { questionId: 'expositionInternet', equals: true }, risk: { category: 'CYBER', title: 'Exposition', gravity: 3, likelihood: 3, strategy: 'REDUIRE' } },
]
vi.mock('@/lib/org-config.server', () => ({
  getOrgConfig: vi.fn(async () => ({ gelApresAcceptationActive: gel.value, qualificationQuestionnaire: { overrides: {}, custom: [], riskRules: RULES } })),
}))
const auditLog = vi.fn()
vi.mock('@/lib/logger', () => ({ auditLog: (...a: unknown[]) => auditLog(...a), getClientIp: vi.fn(() => '') }))
vi.mock('@/lib/i18n', () => ({
  getServerLocale: vi.fn(async () => 'fr'),
  getServerT: vi.fn(async () => ({ qualification: { riskCatalog: { personalData: { title: 'Atteinte aux données personnelles', description: 'Divulgation…' } } } })),
}))

import { getServerSession } from 'next-auth'
import { GET, POST } from '@/app/api/analyses/[id]/qualification-risks/route'

const ISO = {
  id: 'an1', userId: 'u1', organizationId: 'orgA', methode: 'ISO_27005', deletedAt: null,
  risquesResiduelsStatut: 'EN_ATTENTE', accesUtilisateurs: [],
  qualification: { donneesPersonnelles: true, expositionInternet: true }, risques: [] as { nom: string; qualificationRuleId: string | null }[],
}
const req = (body?: unknown) => ({ json: async () => body ?? {} }) as never
const P = { params: Promise.resolve({ id: 'an1' }) }

beforeEach(() => {
  vi.clearAllMocks()
  effRole.value = 'ANALYSTE'; gel.value = false
  analyseFindFirst.mockResolvedValue({ ...ISO, risques: [] })
  createMany.mockImplementation(async (arg: unknown) => ({ count: (arg as { data: unknown[] }).data.length }))
})

describe('GET qualification-risks', () => {
  it('renvoie les propositions traduites, le caractère imposé et l’état « déjà créé »', async () => {
    analyseFindFirst.mockResolvedValue({ ...ISO, risques: [{ nom: 'Risque existant', qualificationRuleId: 'expo' }] })
    const res = await GET(req(), P)
    const body = await res.json()
    expect(body.channel).toBe('DIRECT')
    expect(body.proposals.map((p: { id: string; title: string; mandatory: boolean; alreadyCreated: boolean }) => [p.id, p.title, p.mandatory, p.alreadyCreated])).toEqual([
      ['cyber-personal-data', 'Atteinte aux données personnelles', false, false],
      ['fraude', 'Fraude au président', true, false],
      ['expo', 'Exposition', false, true],
    ])
  })

  it('404 hors périmètre', async () => {
    analyseFindFirst.mockResolvedValue(null)
    expect((await GET(req(), P)).status).toBe(404)
  })
})

describe('POST qualification-risks', () => {
  it('crée la sélection + les risques imposés, avec la règle d’origine, sans doublon', async () => {
    analyseFindFirst.mockResolvedValue({ ...ISO, risques: [{ nom: 'Risque existant', qualificationRuleId: 'expo' }] })
    const res = await POST(req({ ruleIds: ['cyber-personal-data', 'expo'] }), P)
    expect(res.status).toBe(201)
    const data = (createMany.mock.calls[0][0] as { data: Record<string, unknown>[]; skipDuplicates: boolean })
    expect(data.skipDuplicates).toBe(true)
    expect(data.data.map(d => [d.qualificationRuleId, d.nom, d.niveauRisque])).toEqual([
      ['cyber-personal-data', 'Atteinte aux données personnelles', 8],
      ['fraude', 'Fraude au président', 6],
    ])
    const body = await res.json()
    expect(body.created).toBe(2)
    expect(body.skipped).toEqual([{ id: 'expo', reason: 'ALREADY_CREATED' }])
    expect(auditLog).toHaveBeenCalledTimes(1)
  })

  it('un risque imposé est créé même s’il n’est pas sélectionné', async () => {
    await POST(req({ ruleIds: [] }), P)
    expect((createMany.mock.calls[0][0] as { data: { qualificationRuleId: string }[] }).data.map(d => d.qualificationRuleId)).toEqual(['fraude'])
  })

  it('EBIOS RM : refus explicite (les risques se proposent en atelier 5)', async () => {
    analyseFindFirst.mockResolvedValue({ ...ISO, methode: 'EBIOS_RM' })
    const res = await POST(req({ ruleIds: ['cyber-personal-data'] }), P)
    expect(res.status).toBe(400)
    expect((await res.json()).error).toBe('ebios_via_atelier5')
    expect(createMany).not.toHaveBeenCalled()
  })

  it('analyse gelée : 403 et aucune création', async () => {
    gel.value = true
    analyseFindFirst.mockResolvedValue({ ...ISO, risquesResiduelsStatut: 'ACCEPTES' })
    expect((await POST(req({ ruleIds: ['expo'] }), P)).status).toBe(403)
    expect(createMany).not.toHaveBeenCalled()
  })

  it('sans droit d’édition : 403', async () => {
    effRole.value = 'LECTEUR'
    analyseFindFirst.mockResolvedValue({ ...ISO, userId: 'autre' })
    expect((await POST(req({ ruleIds: ['expo'] }), P)).status).toBe(403)
    expect(createMany).not.toHaveBeenCalled()
  })
})

// KO-R1 (rejeu v2 2026-12-16) : l'import des risques de qualification contournait le gel d'une analyse approuvée.
// Même règle que les autres écritures de contenu (verrouStatut) : SOUMIS → 403 ANALYSE_SOUMISE ; APPROUVE, ou
// TERMINE / ARCHIVE issue d'une approbation → 403 ANALYSE_APPROUVEE ; l'ADMIN d'instance reste exempté (approuvée).
describe('POST qualification-risks — statut figé (KO-R1)', () => {
  const P360 = { ...ISO, methode: 'PROJET_360', qualification: { donneesPersonnelles: true, expositionInternet: true } }
  for (const statut of ['APPROUVE', 'TERMINE', 'ARCHIVE']) {
    it(`${statut} approuvée (projet 360) : 403 ANALYSE_APPROUVEE, aucun risque créé`, async () => {
      analyseFindFirst.mockResolvedValue({ ...P360, statut, approuveLe: new Date('2026-12-15'), risques: [] })
      const res = await POST(req({ ruleIds: ['cyber-personal-data', 'expo'] }), P)
      expect(res.status).toBe(403)
      expect((await res.json()).error).toBe('ANALYSE_APPROUVEE')
      expect(createMany).not.toHaveBeenCalled()
      expect(auditLog).not.toHaveBeenCalled()
    })
  }
  it('SOUMIS : 403 ANALYSE_SOUMISE, aucun risque créé', async () => {
    analyseFindFirst.mockResolvedValue({ ...ISO, statut: 'SOUMIS', approuveLe: null, risques: [] })
    const res = await POST(req({ ruleIds: ['expo'] }), P)
    expect(res.status).toBe(403)
    expect((await res.json()).error).toBe('ANALYSE_SOUMISE')
    expect(createMany).not.toHaveBeenCalled()
  })
  it('TERMINE jamais approuvée (données antérieures) : création permise', async () => {
    analyseFindFirst.mockResolvedValue({ ...ISO, statut: 'TERMINE', approuveLe: null, risques: [] })
    expect((await POST(req({ ruleIds: ['expo'] }), P)).status).toBe(201)
  })
  it('ADMIN d\'instance : exempté sur une analyse approuvée (règle de la route d\'atelier)', async () => {
    vi.mocked(getServerSession).mockResolvedValueOnce({ user: { id: 'adm', role: 'ADMIN' } } as never)
    effRole.value = 'ADMIN'
    analyseFindFirst.mockResolvedValue({ ...ISO, statut: 'TERMINE', approuveLe: new Date('2026-12-15'), risques: [] })
    expect((await POST(req({ ruleIds: ['expo'] }), P)).status).toBe(201)
  })
  it('GET (lecture) reste permis sur une analyse approuvée', async () => {
    analyseFindFirst.mockResolvedValue({ ...ISO, statut: 'ARCHIVE', approuveLe: new Date('2026-12-15'), risques: [] })
    expect((await GET(req(), P)).status).toBe(200)
  })
})

// Pack postal L4.1 : saisie directe d'un secteur → jusqu'à 5 suggestions sectorielles décochées après la qualification.
describe('qualification-risks — suggestions sectorielles', () => {
  it('ISO 27005 du secteur postal : suggestions « secteur: » décochées, jamais créées sans sélection', async () => {
    analyseFindFirst.mockResolvedValue({ ...ISO, secteur: 'Services postaux et d’expédition', sousSecteurs: ['postal-colis'], patternsArchi: [] })
    const g = await (await GET(new Request('http://x') as never, { params: Promise.resolve({ id: 'an1' }) })).json()
    const sect = g.proposals.filter((p: { id: string }) => p.id.startsWith('secteur:'))
    expect(sect.length).toBeGreaterThan(0)
    expect(sect.length).toBeLessThanOrEqual(5)
    expect(sect.every((p: { preselected: boolean; mandatory: boolean }) => p.preselected === false && !p.mandatory)).toBe(true)
    createMany.mockClear()
    await POST(new Request('http://x', { method: 'POST', body: JSON.stringify({ ruleIds: [] }) }) as never, { params: Promise.resolve({ id: 'an1' }) })
    const created = (createMany.mock.calls[0]?.[0] as { data: { qualificationRuleId: string }[] } | undefined)?.data ?? []
    expect(created.some(r => r.qualificationRuleId.startsWith('secteur:'))).toBe(false)
  })
  it('EBIOS RM (atelier 5) : aucune suggestion sectorielle ici', async () => {
    analyseFindFirst.mockResolvedValue({ ...ISO, methode: 'EBIOS_RM', secteur: 'Services postaux et d’expédition', sousSecteurs: ['postal-colis'] })
    const g = await (await GET(new Request('http://x') as never, { params: Promise.resolve({ id: 'an1' }) })).json()
    expect(g.proposals.some((p: { id: string }) => p.id.startsWith('secteur:'))).toBe(false)
  })
})

