/**
 * Saisie directe des risques (/api/analyses/[id]/risques**).
 * Gardes : méthode à saisie directe (sinon 400), édition de l'analyse (rôle
 * effectif, F01 → 403), isolation (analyse/risque introuvable → 404), gel (403).
 * Le niveau est recalculé G×V côté serveur.
 */
import { beforeEach, describe, it, expect, vi } from 'vitest'

const sessionRole = { value: 'ADMIN' }
vi.mock('next-auth', () => ({ getServerSession: vi.fn(async () => ({ user: { id: 'reviewer', role: sessionRole.value } })) }))
vi.mock('@/lib/auth', () => ({ authOptions: {} }))

const analyseFindFirst = vi.fn()
const risqueCreate = vi.fn(async (..._a: unknown[]) => ({ id: 'r-new' }))
const risqueFindMany = vi.fn<(...args: unknown[]) => Promise<unknown[]>>(async () => [])
const mesureFindMany = vi.fn<(...args: unknown[]) => Promise<unknown[]>>(async () => [])
const planActionFindMany = vi.fn<(...args: unknown[]) => Promise<unknown[]>>(async () => [])
const risqueFindFirst = vi.fn()
const risqueUpdate = vi.fn(async (..._a: unknown[]) => ({ id: 'r1' }))
const risqueDelete = vi.fn(async (..._a: unknown[]) => ({}))
const argOf = (fn: { mock: { calls: unknown[][] } }, i = 0) => fn.mock.calls[i][0] as { where?: unknown; data: Record<string, unknown> }
vi.mock('@/lib/prisma', () => ({
  prisma: {
    analyse: { findFirst: (...a: unknown[]) => analyseFindFirst(...a) },
    risque: {
      create: (...a: unknown[]) => risqueCreate(...a),
      findFirst: (...a: unknown[]) => risqueFindFirst(...a),
      findMany: () => risqueFindMany(),
      update: (...a: unknown[]) => risqueUpdate(...a),
      // Écriture conditionnée au statut qualité (G2d) relayée vers risqueUpdate pour garder les assertions sur `data`.
      updateMany: async (...a: unknown[]) => { await risqueUpdate(...a); return { count: 1 } },
      delete: (...a: unknown[]) => risqueDelete(...a),
    },
    mesure: { findMany: () => mesureFindMany() },
    planAction: { findMany: () => planActionFindMany() },
  },
}))
const effRole = { value: 'ADMIN' as string | null }
vi.mock('@/lib/org-context.server', () => ({
  analyseAccessWhere: vi.fn(async () => ({})),
  getEffectiveRoleForOrg: vi.fn(async () => effRole.value),
}))
const orgCfg = { value: {} as Record<string, unknown> }
vi.mock('@/lib/org-config.server', () => ({ getOrgConfig: vi.fn(async () => ({ gelApresAcceptationActive: false, ...orgCfg.value })) }))
vi.mock('@/lib/logger', () => ({ auditLog: vi.fn(), getClientIp: vi.fn(() => '') }))
const nbNiveaux = { value: 4 }
vi.mock('@/lib/configuration-server', () => ({ getEffectiveScaleConfig: vi.fn(async () => ({ nbNiveaux: nbNiveaux.value })) }))

import { GET, POST } from '@/app/api/analyses/[id]/risques/route'
import { PATCH, DELETE } from '@/app/api/analyses/[id]/risques/[riskId]/route'

const ISO = { id: 'an1', userId: 'owner', organizationId: 'orgA', methode: 'ISO_31000', deletedAt: null, risquesResiduelsStatut: 'EN_ATTENTE', accesUtilisateurs: [] }
const req = (body: unknown) => ({ json: async () => body }) as never
const P = { params: Promise.resolve({ id: 'an1' }) }
const PI = { params: Promise.resolve({ id: 'an1', riskId: 'r1' }) }

beforeEach(() => {
  vi.clearAllMocks()
  sessionRole.value = 'ADMIN'; effRole.value = 'ADMIN'; nbNiveaux.value = 4; orgCfg.value = {}
  analyseFindFirst.mockResolvedValue({ ...ISO })
  risqueFindFirst.mockResolvedValue({ id: 'r1', gravite: 2, vraisemblance: 2 })
  risqueFindMany.mockResolvedValue([])
  mesureFindMany.mockResolvedValue([])
  planActionFindMany.mockResolvedValue([])
})

describe('GET /risques (compteurs de traitement)', () => {
  it('annote chaque risque avec ses mesures existantes et ses plans d’action', async () => {
    risqueFindMany.mockResolvedValue([{ id: 'r1', nom: 'VPN', gravite: 3, vraisemblance: 2, niveauRisque: 6, strategie: 'REDUIRE' }])
    mesureFindMany.mockResolvedValue([{ risqueId: 'r1' }, { risqueId: 'r1' }])
    planActionFindMany.mockResolvedValue([
      { id: 'pa1', liens: [{ type: 'RISQUE_ANALYSE', targetId: 'r1', ref: 'an1' }], ajustements: [] },
    ])

    const res = await GET({} as never, P)
    expect(res.status).toBe(200)
    await expect(res.json()).resolves.toEqual({ risques: [{ id: 'r1', nom: 'VPN', gravite: 3, vraisemblance: 2, niveauRisque: 6, strategie: 'REDUIRE', mesuresCount: 2, plansCount: 1 }] })
  })
})

describe('POST /risques (création directe)', () => {
  it('méthode à saisie directe + éditeur → 201, niveau recalculé G×V', async () => {
    const res = await POST(req({ nom: 'Panne SI', gravite: 4, vraisemblance: 3, niveauRisque: 1 }), P)
    expect(res.status).toBe(201)
    expect(argOf(risqueCreate).data).toMatchObject({ analyseId: 'an1', nom: 'Panne SI', gravite: 4, vraisemblance: 3, niveauRisque: 12 })
  })

  it('méthode EBIOS RM (risques dérivés) → 400, aucune création', async () => {
    analyseFindFirst.mockResolvedValue({ ...ISO, methode: 'EBIOS_RM' })
    const res = await POST(req({ nom: 'X' }), P)
    expect(res.status).toBe(400)
    expect(risqueCreate).not.toHaveBeenCalled()
  })

  it('non-éditeur (LECTEUR effectif) → 403', async () => {
    effRole.value = 'LECTEUR'
    const res = await POST(req({ nom: 'X' }), P)
    expect(res.status).toBe(403)
    expect(risqueCreate).not.toHaveBeenCalled()
  })

  it('analyse hors périmètre → 404', async () => {
    analyseFindFirst.mockResolvedValue(null)
    const res = await POST(req({ nom: 'X' }), P)
    expect(res.status).toBe(404)
  })

  it('intitulé vide → 400', async () => {
    const res = await POST(req({ nom: '   ' }), P)
    expect(res.status).toBe(400)
    expect(risqueCreate).not.toHaveBeenCalled()
  })
})

describe('PATCH/DELETE /risques/[riskId]', () => {
  it('PATCH recalcule le niveau à partir des valeurs fusionnées', async () => {
    // existant g=2,v=2 ; patch g=4 → niveau = 4×2 = 8
    const res = await PATCH(req({ gravite: 4 }), PI)
    expect(res.status).toBe(200)
    expect(argOf(risqueUpdate).data).toMatchObject({ gravite: 4, niveauRisque: 8 })
  })

  it('PATCH : cotation incohérente refusée (actuel au-dessus du brut, résiduel au-dessus de l’actuel)', async () => {
    // existant g=2,v=2
    const res = await PATCH(req({ graviteActuelle: 4 }), PI)
    expect(res.status).toBe(400)
    expect(await res.json()).toMatchObject({ error: 'cotation_incoherente', violations: ['ACTUEL_SUP_BRUT'] })
    expect(risqueUpdate).not.toHaveBeenCalled()
    expect((await PATCH(req({ graviteResiduelle: 3 }), PI)).status).toBe(400)
  })

  it('PATCH sans toucher la cotation : jamais bloqué, même si l’existant est incohérent', async () => {
    risqueFindFirst.mockResolvedValue({ id: 'r1', gravite: 2, vraisemblance: 2, graviteActuelle: 4, vraisemblanceActuelle: null, graviteResiduelle: null, vraisemblanceResiduelle: null })
    expect((await PATCH(req({ strategie: 'ACCEPTER' }), PI)).status).toBe(200)
  })

  it('PATCH d\'un risque n\'appartenant pas à l\'analyse → 404', async () => {
    risqueFindFirst.mockResolvedValue(null)
    const res = await PATCH(req({ gravite: 3 }), PI)
    expect(res.status).toBe(404)
    expect(risqueUpdate).not.toHaveBeenCalled()
  })

  it('DELETE supprime ; risque étranger → 404', async () => {
    const ok = await DELETE(req({}), PI)
    expect(ok.status).toBe(200)
    expect(risqueDelete).toHaveBeenCalledTimes(1)

    vi.clearAllMocks(); sessionRole.value = 'ADMIN'; effRole.value = 'ADMIN'
    analyseFindFirst.mockResolvedValue({ ...ISO })
    risqueFindFirst.mockResolvedValue(null)
    const ko = await DELETE(req({}), PI)
    expect(ko.status).toBe(404)
    expect(risqueDelete).not.toHaveBeenCalled()
  })

  it('P1 — échelle de l’organisation à 5 niveaux : la cotation 5 est acceptée (création et mise à jour)', async () => {
    nbNiveaux.value = 5
    await POST(req({ nom: 'Arrêt de production', gravite: 5, vraisemblance: 5 }), P)
    expect(argOf(risqueCreate).data).toMatchObject({ gravite: 5, vraisemblance: 5, niveauRisque: 25 })
    await PATCH(req({ gravite: 5, graviteActuelle: 5 }), PI)
    expect(argOf(risqueUpdate).data).toMatchObject({ gravite: 5, graviteActuelle: 5 })
  })

  it('P1 — échelle à 4 niveaux (défaut) : une cotation 5 est ramenée à 4', async () => {
    await POST(req({ nom: 'Arrêt de production', gravite: 5, vraisemblance: 1 }), P)
    expect(argOf(risqueCreate).data).toMatchObject({ gravite: 4, niveauRisque: 4 })
  })

  it('P3 — propriétaire enregistré à la création et effaçable en mise à jour', async () => {
    await POST(req({ nom: 'Fuite de données', gravite: 3, vraisemblance: 2, proprietaire: '  DSI  ' }), P)
    expect(argOf(risqueCreate).data).toMatchObject({ proprietaire: 'DSI' })
    await PATCH(req({ proprietaire: '' }), PI)
    expect(argOf(risqueUpdate).data).toMatchObject({ proprietaire: null })
  })
})

describe('projet 360 : suppression d’un risque soumise à validation', () => {
  const P360 = { ...ISO, methode: 'PROJET_360', userId: 'reviewer' }
  beforeEach(() => {
    analyseFindFirst.mockResolvedValue({ ...P360 })
    orgCfg.value = { projetSuppressionValidation: true }
    risqueFindFirst.mockResolvedValue({ id: 'r1', gravite: 2, vraisemblance: 2, domaine: 'CYBER', suppressionDemandeeLe: null })
  })
  it('un analyste qui retire un risque cyber crée une DEMANDE (202), le risque reste', async () => {
    effRole.value = 'ANALYSTE'
    const res = await DELETE(req({}), PI)
    expect(res.status).toBe(202)
    expect(await res.json()).toMatchObject({ pending: true, validateur: 'RSSI' })
    expect(risqueDelete).not.toHaveBeenCalled()
    expect(argOf(risqueUpdate).data).toMatchObject({ suppressionDemandeePar: 'reviewer' })
  })
  it('le RSSI, sans droit d’édition, valide une demande de suppression d’un risque cyber ; le RM refuse une demande sur un risque projet', async () => {
    effRole.value = 'RSSI'
    analyseFindFirst.mockResolvedValue({ ...P360, userId: 'owner' })
    expect((await DELETE(req({}), PI)).status).toBe(403) // pas de demande en attente : pas d'édition
    risqueFindFirst.mockResolvedValue({ id: 'r1', gravite: 2, vraisemblance: 2, domaine: 'CYBER', suppressionDemandeeLe: new Date() })
    expect((await DELETE(req({}), PI)).status).toBe(200)
    expect(risqueDelete).toHaveBeenCalledTimes(1)
    effRole.value = 'RISK_MANAGER'
    risqueFindFirst.mockResolvedValue({ id: 'r1', gravite: 2, vraisemblance: 2, domaine: 'PROJECT', suppressionDemandeeLe: new Date() })
    expect((await PATCH(req({ refuserSuppression: true }), PI)).status).toBe(200)
    expect(risqueUpdate.mock.calls.at(-1)![0]).toMatchObject({ data: { suppressionDemandeePar: null, suppressionDemandeeLe: null } })
  })
  it('refuser une demande sans être le validateur → 403 ; validation désactivée → suppression directe', async () => {
    effRole.value = 'ANALYSTE'
    expect((await PATCH(req({ refuserSuppression: true }), PI)).status).toBe(403)
    orgCfg.value = { projetSuppressionValidation: false }
    expect((await DELETE(req({}), PI)).status).toBe(200)
  })
})
