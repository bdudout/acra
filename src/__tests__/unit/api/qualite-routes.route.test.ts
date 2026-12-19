/**
 * Tests IDOR continus — routes de la donnée golden (lot G2c-3) :
 *   POST /api/qualite/validations   { cibleType, cibleId }
 *   POST /api/qualite/signalements  { cibleType, cibleId, motif, commentaire? }
 * L'organisation est TOUJOURS celle de la cible, chargée dans le périmètre de l'utilisateur (getAccessibleOrgIds /
 * analyseAccessWhere) ; une cible d'une autre organisation est introuvable (404, aucune divulgation) ; l'organisation
 * envoyée par le client est ignorée.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest'

const h = vi.hoisted(() => {
  const session = { user: { id: 'u1', role: 'ANALYSTE' } }
  const ACCESSIBLES = ['orgA']
  // Organisation acceptée par une clause where (chaîne, { in }, ou via l'analyse).
  const orgOk = (w: Record<string, unknown>, org: string): boolean => {
    const o = w.organizationId as unknown
    if (o === undefined) return true
    if (typeof o === 'string') return o === org
    return ((o as { in?: string[] }).in ?? []).includes(org)
  }
  const incident = { id: 'i1', organizationId: 'orgA', statutQualite: 'BROUILLON', qualiteValideurIds: [], contestee: false, intitule: 'Panne messagerie', declarantId: 'u2', doraClasseMajeurLe: null }
  const incidentEtranger = { ...incident, id: 'iX', organizationId: 'orgB' }
  const risqueA = { id: 'r1', statutQualite: 'BROUILLON', qualiteValideurIds: [], gravite: 2, vraisemblance: 2, reporteRegulateur: false }
  const MEMBRES = [
    { userId: 'u1', role: 'ANALYSTE', scope: 'NODE', organization: { path: '/orgA/' } },
    { userId: 'rm', role: 'RISK_MANAGER', scope: 'NODE', organization: { path: '/orgA/' } },
    { userId: 'rssi', role: 'RSSI', scope: 'NODE', organization: { path: '/orgA/' } },
  ]
  const analyse = { id: 'a1', organizationId: 'orgA', userId: 'u1', statut: 'SOUMIS', nom: 'Analyse SI', deletedAt: null, accesUtilisateurs: [], risques: [risqueA] }
  const analyses = [analyse,
    { ...analyse, id: 'a2', userId: 'u2', statut: 'EN_COURS' }, // même org, autre propriétaire, sans partage, non publiée
    { ...analyse, id: 'a3', statut: 'EN_COURS' }, // non soumise
    { ...analyse, id: 'a4', risques: [] }] // sans risque
  const prisma: Record<string, unknown> = {
    incident: {
      findFirst: vi.fn(async ({ where }: { where: Record<string, unknown> }) =>
        [incident, incidentEtranger].find(x => x.id === where.id && orgOk(where, x.organizationId)) ?? null),
      updateMany: vi.fn(async () => ({ count: 1 })),
    },
    arrangementTic: { findFirst: vi.fn(async () => null), updateMany: vi.fn(async () => ({ count: 0 })) },
    processus: { findFirst: vi.fn(async () => null), updateMany: vi.fn(async () => ({ count: 0 })) },
    riskItem: { findFirst: vi.fn(async () => null), updateMany: vi.fn(async () => ({ count: 0 })) },
    risque: {
      findFirst: vi.fn(async ({ where }: { where: Record<string, unknown> }) =>
        where.id === 'r1' ? { id: 'r1', analyseId: 'a1', statutQualite: 'VALIDE', qualiteValideurIds: ['u3'], nom: 'R1', gravite: 2, vraisemblance: 2, reporteRegulateur: false, analyse: { userId: 'u2' } } : null),
      updateMany: vi.fn(async () => ({ count: 1 })),
      // Périmètre réel du quatre yeux (un seul valideur éligible) : risques de cotation basse, aucun n'exige deux valideurs.
      findMany: vi.fn(async () => []),
    },
    analyse: {
      // analyseAccessWhere est mocké en { id, __acces: true } : seule l'analyse a1 est dans le périmètre.
      findFirst: vi.fn(async ({ where }: { where: Record<string, unknown> }) =>
        analyses.find(a => a.id === where.id && (where.__acces === true || orgOk(where, a.organizationId))) ?? null),
    },
    demandeValidation: {
      findFirst: vi.fn(async () => null),
      findMany: vi.fn(async () => []),
      createManyAndReturn: vi.fn(async () => [{ id: 'd1', libelle: 'Panne messagerie' }]),
    },
    // Recette 2026-12-16 B-K7 : membres de l'organisation de la cible (refus serveur « aucun valideur »).
    organization: { findUnique: vi.fn(async () => ({ path: '/orgA/' })) },
    orgMembership: { findMany: vi.fn(async () => MEMBRES) },
  }
  prisma.$transaction = vi.fn(async (fn: (tx: unknown) => unknown) => fn(prisma))
  const cfg: Record<string, unknown> = {}
  return { session, ACCESSIBLES, prisma, cfg, roles: { orgA: 'ANALYSTE' } as Record<string, string | null> }
})

vi.mock('next-auth', () => ({ getServerSession: vi.fn(async () => h.session) }))
vi.mock('@/lib/auth', () => ({ authOptions: {} }))
vi.mock('@/lib/prisma', () => ({ prisma: h.prisma }))
vi.mock('@/lib/org-context.server', () => ({
  analyseAccessWhere: vi.fn(async (_u: string, _r: string, id: string) => ({ id, __acces: true })),
  getAccessibleOrgIds: vi.fn(async () => ({ all: false, ids: h.ACCESSIBLES })),
  getEffectiveRoleForOrg: vi.fn(async (_u: string, _r: string, org: string) => h.roles[org] ?? null),
  roleSurRessource: vi.fn(async (_u: string, _r: string, org: string) => h.roles[org] ?? 'LECTEUR'),
  getAnalyseScope: vi.fn(async () => ({ scope: { visibleOrgIds: [], isSuperAdmin: false } })),
}))
vi.mock('@/lib/org-config.server', () => ({ getOrgConfig: vi.fn(async () => h.cfg) }))
vi.mock('@/lib/configuration-server', () => ({ getEffectiveScaleConfig: vi.fn(async () => null) }))
vi.mock('@/lib/logger', () => ({ auditLog: vi.fn(async () => {}), getClientIp: () => '' }))
vi.mock('@/lib/rate-limit', () => ({
  rateLimit: vi.fn(async () => ({ allowed: true, remaining: 99, resetAt: Date.now() + 60_000 })),
  rateLimitHeaders: () => ({}),
  LIMIT_API_WRITE: { limit: 100, windowMs: 60_000 },
}))

import { POST as demanderValidation } from '@/app/api/qualite/validations/route'
import { POST as signaler } from '@/app/api/qualite/signalements/route'
import { rateLimit } from '@/lib/rate-limit'

type Fn = ReturnType<typeof vi.fn>
const db = h.prisma as unknown as Record<string, Record<string, Fn>>
const post = (handler: typeof signaler, body: unknown) =>
  handler(new Request('http://localhost/api', { method: 'POST', body: JSON.stringify(body), headers: { 'content-type': 'application/json' } }) as never)

beforeEach(() => {
  vi.clearAllMocks()
  h.session.user.role = 'ANALYSTE'
  h.roles.orgA = 'ANALYSTE'
  Object.assign(h.cfg, { incidentsActive: true, registreRisquesActive: true, reglementaireActive: true, quatreYeuxNiveau: 'ACTIF', quatreYeuxActions: [], secondeLigneActive: false, adminValideurRisquesActive: false })
})

describe('POST /api/qualite/validations', () => {
  it('cas nominal : demande VALIDATION_4_YEUX étape 1 créée dans l’organisation DE LA CIBLE (org client ignorée)', async () => {
    const res = await post(demanderValidation, { cibleType: 'INCIDENT', cibleId: 'i1', organizationId: 'orgB' })
    expect(res.status).toBe(200)
    expect(await res.json()).toEqual({ demandeId: 'd1', existante: false })
    expect(db.demandeValidation.createManyAndReturn).toHaveBeenCalledWith(expect.objectContaining({ skipDuplicates: true, data: [expect.objectContaining({
      organizationId: 'orgA', type: 'VALIDATION_4_YEUX', cibleId: 'i1', demandeurId: 'u1', payload: { cibleType: 'INCIDENT', etape: 1 },
    })] }))
    expect(rateLimit).toHaveBeenCalledWith('double-validation:u1', expect.any(Number), expect.any(Number))
  })
  it('demande déjà en attente → existante', async () => {
    db.demandeValidation.findFirst.mockResolvedValueOnce({ id: 'd0' })
    expect(await (await post(demanderValidation, { cibleType: 'INCIDENT', cibleId: 'i1' })).json()).toEqual({ demandeId: 'd0', existante: true })
    expect(db.demandeValidation.createManyAndReturn).not.toHaveBeenCalled()
  })
  it('IDOR : incident d’une autre organisation → 404, aucune demande', async () => {
    const res = await post(demanderValidation, { cibleType: 'INCIDENT', cibleId: 'iX' })
    expect(res.status).toBe(404)
    expect(await res.json()).toEqual({ error: 'not_found' })
    expect(db.demandeValidation.createManyAndReturn).not.toHaveBeenCalled()
  })
  it('IDOR : analyse hors périmètre → 404', async () => {
    const res = await post(demanderValidation, { cibleType: 'ANALYSE', cibleId: 'aX' })
    expect(res.status).toBe(404)
    expect(db.demandeValidation.createManyAndReturn).not.toHaveBeenCalled()
  })
  it('analyse du périmètre : demande créée sur l’analyse', async () => {
    const res = await post(demanderValidation, { cibleType: 'ANALYSE', cibleId: 'a1' })
    expect(res.status).toBe(200)
    expect(db.demandeValidation.createManyAndReturn).toHaveBeenCalledWith(expect.objectContaining({ data: [expect.objectContaining({ organizationId: 'orgA', cibleId: 'a1', payload: { cibleType: 'ANALYSE', etape: 1 } })] }))
  })
  it('IDOR : analyse de la même org, d’un autre propriétaire, non partagée et non publiée → 404', async () => {
    const res = await post(demanderValidation, { cibleType: 'ANALYSE', cibleId: 'a2' })
    expect(res.status).toBe(404)
    expect(await (await post(signaler, { cibleType: 'ANALYSE', cibleId: 'a2', motif: 'AUTRE' })).json()).toEqual({ error: 'not_found' })
    expect(db.demandeValidation.createManyAndReturn).not.toHaveBeenCalled()
  })
  it('analyse non soumise → 400 ANALYSE_NON_SOUMISE ; sans risque → 400 analyse_sans_risque', async () => {
    const r3 = await post(demanderValidation, { cibleType: 'ANALYSE', cibleId: 'a3' })
    expect(r3.status).toBe(400)
    expect(await r3.json()).toEqual({ error: 'ANALYSE_NON_SOUMISE' })
    const r4 = await post(demanderValidation, { cibleType: 'ANALYSE', cibleId: 'a4' })
    expect(r4.status).toBe(400)
    expect(await r4.json()).toEqual({ error: 'analyse_sans_risque' })
    expect(db.demandeValidation.createManyAndReturn).not.toHaveBeenCalled()
  })
  it('module de la cible inactif dans son organisation → 404', async () => {
    h.cfg.incidentsActive = false
    expect((await post(demanderValidation, { cibleType: 'INCIDENT', cibleId: 'i1' })).status).toBe(404)
    expect((await post(signaler, { cibleType: 'INCIDENT', cibleId: 'i1', motif: 'AUTRE' })).status).toBe(404)
    expect(db.demandeValidation.createManyAndReturn).not.toHaveBeenCalled()
  })
  it('LECTEUR → 403', async () => {
    h.roles.orgA = 'LECTEUR'
    const res = await post(demanderValidation, { cibleType: 'INCIDENT', cibleId: 'i1' })
    expect(res.status).toBe(403)
    expect(db.demandeValidation.createManyAndReturn).not.toHaveBeenCalled()
  })
  it('AUDITEUR (3ᵉ ligne) → 403, aucune demande', async () => {
    h.roles.orgA = 'AUDITEUR'
    const res = await post(demanderValidation, { cibleType: 'INCIDENT', cibleId: 'i1' })
    expect(res.status).toBe(403)
    expect(db.demandeValidation.createManyAndReturn).not.toHaveBeenCalled()
  })
  it('organisation sans RM ni autre RSSI : l’ADMIN n’est valideur qu’avec l’option adminValideurRisquesActive', async () => {
    const membres = [
      { userId: 'u1', role: 'RSSI', scope: 'NODE', organization: { path: '/orgA/' } },
      { userId: 'adm', role: 'ADMIN', scope: 'NODE', organization: { path: '/orgA/' } },
    ]
    db.orgMembership.findMany.mockResolvedValueOnce(membres)
    const sans = await post(demanderValidation, { cibleType: 'ANALYSE', cibleId: 'a1' })
    expect(sans.status).toBe(409)
    expect(await sans.json()).toEqual({ error: 'aucun_valideur' })
    h.cfg.adminValideurRisquesActive = true
    db.orgMembership.findMany.mockResolvedValueOnce(membres)
    const avec = await post(demanderValidation, { cibleType: 'ANALYSE', cibleId: 'a1' })
    expect(avec.status).toBe(200)
  })
  it('RISQUE isolé → 400 risque_analyse_valide_au_global', async () => {
    const res = await post(demanderValidation, { cibleType: 'RISQUE', cibleId: 'r1' })
    expect(res.status).toBe(400)
    expect(await res.json()).toEqual({ error: 'risque_analyse_valide_au_global' })
  })
  it('B-K7 : quatre yeux ne couvrant pas l’objet → 409 quatre_yeux_inactif, aucune demande', async () => {
    h.cfg.quatreYeuxNiveau = 'DESACTIVE'
    const res = await post(demanderValidation, { cibleType: 'INCIDENT', cibleId: 'i1' })
    expect(res.status).toBe(409)
    expect(await res.json()).toEqual({ error: 'quatre_yeux_inactif' })
    expect(db.demandeValidation.createManyAndReturn).not.toHaveBeenCalled()
  })
  it('B-K7 : aucun valideur éligible (demandeur et auteur exclus) → 409 aucun_valideur, aucune demande', async () => {
    // Incident déclaré par u2 ; seul u1 (demandeur) et u2 (auteur) sont habilités.
    db.orgMembership.findMany.mockResolvedValueOnce([
      { userId: 'u1', role: 'ANALYSTE', scope: 'NODE', organization: { path: '/orgA/' } },
      { userId: 'u2', role: 'ANALYSTE', scope: 'NODE', organization: { path: '/orgA/' } },
    ])
    const res = await post(demanderValidation, { cibleType: 'INCIDENT', cibleId: 'i1' })
    expect(res.status).toBe(409)
    expect(await res.json()).toEqual({ error: 'aucun_valideur' })
    expect(db.demandeValidation.createManyAndReturn).not.toHaveBeenCalled()
  })
  it('type de cible inconnu → 400 cible_type_invalide', async () => {
    const res = await post(demanderValidation, { cibleType: 'USER', cibleId: 'x' })
    expect(res.status).toBe(400)
    expect(await res.json()).toEqual({ error: 'cible_type_invalide' })
  })
})

describe('POST /api/qualite/signalements', () => {
  it('cas nominal (LECTEUR compris, D7) : REVUE_DONNEE créée et drapeau « contestée » posé dans l’org de la cible', async () => {
    h.roles.orgA = 'LECTEUR'
    const res = await post(signaler, { cibleType: 'INCIDENT', cibleId: 'i1', motif: 'OBSOLETE', commentaire: 'Clos depuis mars', organizationId: 'orgB' })
    expect(res.status).toBe(200)
    expect(await res.json()).toEqual({ demandeId: 'd1', existante: false })
    expect(db.demandeValidation.createManyAndReturn).toHaveBeenCalledWith(expect.objectContaining({ skipDuplicates: true, data: [expect.objectContaining({
      organizationId: 'orgA', type: 'REVUE_DONNEE', cibleId: 'i1', payload: { cibleType: 'INCIDENT', motif: 'OBSOLETE', commentaire: 'Clos depuis mars' },
    })] }))
    expect(db.incident.updateMany).toHaveBeenCalledWith({ where: { id: 'i1', organizationId: 'orgA' }, data: { contestee: true } })
  })
  it('signalement d’un risque d’analyse du périmètre permis', async () => {
    const res = await post(signaler, { cibleType: 'RISQUE', cibleId: 'r1', motif: 'INEXACTE' })
    expect(res.status).toBe(200)
  })
  it('IDOR : incident d’une autre organisation → 404', async () => {
    const res = await post(signaler, { cibleType: 'INCIDENT', cibleId: 'iX', motif: 'DOUBLON' })
    expect(res.status).toBe(404)
    expect(db.demandeValidation.createManyAndReturn).not.toHaveBeenCalled()
    expect(db.incident.updateMany).not.toHaveBeenCalled()
  })
  it('IDOR : risque dont l’analyse est hors périmètre → 404', async () => {
    db.risque.findFirst.mockResolvedValueOnce({ analyseId: 'aX' })
    const res = await post(signaler, { cibleType: 'RISQUE', cibleId: 'rX', motif: 'DOUBLON' })
    expect(res.status).toBe(404)
  })
  it('motif invalide → 400 motif_signalement_invalide', async () => {
    const res = await post(signaler, { cibleType: 'INCIDENT', cibleId: 'i1', motif: 'PAS_CONTENT' })
    expect(res.status).toBe(400)
    expect(await res.json()).toEqual({ error: 'motif_signalement_invalide' })
    expect(db.demandeValidation.createManyAndReturn).not.toHaveBeenCalled()
  })
})
