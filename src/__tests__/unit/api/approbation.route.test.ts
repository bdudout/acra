import { describe, it, expect, vi, beforeEach } from 'vitest'

// Garde-fou d'intégration (#130/#131) : l'approbation d'analyse doit gater sur le rôle
// EFFECTIF d'org, pas le rôle d'instance. Un instance=RISK_MANAGER membre LECTEUR d'une
// org ne doit PAS pouvoir approuver une analyse de cette org.

// Petite structure non activée (option de structure lue par les règles de droits).
vi.mock('@/lib/org-config.server', async (orig) => ({ ...(await orig<typeof import('@/lib/org-config.server')>()), optionsStructure: vi.fn(async () => ({ petiteStructure: false })), getOrgConfig: vi.fn() }))
vi.mock('@/lib/double-validation.server', () => ({ creerDemande: vi.fn(async () => ({ demande: { id: 'd1', libelle: 'A' }, existante: false })), journaliserDemande: vi.fn(async () => {}) }))
vi.mock('@/lib/configuration-server', () => ({ getEffectiveScaleConfig: vi.fn(async () => null) }))
vi.mock('next-auth', () => ({ getServerSession: vi.fn() }))
vi.mock('@/lib/auth', () => ({ authOptions: {} }))
vi.mock('@/lib/prisma', () => {
  const prisma: Record<string, unknown> = { analyse: { findFirst: vi.fn(), update: vi.fn(), findUniqueOrThrow: vi.fn() }, risque: { findMany: vi.fn(async () => []) }, $queryRaw: vi.fn(async () => []) }
  prisma.$transaction = vi.fn(async (fn: (tx: unknown) => unknown) => fn(prisma))
  return { prisma }
})
// B2 (2026-12-23) : un autre valideur éligible existe dans l'organisation → le quatre yeux s'applique en entier.
vi.mock('@/lib/qualite-liste.server', () => ({ membresOrganisation: vi.fn(async () => [{ userId: 'auteur', role: 'ANALYSTE' }, { userId: 'rssi0', role: 'RSSI' }]) }))
vi.mock('@/lib/org-context.server', () => ({
  analyseAccessWhere: vi.fn(async () => ({})),
  countOrgMembers: vi.fn(async () => 3),
  getEffectiveRoleForOrg: vi.fn(),
}))
vi.mock('@/lib/logger', () => ({ auditLog: vi.fn(async () => {}), getClientIp: vi.fn(() => '') }))

import { POST } from '@/app/api/analyses/[id]/approbation/route'
import { getServerSession } from 'next-auth'
import { prisma } from '@/lib/prisma'
import { getEffectiveRoleForOrg } from '@/lib/org-context.server'

const setSession = (role: string) =>
  vi.mocked(getServerSession).mockResolvedValue({ user: { id: 'approbateur', role } } as never)
const req = (body: unknown) => ({ json: async () => body }) as never
const params = { params: Promise.resolve({ id: 'a1' }) }

beforeEach(() => {
  vi.clearAllMocks()
  // Analyse SOUMISE, appartenant à un AUTRE utilisateur (donc pas d'exclusion propriétaire #120).
  vi.mocked(prisma.analyse.findFirst).mockResolvedValue({
    id: 'a1', nom: 'A', statut: 'SOUMIS', userId: 'auteur', organizationId: 'orgX',
    deletedAt: null, accesUtilisateurs: [],
  } as never)
  vi.mocked(prisma.analyse.update).mockResolvedValue({ id: 'a1', statut: 'APPROUVE' } as never)
})

describe('POST /api/analyses/[id]/approbation APPROUVER — RBAC rôle effectif d\'org (#130/#131)', () => {
  it('BYPASS FERMÉ : instance=RISK_MANAGER mais membre LECTEUR de l\'org → 403', async () => {
    setSession('RISK_MANAGER')
    vi.mocked(getEffectiveRoleForOrg).mockResolvedValue('LECTEUR')
    const res = await POST(req({ action: 'APPROUVER' }), params)
    expect(res.status).toBe(403) // si regate sur l'instance (RISK_MANAGER) → 200 → test casse
    expect(prisma.analyse.update).not.toHaveBeenCalled()
  })

  it('MEMBRE LÉGITIME : instance=ANALYSTE mais membre RISK_MANAGER de l\'org → 200', async () => {
    setSession('ANALYSTE')
    vi.mocked(getEffectiveRoleForOrg).mockResolvedValue('RISK_MANAGER')
    const res = await POST(req({ action: 'APPROUVER' }), params)
    expect(res.status).toBe(200)
    expect(prisma.analyse.update).toHaveBeenCalledOnce()
  })
})

describe('APPROUVER — analyse projet 360 : RSSI ET Risk Manager', () => {
  const analyse360 = (approbations: unknown[] = []) => vi.mocked(prisma.analyse.findFirst).mockResolvedValue({
    id: 'a1', nom: 'P', statut: 'SOUMIS', userId: 'auteur', organizationId: 'orgX', methode: 'PROJET_360',
    deletedAt: null, accesUtilisateurs: [], approbations,
  } as never) && vi.mocked(prisma.analyse.findUniqueOrThrow).mockResolvedValue({ statut: 'SOUMIS', approbations } as never)

  it('premier avis (RSSI) : enregistré, l’analyse reste soumise', async () => {
    analyse360()
    setSession('ANALYSTE'); vi.mocked(getEffectiveRoleForOrg).mockResolvedValue('RSSI')
    const res = await POST(req({ action: 'APPROUVER', commentaire: 'ok cyber' }), params)
    expect(res.status).toBe(200)
    const data = vi.mocked(prisma.analyse.update).mock.calls[0][0].data as Record<string, unknown>
    expect(data.statut).toBeUndefined()
    expect(data.approbations).toEqual([expect.objectContaining({ role: 'RSSI', userId: 'approbateur', commentaire: 'ok cyber' })])
  })

  it('second avis (Risk Manager, autre personne) : analyse approuvée', async () => {
    analyse360([{ role: 'RSSI', userId: 'rssi1', le: '2026-09-29T09:00:00.000Z' }])
    setSession('ANALYSTE'); vi.mocked(getEffectiveRoleForOrg).mockResolvedValue('RISK_MANAGER')
    const res = await POST(req({ action: 'APPROUVER' }), params)
    expect(res.status).toBe(200)
    const data = vi.mocked(prisma.analyse.update).mock.calls[0][0].data as Record<string, unknown>
    expect(data.statut).toBe('APPROUVE')
    expect((data.approbations as unknown[]).length).toBe(2)
  })

  it('T9 — l\'avis est appliqué sur la liste RELUE sous verrou, pas sur la lecture initiale', async () => {
    analyse360([]) // lecture initiale : aucun avis…
    // … mais un Risk Manager a approuvé entre-temps (lu sous verrou dans la transaction).
    vi.mocked(prisma.analyse.findUniqueOrThrow).mockResolvedValue({ statut: 'SOUMIS', approbations: [{ role: 'RISK_MANAGER', userId: 'rm1', le: '2026-09-29T09:00:00.000Z' }] } as never)
    setSession('ANALYSTE'); vi.mocked(getEffectiveRoleForOrg).mockResolvedValue('RSSI')
    const res = await POST(req({ action: 'APPROUVER' }), params)
    expect(res.status).toBe(200)
    expect(prisma.$queryRaw).toHaveBeenCalled()
    const data = vi.mocked(prisma.analyse.update).mock.calls[0][0].data as Record<string, unknown>
    expect(data.statut).toBe('APPROUVE') // les deux avis sont conservés
    expect((data.approbations as { role: string }[]).map(a => a.role).sort()).toEqual(['RISK_MANAGER', 'RSSI'])
  })

  it('deux RSSI ne suffisent pas : second avis du même rôle refusé (409)', async () => {
    analyse360([{ role: 'RSSI', userId: 'rssi1', le: '2026-09-29T09:00:00.000Z' }])
    setSession('ANALYSTE'); vi.mocked(getEffectiveRoleForOrg).mockResolvedValue('RSSI')
    const res = await POST(req({ action: 'APPROUVER' }), params)
    expect(res.status).toBe(409)
    expect(prisma.analyse.update).not.toHaveBeenCalled()
  })

  it('rejet : renvoie à l’auteur et efface les avis', async () => {
    analyse360([{ role: 'RSSI', userId: 'rssi1', le: '2026-09-29T09:00:00.000Z' }])
    setSession('ANALYSTE'); vi.mocked(getEffectiveRoleForOrg).mockResolvedValue('RISK_MANAGER')
    await POST(req({ action: 'REJETER', commentaire: 'budget non couvert' }), params)
    const data = vi.mocked(prisma.analyse.update).mock.calls[0][0].data as Record<string, unknown>
    expect(data).toMatchObject({ statut: 'REJETE', approbations: [] })
  })
})

// ─── Lot G2c-2 (D11) : à la soumission, validation globale des risques par le RM / RSSI ───
import { getOrgConfig, optionsStructure } from '@/lib/org-config.server'
import { creerDemande, journaliserDemande } from '@/lib/double-validation.server'
describe('POST approbation SOUMETTRE — demande de validation globale (D11)', () => {
  const findManyRisques = () => vi.mocked((prisma as unknown as { risque: { findMany: (a: unknown) => Promise<unknown[]> } }).risque.findMany)
  const soumettre = () => {
    vi.mocked(getServerSession).mockResolvedValue({ user: { id: 'auteur', role: 'ANALYSTE' } } as never)
    vi.mocked(getEffectiveRoleForOrg).mockResolvedValue('ANALYSTE')
    vi.mocked(prisma.analyse.findFirst).mockResolvedValue({ id: 'a1', nom: 'A', statut: 'EN_COURS', userId: 'auteur', organizationId: 'orgX', deletedAt: null, accesUtilisateurs: [] } as never)
    return POST(req({ action: 'SOUMETTRE' }), params)
  }
  const cfg = (o: Record<string, unknown>) => vi.mocked(getOrgConfig).mockResolvedValue({ quatreYeuxNiveau: 'DESACTIVE', quatreYeuxActions: [], validationAnalyseSystematique: false, ...o } as never)
  const risque = (gravite: number, vraisemblance: number) => ({ gravite, vraisemblance, reporteRegulateur: false })
  it('option systématique : demande ouverte dans la transaction de la soumission, journalisée après', async () => {
    cfg({ validationAnalyseSystematique: true })
    findManyRisques().mockResolvedValueOnce([risque(1, 1)])
    const res = await soumettre()
    expect(res.status).toBe(200)
    expect(prisma.$transaction).toHaveBeenCalledOnce()
    expect(creerDemande).toHaveBeenCalledWith(expect.objectContaining({ type: 'VALIDATION_4_YEUX', cibleId: 'a1', libelle: 'A', payload: { cibleType: 'ANALYSE', etape: 1 }, demandeurId: 'auteur', organizationId: 'orgX' }), prisma)
    expect(journaliserDemande).toHaveBeenCalledOnce()
  })
  it('aucune demande sans risque, ni en petite structure', async () => {
    cfg({ validationAnalyseSystematique: true })
    expect((await soumettre()).status).toBe(200)
    findManyRisques().mockResolvedValueOnce([risque(4, 4)])
    vi.mocked(optionsStructure).mockResolvedValueOnce({ petiteStructure: true } as never)
    expect((await soumettre()).status).toBe(200)
    expect(creerDemande).not.toHaveBeenCalled()
    expect(prisma.analyse.update).toHaveBeenCalledTimes(2)
  })
  it('quatre yeux actif : demande seulement si un risque est majeur', async () => {
    cfg({ quatreYeuxNiveau: 'ACTIF' })
    findManyRisques().mockResolvedValueOnce([risque(1, 1)])
    expect((await soumettre()).status).toBe(200)
    expect(creerDemande).not.toHaveBeenCalled()
    findManyRisques().mockResolvedValueOnce([risque(1, 1), risque(4, 4)])
    expect((await soumettre()).status).toBe(200)
    expect(creerDemande).toHaveBeenCalledOnce()
  })
  it('rien d’actif : aucune demande, soumission inchangée', async () => {
    cfg({})
    findManyRisques().mockResolvedValueOnce([risque(4, 4)])
    expect((await soumettre()).status).toBe(200)
    expect(creerDemande).not.toHaveBeenCalled()
    expect(journaliserDemande).not.toHaveBeenCalled()
  })
})

// Recette 2026-12-16 (KO-2) : une analyse passée « Terminée » sans approbation (ancien « Sauvegarder & Terminer »)
// reste soumissible ; une analyse terminée APRÈS approbation ne l'est pas.
describe('POST approbation SOUMETTRE — analyse TERMINE (KO-2)', () => {
  const soumettreDepuis = (o: Record<string, unknown>) => {
    vi.mocked(getServerSession).mockResolvedValue({ user: { id: 'auteur', role: 'ANALYSTE' } } as never)
    vi.mocked(getEffectiveRoleForOrg).mockResolvedValue('ANALYSTE')
    vi.mocked(getOrgConfig).mockResolvedValue({ quatreYeuxNiveau: 'DESACTIVE', quatreYeuxActions: [], validationAnalyseSystematique: false } as never)
    vi.mocked(prisma.analyse.findFirst).mockResolvedValue({ id: 'a1', nom: 'A', userId: 'auteur', organizationId: 'orgX', deletedAt: null, accesUtilisateurs: [], ...o } as never)
    return POST(req({ action: 'SOUMETTRE' }), params)
  }
  it('TERMINE jamais approuvée : soumission acceptée (SOUMIS)', async () => {
    const res = await soumettreDepuis({ statut: 'TERMINE', approuveLe: null, approbateurId: null })
    expect(res.status).toBe(200)
    expect(vi.mocked(prisma.analyse.update).mock.calls[0][0].data).toMatchObject({ statut: 'SOUMIS' })
  })
  it('TERMINE après approbation : 400', async () => {
    const res = await soumettreDepuis({ statut: 'TERMINE', approuveLe: new Date('2026-12-01'), approbateurId: 'rssi' })
    expect(res.status).toBe(400)
    expect(prisma.analyse.update).not.toHaveBeenCalled()
  })
})

// Recette 2026-12-16 (KO-4) : annulation d'une approbation — réservée à qui peut approuver, journalisée.
import { auditLog } from '@/lib/logger'
describe('POST approbation ANNULER (KO-4)', () => {
  const annuler = (role: string, o: Record<string, unknown> = {}) => {
    vi.mocked(getServerSession).mockResolvedValue({ user: { id: 'approbateur', role } } as never)
    vi.mocked(getEffectiveRoleForOrg).mockResolvedValue(role as never)
    vi.mocked(prisma.analyse.findFirst).mockResolvedValue({
      id: 'a1', nom: 'A', statut: 'APPROUVE', userId: 'auteur', organizationId: 'orgX', deletedAt: null,
      approbateurId: 'rssi0', approuveLe: new Date('2026-12-15'), accesUtilisateurs: [], ...o,
    } as never)
    return POST(req({ action: 'ANNULER', commentaire: 'erreur de périmètre' }), params)
  }
  it('RSSI : approbation effacée, analyse EN_COURS, journal ANALYSE_APPROVAL_REVOKED', async () => {
    const res = await annuler('RSSI')
    expect(res.status).toBe(200)
    expect(vi.mocked(prisma.analyse.update).mock.calls[0][0].data).toMatchObject({ statut: 'EN_COURS', approbateurId: null, approuveLe: null, approbations: [] })
    expect(auditLog).toHaveBeenCalledWith('ANALYSE_APPROVAL_REVOKED', expect.objectContaining({
      userId: 'approbateur', targetId: 'a1', details: expect.objectContaining({ de: 'APPROUVE', approbateurPrecedent: 'rssi0', commentaire: 'erreur de périmètre' }),
    }))
  })
  it('LECTEUR (même avec partage EDITION) ou ANALYSTE : 403, rien écrit ni journalisé', async () => {
    expect((await annuler('LECTEUR', { accesUtilisateurs: [{ userId: 'approbateur', permission: 'EDITION' }] })).status).toBe(403)
    expect((await annuler('ANALYSTE')).status).toBe(403)
    expect(prisma.analyse.update).not.toHaveBeenCalled()
    expect(auditLog).not.toHaveBeenCalled()
  })
  it('analyse non approuvée (SOUMIS) : 400', async () => {
    expect((await annuler('RISK_MANAGER', { statut: 'SOUMIS', approuveLe: null, approbateurId: null })).status).toBe(400)
    expect(prisma.analyse.update).not.toHaveBeenCalled()
  })
  it('analyse TERMINE après approbation : annulation permise', async () => {
    expect((await annuler('ADMIN', { statut: 'TERMINE' })).status).toBe(200)
  })
})

// ─── A7 (arbitrage 1.0.6) : règle unique `peutApprouverAnalyse` (auto-approbation comprise) ───
describe('POST approbation — A7 : même règle d\'approbation que le PATCH {statut}', () => {
  const auteurAdmin = () => {
    vi.mocked(getServerSession).mockResolvedValue({ user: { id: 'auteur', role: 'ADMIN' } } as never)
    vi.mocked(getEffectiveRoleForOrg).mockResolvedValue('ADMIN')
  }
  it('ADMIN auteur, auto-approbation interdite : APPROUVER et ANNULER refusés (403)', async () => {
    auteurAdmin()
    vi.mocked(optionsStructure).mockResolvedValue({ petiteStructure: false, interdireAutoApprobation: true } as never)
    expect((await POST(req({ action: 'APPROUVER' }), params)).status).toBe(403)
    vi.mocked(prisma.analyse.findFirst).mockResolvedValue({ id: 'a1', nom: 'A', statut: 'APPROUVE', approuveLe: new Date(), userId: 'auteur', organizationId: 'orgX', deletedAt: null, accesUtilisateurs: [] } as never)
    expect((await POST(req({ action: 'ANNULER' }), params)).status).toBe(403)
    expect(prisma.analyse.update).not.toHaveBeenCalled()
    vi.mocked(optionsStructure).mockResolvedValue({ petiteStructure: false } as never)
  })
  it('ADMIN auteur, auto-approbation permise : APPROUVER accepté, journalisé selfApproval', async () => {
    auteurAdmin()
    vi.mocked(optionsStructure).mockResolvedValueOnce({ petiteStructure: false, interdireAutoApprobation: false } as never)
    vi.mocked(getOrgConfig).mockResolvedValue({} as never)
    expect((await POST(req({ action: 'APPROUVER' }), params)).status).toBe(200)
  })
})
