/**
 * Validation d'une proposition MCP (PATCH /api/mcp-proposals/[id]).
 * L'acceptation applique le RBAC de l'analyse cible (rôle EFFECTIF, F01) :
 * - un éditeur peut accepter → crée le risque réel + marque ACCEPTEE ;
 * - un rejet marque REJETEE sans créer de risque ;
 * - un non-éditeur (LECTEUR effectif) → 403, aucune écriture ;
 * - une proposition déjà traitée → 409.
 */
import { beforeEach, describe, it, expect, vi } from 'vitest'

const sessionRole = { value: 'ADMIN' }
vi.mock('next-auth', () => ({ getServerSession: vi.fn(async () => ({ user: { id: 'reviewer', role: sessionRole.value } })) }))
vi.mock('@/lib/auth', () => ({ authOptions: {} }))

const proposalFindUnique = vi.fn()
const analyseUpdate = vi.fn(async (..._a: unknown[]) => ({}))
const analyseFindFirst = vi.fn()
// Décision conditionnelle (MCP-3) : updateMany { id, organizationId, statut } ; count = 0 → décision concurrente.
const proposalUpdate = vi.fn(async (..._a: unknown[]) => ({ count: 1 }))
const risqueCreate = vi.fn(async (..._a: unknown[]) => ({ id: 'risk-new' }))
const mesureCreate = vi.fn(async (..._a: unknown[]) => ({ id: 'mesure-new' }))
const planActionCreate = vi.fn(async (..._a: unknown[]) => ({ id: 'plan-new' }))
const riskItemCount = vi.fn(async (..._a: unknown[]) => 1)
const mesureCreateMany = vi.fn(async (..._a: unknown[]) => ({ count: 1 }))
const orgCount = vi.fn(async (..._a: unknown[]) => 1)
const creerProjet360 = vi.fn(async (..._a: unknown[]) => ({ id: 'projet-new', population: { answers: 0, risks: 0 } }))
// Accès typé au 1er argument d'un appel de mock (Prisma { where?, data }).
const argOf = (fn: { mock: { calls: unknown[][] } }, i = 0) => fn.mock.calls[i][0] as { where?: unknown; data: Record<string, unknown> }
// Données cumulées des mises à jour de la proposition depuis sa décision `statut` (décision puis traçabilité appliedId).
const decision = (statut: string) => {
  const calls = proposalUpdate.mock.calls.map(c => c[0] as { where: Record<string, unknown>; data: Record<string, unknown> })
  const i = calls.findIndex(c => c.data.statut === statut)
  if (i < 0) return {}
  return Object.assign({}, ...calls.slice(i).filter((c, k) => k === 0 || !('statut' in c.data)).map(c => c.data)) as Record<string, unknown>
}
vi.mock('@/lib/prisma', () => ({
  prisma: {
    mcpProposal: { findUnique: (...a: unknown[]) => proposalFindUnique(...a), update: (...a: unknown[]) => proposalUpdate(...a), updateMany: (...a: unknown[]) => proposalUpdate(...a) },
    analyse: { findFirst: (...a: unknown[]) => analyseFindFirst(...a) },
    riskItem: { count: (...a: unknown[]) => riskItemCount(...a) },
    organization: { count: (...a: unknown[]) => orgCount(...a) },
    risque: { create: (...a: unknown[]) => risqueCreate(...a) },
    mesure: { create: (...a: unknown[]) => mesureCreate(...a) },
    planAction: { create: (...a: unknown[]) => planActionCreate(...a) },
    $transaction: vi.fn(async (cb: (tx: unknown) => unknown) =>
      cb({ risque: { create: risqueCreate }, mesure: { create: mesureCreate, createMany: mesureCreateMany }, planAction: { create: planActionCreate }, mcpProposal: { update: proposalUpdate, updateMany: proposalUpdate }, analyse: { update: analyseUpdate } })),
  },
}))
const effRole = { value: 'ADMIN' as string | null }
vi.mock('@/lib/org-context.server', () => ({
  analyseAccessWhere: vi.fn(async () => ({})),
  getEffectiveRoleForOrg: vi.fn(async () => effRole.value),
}))
// Contrôle de l'ancre (lisible, non gelée) : règle testée sur base réelle (db/plan-action-unique).
const verifierLien = vi.hoisted(() => vi.fn(async (_o: string, lien: unknown): Promise<unknown> => ({ ok: true, lien })))
vi.mock('@/lib/plan-action-fiche.server', () => ({ verifierLien }))
vi.mock('@/lib/logger', () => ({ auditLog: vi.fn(), getClientIp: vi.fn(() => '') }))
const gel = { value: false }
vi.mock('@/lib/org-config.server', () => ({
  getOrgConfig: vi.fn(async () => ({ gelApresAcceptationActive: gel.value, projets360Active: true, patternsArchiMax: 12, conformiteActive: true, conformiteNiveau: 'ORGANISATION' })),
  optionsStructure: vi.fn(async () => ({ petiteStructure: false })),
}))
vi.mock('@/lib/configuration-server', () => ({ getEffectiveScaleConfig: vi.fn(async () => ({ nbNiveaux: 4 })) }))
vi.mock('@/lib/projet360-creation.server', () => ({ PROJET360_TX_OPTIONS: { timeout: 60_000, maxWait: 10_000 }, creerProjet360: (...a: unknown[]) => creerProjet360(...a) }))
const plafondDemo = vi.hoisted(() => ({ value: false }))
vi.mock('@/lib/analyse-create-guard.server', () => ({ plafondDemoAtteint: vi.fn(async () => plafondDemo.value) }))
// Comme l'import réel, les mocks exécutent les crochets dans « la » transaction (tx simulée) :
// `avantEcriture` en tête (décision + gel relu sous verrou), `avantCommit` en fin (création d'analyse).
type AvecHook = { avantCommit?: (tx: unknown, analyseId?: string) => Promise<void> }
type AvecTete = { avantEcriture?: (tx: unknown) => Promise<void> }
const txMarquage = () => ({ mcpProposal: { updateMany: proposalUpdate }, analyse: { update: analyseUpdate } })
const executeAnalysisImport = vi.hoisted(() => vi.fn(async (_p: unknown, ctx?: unknown) => { await (ctx as AvecHook | undefined)?.avantCommit?.(txMarquage(), 'analyse-new'); return { replayed: false, analyseId: 'analyse-new' } }))
const applyAnalysisImportContent = vi.hoisted(() => vi.fn(async (_p: unknown, ctx?: unknown, opts?: unknown) => {
  const tx = txMarquage()
  await (opts as AvecTete | undefined)?.avantEcriture?.(tx)
  await (ctx as AvecHook | undefined)?.avantCommit?.(tx)
  return {}
}))
vi.mock('@/lib/analysis-import', async (orig) => ({ ...(await orig<object>()), executeAnalysisImport: (p: unknown, c?: unknown) => executeAnalysisImport(p, c), applyAnalysisImportContent: (p: unknown, c?: unknown, o?: unknown) => applyAnalysisImportContent(p, c, o) }))
const importerPssi = vi.hoisted(() => vi.fn(async (..._a: unknown[]) => ({ ok: true, referentielId: 'ref-new', documentId: 'doc-new' })))
vi.mock('@/lib/mcp/pssi-import.server', () => ({ importerPssi: (...a: unknown[]) => importerPssi(...a) }))

import { PATCH } from '@/app/api/mcp-proposals/[id]/route'
import { sanitizePssiProposal } from '@/lib/mcp/pssi-proposal'

const PENDING = { id: 'p1', statut: 'EN_ATTENTE', type: 'risk', targetType: 'ANALYSE', targetId: 'an1', organizationId: 'orgA', payload: { nom: 'Rançongiciel', gravite: 4, vraisemblance: 3, niveauRisque: 12, strategie: 'REDUIRE' } }
const ANALYSE = { id: 'an1', userId: 'owner', organizationId: 'orgA', deletedAt: null, accesUtilisateurs: [] }
const req = (body: unknown) => ({ json: async () => body }) as never
const params = { params: Promise.resolve({ id: 'p1' }) }

beforeEach(() => {
  vi.clearAllMocks()
  sessionRole.value = 'ADMIN'; effRole.value = 'ADMIN'; gel.value = false; plafondDemo.value = false
  proposalFindUnique.mockResolvedValue({ ...PENDING })
  analyseFindFirst.mockResolvedValue({ ...ANALYSE })
})

describe('PATCH /api/mcp-proposals/[id]', () => {
  it('accept par un éditeur → crée le risque et marque ACCEPTEE', async () => {
    const res = await PATCH(req({ action: 'accept' }), params)
    expect(res.status).toBe(200)
    expect(risqueCreate).toHaveBeenCalledTimes(1)
    expect(argOf(risqueCreate).data).toMatchObject({ analyseId: 'an1', nom: 'Rançongiciel', niveauRisque: 12 })
    expect(decision('ACCEPTEE')).toMatchObject({ statut: 'ACCEPTEE', appliedId: 'risk-new', reviewedById: 'reviewer' })
  })

  it('accepter un risque fait avancer la révision de l\'atelier 5 (un éditeur ouvert ne l\'écrasera pas)', async () => {
    await PATCH(req({ action: 'accept' }), params)
    expect(argOf(analyseUpdate)).toMatchObject({ where: { id: 'an1' }, data: { revisionAtelier5: { increment: 1 } } })
  })

  it('accept d\'une proposition "measure" → crée la mesure et marque ACCEPTEE', async () => {
    proposalFindUnique.mockResolvedValue({ ...PENDING, type: 'measure', payload: { nom: 'MFA', type: 'TECHNIQUE', priorite: 1, statut: 'A_FAIRE' } })
    const res = await PATCH(req({ action: 'accept' }), params)
    expect(res.status).toBe(200)
    expect(mesureCreate).toHaveBeenCalledTimes(1)
    expect(argOf(mesureCreate).data).toMatchObject({ analyseId: 'an1', nom: 'MFA', type: 'TECHNIQUE' })
    expect(risqueCreate).not.toHaveBeenCalled()
    expect(decision('ACCEPTEE')).toMatchObject({ statut: 'ACCEPTEE', appliedId: 'mesure-new' })
  })

  it('reject → marque REJETEE sans créer de risque', async () => {
    const res = await PATCH(req({ action: 'reject', note: 'hors périmètre' }), params)
    expect(res.status).toBe(200)
    expect(risqueCreate).not.toHaveBeenCalled()
    expect(decision('REJETEE')).toMatchObject({ statut: 'REJETEE', reviewNote: 'hors périmètre' })
  })

  it('non-éditeur (LECTEUR effectif) → 403, aucune écriture', async () => {
    effRole.value = 'LECTEUR'
    const res = await PATCH(req({ action: 'accept' }), params)
    expect(res.status).toBe(403)
    expect(risqueCreate).not.toHaveBeenCalled()
    expect(proposalUpdate).not.toHaveBeenCalled()
  })

  it('proposition déjà traitée → 409', async () => {
    proposalFindUnique.mockResolvedValue({ ...PENDING, statut: 'ACCEPTEE' })
    const res = await PATCH(req({ action: 'accept' }), params)
    expect(res.status).toBe(409)
    expect(risqueCreate).not.toHaveBeenCalled()
  })

  it('analyse gelée (risques résiduels acceptés) → acceptation 403, aucune écriture', async () => {
    gel.value = true
    analyseFindFirst.mockResolvedValue({ ...ANALYSE, risquesResiduelsStatut: 'ACCEPTES' })
    for (const type of ['risk', 'measure', 'analysis_import']) {
      proposalFindUnique.mockResolvedValue({ ...PENDING, type })
      const res = await PATCH(req({ action: 'accept' }), params)
      expect(res.status).toBe(403)
    }
    expect(risqueCreate).not.toHaveBeenCalled()
    expect(mesureCreate).not.toHaveBeenCalled()
    expect(proposalUpdate).not.toHaveBeenCalled()
  })

  it('analyse gelée : le rejet reste possible (aucune écriture dans l’analyse)', async () => {
    gel.value = true
    analyseFindFirst.mockResolvedValue({ ...ANALYSE, risquesResiduelsStatut: 'ACCEPTES' })
    const res = await PATCH(req({ action: 'reject' }), params)
    expect(res.status).toBe(200)
    expect(decision('REJETEE')).toMatchObject({ statut: 'REJETEE' })
  })

  // KO-R1 (rejeu v2 2026-12-16) : accepter une proposition ancrée à une analyse écrit son CONTENU (risque, mesure,
  // paquet d'import) → même règle de statut figé que les routes de l'analyse ; le rejet reste possible.
  for (const statut of ['APPROUVE', 'TERMINE', 'ARCHIVE']) {
    it(`analyse ${statut} approuvée, auteur ANALYSTE → acceptation 403 ANALYSE_APPROUVEE, aucune écriture`, async () => {
      sessionRole.value = 'ANALYSTE'; effRole.value = 'ANALYSTE'
      analyseFindFirst.mockResolvedValue({ ...ANALYSE, userId: 'reviewer', statut, approuveLe: new Date('2026-12-15') })
      for (const type of ['risk', 'measure', 'analysis_import']) {
        proposalFindUnique.mockResolvedValue({ ...PENDING, type })
        const res = await PATCH(req({ action: 'accept' }), params)
        expect(res.status).toBe(403)
        expect(await res.json()).toEqual({ error: 'ANALYSE_APPROUVEE' })
      }
      expect(risqueCreate).not.toHaveBeenCalled()
      expect(mesureCreate).not.toHaveBeenCalled()
      expect(applyAnalysisImportContent).not.toHaveBeenCalled()
      expect(proposalUpdate).not.toHaveBeenCalled()
    })
  }
  it('analyse SOUMIS → acceptation 403 ANALYSE_SOUMISE ; le rejet reste possible', async () => {
    sessionRole.value = 'ANALYSTE'; effRole.value = 'ANALYSTE'
    analyseFindFirst.mockResolvedValue({ ...ANALYSE, userId: 'reviewer', statut: 'SOUMIS', approuveLe: null })
    const res = await PATCH(req({ action: 'accept' }), params)
    expect(res.status).toBe(403)
    expect(await res.json()).toEqual({ error: 'ANALYSE_SOUMISE' })
    expect(risqueCreate).not.toHaveBeenCalled()
    expect((await PATCH(req({ action: 'reject' }), params)).status).toBe(200)
  })
  it('analyse approuvée : ADMIN d\'instance exempté (acceptation 200)', async () => {
    analyseFindFirst.mockResolvedValue({ ...ANALYSE, statut: 'TERMINE', approuveLe: new Date('2026-12-15') })
    expect((await PATCH(req({ action: 'accept' }), params)).status).toBe(200)
    expect(risqueCreate).toHaveBeenCalledTimes(1)
  })

  it('action invalide → 400', async () => {
    const res = await PATCH(req({ action: 'delete' }), params)
    expect(res.status).toBe(400)
  })

  it('risque/mesure : ancre non-ANALYSE → 400, sans écriture', async () => {
    proposalFindUnique.mockResolvedValue({ ...PENDING, targetType: 'RISQUE' })
    const res = await PATCH(req({ action: 'accept' }), params)
    expect(res.status).toBe(400)
    expect(risqueCreate).not.toHaveBeenCalled()
    expect(mesureCreate).not.toHaveBeenCalled()
  })

  it('accept d\'un plan_action ancré à un RISQUE → crée PlanAction + lien, sous RBAC gouvernance', async () => {
    proposalFindUnique.mockResolvedValue({
      id: 'p1', statut: 'EN_ATTENTE', type: 'plan_action', targetType: 'RISQUE', targetId: 'ri1',
      organizationId: 'orgA', payload: { titre: 'Durcir le VPN', priorite: 'CRITIQUE', statut: 'A_FAIRE' },
    })
    riskItemCount.mockResolvedValue(1)  // ancre existe dans l'org
    effRole.value = 'RISK_MANAGER'      // rôle de gouvernance
    const res = await PATCH(req({ action: 'accept' }), params)
    expect(res.status).toBe(200)
    expect(planActionCreate).toHaveBeenCalledTimes(1)
    const data = argOf(planActionCreate).data
    expect(data).toMatchObject({ organizationId: 'orgA', titre: 'Durcir le VPN' })
    expect(data.liens).toEqual({ create: [{ type: 'RISQUE', targetId: 'ri1', label: null }] })
    expect(verifierLien).toHaveBeenCalledWith('orgA', { type: 'RISQUE', targetId: 'ri1' }, { id: 'reviewer', role: 'RISK_MANAGER' })
    expect(decision('ACCEPTEE')).toMatchObject({ statut: 'ACCEPTEE', appliedId: 'plan-new' })
  })

  it('plan_action : ancre gelée ou fermée au relecteur → refus transmis, la proposition reste à traiter', async () => {
    proposalFindUnique.mockResolvedValue({ id: 'p1', statut: 'EN_ATTENTE', type: 'plan_action', targetType: 'RISQUE', targetId: 'ri1', organizationId: 'orgA', payload: { titre: 'X' } })
    riskItemCount.mockResolvedValue(1); effRole.value = 'RISK_MANAGER'
    verifierLien.mockResolvedValueOnce({ ok: false, status: 403, error: 'ANALYSE_GELEE' })
    const res = await PATCH(req({ action: 'accept' }), params)
    expect([res.status, (await res.json()).error]).toEqual([403, 'ANALYSE_GELEE'])
    expect(planActionCreate).not.toHaveBeenCalled(); expect(proposalUpdate).not.toHaveBeenCalled()
  })

  it('plan_action : rôle NON gouvernance (ANALYSTE) → 403, aucune écriture', async () => {
    proposalFindUnique.mockResolvedValue({
      id: 'p1', statut: 'EN_ATTENTE', type: 'plan_action', targetType: 'RISQUE', targetId: 'ri1',
      organizationId: 'orgA', payload: { titre: 'X' },
    })
    riskItemCount.mockResolvedValue(1)
    effRole.value = 'ANALYSTE'
    const res = await PATCH(req({ action: 'accept' }), params)
    expect(res.status).toBe(403)
    expect(planActionCreate).not.toHaveBeenCalled()
  })

  it('plan_action : ancre inexistante dans l\'org → 404', async () => {
    proposalFindUnique.mockResolvedValue({
      id: 'p1', statut: 'EN_ATTENTE', type: 'plan_action', targetType: 'RISQUE', targetId: 'ghost',
      organizationId: 'orgA', payload: { titre: 'X' },
    })
    riskItemCount.mockResolvedValue(0)
    const res = await PATCH(req({ action: 'accept' }), params)
    expect(res.status).toBe(404)
    expect(planActionCreate).not.toHaveBeenCalled()
  })
  it('risque proposé avec mesures et plans : tout est créé dans la même transaction, plans rattachés au risque (RISQUE_ANALYSE)', async () => {
    proposalFindUnique.mockResolvedValue({ ...PENDING, payload: { nom: 'Fuite', gravite: 4, vraisemblance: 3, domaine: 'CYBER', mesures: [{ nom: 'Chiffrement', type: 'TECHNIQUE' }], plans: [{ titre: 'AIPD', priorite: 'CRITIQUE', echeance: '2027-01-15' }] } })
    risqueCreate.mockResolvedValueOnce({ id: 'risk-new', nom: 'Fuite' } as never)
    const res = await PATCH(req({ action: 'accept' }), params)
    expect(res.status).toBe(200)
    expect(argOf(risqueCreate).data).toMatchObject({ domaine: 'CYBER', graviteActuelle: 4, niveauResiduel: 12 })
    expect(argOf(mesureCreateMany).data).toEqual([{ analyseId: 'an1', risqueId: 'risk-new', nom: 'Chiffrement', type: 'TECHNIQUE', statut: 'A_FAIRE' }])
    expect(argOf(planActionCreate).data).toMatchObject({ organizationId: 'orgA', titre: 'AIPD', priorite: 'CRITIQUE', liens: { create: [{ type: 'RISQUE_ANALYSE', targetId: 'risk-new', ref: 'an1' }] } })
  })

  it('projet 360 proposé : accepté par un rôle qui crée des analyses (créateur = relecteur) ; refusé en lecture seule', async () => {
    const PROJET = { ...PENDING, type: 'projet360', targetType: 'ORGANISATION', targetId: 'orgA', payload: { nom: 'Espace adhérent 2027', secteur: 'Santé / Médico-social', patternsArchi: ['EXPOSITION_INTERNET'] } }
    proposalFindUnique.mockResolvedValue({ ...PROJET })
    const ok = await PATCH(req({ action: 'accept' }), params)
    expect(ok.status).toBe(200)
    expect(creerProjet360.mock.calls[0][1]).toMatchObject({ userId: 'reviewer', organizationId: 'orgA' })
    expect(decision('ACCEPTEE')).toMatchObject({ statut: 'ACCEPTEE', appliedId: 'projet-new' })
    vi.clearAllMocks(); proposalFindUnique.mockResolvedValue({ ...PROJET }); effRole.value = 'LECTEUR'
    expect((await PATCH(req({ action: 'accept' }), params)).status).toBe(403)
    expect(creerProjet360).not.toHaveBeenCalled()
  })

  it('nouvelle analyse proposée : créée par import (source MCP, créateur = relecteur) ; refusée en lecture seule', async () => {
    const NOUVELLE = { ...PENDING, type: 'analysis_create', targetType: 'ORGANISATION', targetId: 'orgA', payload: { origine: 'EXPRESSION_BESOINS', idempotencyKey: 'mcp-new-123456', analysis: { title: 'Portail patients' }, risks: [{ externalId: 'R1', title: 'Fuite' }] } }
    proposalFindUnique.mockResolvedValue({ ...NOUVELLE })
    const ok = await PATCH(req({ action: 'accept' }), params)
    expect(ok.status).toBe(200)
    expect(executeAnalysisImport.mock.calls[0][0]).toMatchObject({ analysis: { title: 'Portail patients' }, risks: [{ externalId: 'R1' }] })
    expect(executeAnalysisImport.mock.calls[0][1]).toMatchObject({ organizationId: 'orgA', userId: 'reviewer', source: 'MCP' })
    expect(decision('ACCEPTEE')).toMatchObject({ statut: 'ACCEPTEE', appliedId: 'analyse-new' })
    vi.clearAllMocks(); proposalFindUnique.mockResolvedValue({ ...NOUVELLE }); effRole.value = 'LECTEUR'
    expect((await PATCH(req({ action: 'accept' }), params)).status).toBe(403)
    expect(executeAnalysisImport).not.toHaveBeenCalled()
  })

  it('PSSI proposée : importée par un administrateur (référentiel + document + suivi) ; refusée au RSSI ; code pris → 409', async () => {
    const PSSI = { ...PENDING, type: 'pssi', targetType: 'ORGANISATION', targetId: 'orgA', payload: sanitizePssiProposal({ titre: 'PSSI groupe', version: '3.2', exigences: [{ ref: 'PSSI-01', nom: 'Accès' }] }) }
    proposalFindUnique.mockResolvedValue({ ...PSSI })
    const ok = await PATCH(req({ action: 'accept' }), params)
    expect(ok.status).toBe(200)
    expect(importerPssi.mock.calls[0][1]).toMatchObject({ organizationId: 'orgA', userId: 'reviewer', proposalId: 'p1', suiviConformite: true })
    vi.clearAllMocks(); proposalFindUnique.mockResolvedValue({ ...PSSI }); importerPssi.mockResolvedValueOnce({ ok: false, error: 'code_existant', status: 409 } as never)
    expect((await PATCH(req({ action: 'accept' }), params)).status).toBe(409)
    vi.clearAllMocks(); proposalFindUnique.mockResolvedValue({ ...PSSI }); effRole.value = 'RSSI'
    expect((await PATCH(req({ action: 'accept' }), params)).status).toBe(403)
    expect(importerPssi).not.toHaveBeenCalled()
  })

  it('instance de démonstration : plafond d’analyses atteint → création refusée (projet 360 et nouvelle analyse), comme depuis l’interface', async () => {
    plafondDemo.value = true
    proposalFindUnique.mockResolvedValue({ ...PENDING, type: 'analysis_create', targetType: 'ORGANISATION', targetId: 'orgA', payload: { idempotencyKey: 'mcp-new-123456', analysis: { title: 'X' } } })
    const r1 = await PATCH(req({ action: 'accept' }), params)
    expect(r1.status).toBe(403); expect(await r1.json()).toEqual({ error: 'DEMO_CAP' })
    proposalFindUnique.mockResolvedValue({ ...PENDING, type: 'projet360', targetType: 'ORGANISATION', targetId: 'orgA', payload: { nom: 'P', secteur: 'Santé / Médico-social', patternsArchi: ['EXPOSITION_INTERNET'] } })
    expect((await PATCH(req({ action: 'accept' }), params)).status).toBe(403)
    expect(executeAnalysisImport).not.toHaveBeenCalled(); expect(creerProjet360).not.toHaveBeenCalled()
    // Le rejet reste possible.
    expect((await PATCH(req({ action: 'reject' }), params)).status).toBe(200)
  })
})

describe('décision exclusive (MCP-3) et gel relu à l’écriture (MCP-17)', () => {
  it('acceptation : la décision est conditionnelle (statut EN_ATTENTE) et prise en tête de transaction', async () => {
    await PATCH(req({ action: 'accept' }), params)
    expect(argOf(proposalUpdate, 0)).toMatchObject({ where: { id: 'p1', statut: 'EN_ATTENTE' }, data: { statut: 'ACCEPTEE' } })
    expect(proposalUpdate.mock.invocationCallOrder[0]).toBeLessThan(risqueCreate.mock.invocationCallOrder[0])
  })
  it('acceptation concurrente déjà décidée (count = 0) → 409 et aucune création', async () => {
    proposalUpdate.mockResolvedValueOnce({ count: 0 })
    const res = await PATCH(req({ action: 'accept' }), params)
    expect(res.status).toBe(409)
    expect(risqueCreate).not.toHaveBeenCalled()
  })
  it('rejet concurrent d’une proposition déjà décidée → 409', async () => {
    proposalUpdate.mockResolvedValueOnce({ count: 0 })
    const res = await PATCH(req({ action: 'reject' }), params)
    expect(res.status).toBe(409)
    expect(argOf(proposalUpdate)).toMatchObject({ where: { id: 'p1', statut: 'EN_ATTENTE' } })
  })
  it('projet 360 : décision et création dans UNE transaction (pas de réservation) ; déjà décidée → 409 sans créer ; échec → rien n’est marqué', async () => {
    const PROJET = { ...PENDING, type: 'projet360', targetType: 'ORGANISATION', targetId: 'orgA', payload: { nom: 'P', secteur: 'Santé / Médico-social', patternsArchi: ['EXPOSITION_INTERNET'] } }
    proposalFindUnique.mockResolvedValue({ ...PROJET })
    expect((await PATCH(req({ action: 'accept' }), params)).status).toBe(200)
    expect(argOf(proposalUpdate, 0)).toMatchObject({ where: { id: 'p1', statut: 'EN_ATTENTE' }, data: { statut: 'ACCEPTEE' } })
    // La création reçoit le client de la transaction de décision (analyse + peuplement annulés ensemble).
    expect((creerProjet360.mock.calls[0][2] as { mcpProposal?: unknown })?.mcpProposal).toBeDefined()
    expect(proposalUpdate.mock.calls.some(c => (c[0] as { data: { statut?: string } }).data.statut === 'EN_COURS')).toBe(false)
    vi.clearAllMocks(); proposalFindUnique.mockResolvedValue({ ...PROJET })
    proposalUpdate.mockResolvedValueOnce({ count: 0 })
    expect((await PATCH(req({ action: 'accept' }), params)).status).toBe(409)
    expect(creerProjet360).not.toHaveBeenCalled()
    vi.clearAllMocks(); proposalFindUnique.mockResolvedValue({ ...PROJET })
    creerProjet360.mockRejectedValueOnce(new Error('boom'))
    await expect(PATCH(req({ action: 'accept' }), params)).rejects.toThrow('boom')
  })
  it('paquet d’import sur une analyse gelée entre le contrôle d’accès et l’écriture → 403 ANALYSE_GELEE (gel relu sous verrou)', async () => {
    gel.value = true
    proposalFindUnique.mockResolvedValue({ ...PENDING, type: 'analysis_import', payload: { idempotencyKey: 'mcp-imp-123456', analysis: { title: 'X' }, risks: [{ externalId: 'R1', title: 'Fuite' }] } })
    analyseUpdate.mockResolvedValueOnce({ risquesResiduelsStatut: 'ACCEPTES' })
    const res = await PATCH(req({ action: 'accept' }), params)
    expect(res.status).toBe(403)
    expect(await res.json()).toEqual({ error: 'ANALYSE_GELEE' })
    expect(argOf(analyseUpdate)).toMatchObject({ where: { id: 'an1' }, data: { revisionAtelier5: { increment: 1 } } })
  })
  it('paquet d’import déjà décidé (décision concurrente) → 409, décision prise dans la transaction d’import', async () => {
    proposalFindUnique.mockResolvedValue({ ...PENDING, type: 'analysis_import', payload: { idempotencyKey: 'mcp-imp-123456', analysis: { title: 'X' }, risks: [{ externalId: 'R1', title: 'Fuite' }] } })
    proposalUpdate.mockResolvedValueOnce({ count: 0 })
    expect((await PATCH(req({ action: 'accept' }), params)).status).toBe(409)
    expect(argOf(proposalUpdate, 0)).toMatchObject({ where: { id: 'p1', statut: 'EN_ATTENTE' }, data: { statut: 'ACCEPTEE', appliedId: 'an1' } })
    expect(analyseUpdate).not.toHaveBeenCalled()
  })
  it('réservation EN_COURS échue (processus interrompu) → libérée puis décidée ; réservation récente → 409', async () => {
    proposalFindUnique.mockResolvedValue({ ...PENDING, statut: 'EN_COURS', updatedAt: new Date(Date.now() - 20 * 60_000) })
    expect((await PATCH(req({ action: 'accept' }), params)).status).toBe(200)
    expect(argOf(proposalUpdate, 0)).toMatchObject({ where: { id: 'p1', statut: 'EN_COURS' }, data: { statut: 'EN_ATTENTE' } })
    expect(risqueCreate).toHaveBeenCalledTimes(1)
    vi.clearAllMocks()
    proposalFindUnique.mockResolvedValue({ ...PENDING, statut: 'EN_COURS', updatedAt: new Date() })
    expect((await PATCH(req({ action: 'accept' }), params)).status).toBe(409)
    expect(proposalUpdate).not.toHaveBeenCalled()
  })
  it('analyse gelée entre le contrôle d’accès et l’écriture → 403 ANALYSE_GELEE (transaction annulée)', async () => {
    gel.value = true
    analyseUpdate.mockResolvedValueOnce({ risquesResiduelsStatut: 'ACCEPTES' })
    const res = await PATCH(req({ action: 'accept' }), params)
    expect(res.status).toBe(403)
    expect(await res.json()).toEqual({ error: 'ANALYSE_GELEE' })
    expect(risqueCreate).not.toHaveBeenCalled()
  })
  it('droits du relecteur relus à l’acceptation : rôle retiré depuis le dépôt → 403', async () => {
    effRole.value = null
    expect((await PATCH(req({ action: 'accept' }), params)).status).toBe(403)
    expect(risqueCreate).not.toHaveBeenCalled()
  })
})

describe('aucune divulgation hors périmètre', () => {
  it('une proposition déjà traitée d\'une analyse inaccessible répond comme une proposition inaccessible, pas « déjà traitée » (409)', async () => {
    proposalFindUnique.mockResolvedValue({ ...PENDING, statut: 'ACCEPTEE' })
    analyseFindFirst.mockResolvedValue(null)
    const res = await PATCH(req({ action: 'accept' }), params)
    expect(res.status).not.toBe(409)
    expect([403, 404]).toContain(res.status)
  })
  // KO-I1 (recette v2 2026-12-16) : proposition d'une AUTRE organisation → même 404 qu'un id inexistant, quel que soit
  // son type ou son état (aucun 403 « Organisation hors périmètre », aucun 409).
  it('KO-I1 : proposition d’une autre organisation → 404 identique à un id inexistant, avant tout autre contrôle', async () => {
    proposalFindUnique.mockResolvedValue(null)
    const inexistant = await PATCH(req({ action: 'accept' }), params)
    const attendu = { status: inexistant.status, body: await inexistant.json() }
    expect(attendu.status).toBe(404)
    // Autre organisation : aucun rôle effectif, et l'analyse ancre est hors de `analyseAccessWhere`.
    effRole.value = null; analyseFindFirst.mockResolvedValue(null)
    for (const p of [{ ...PENDING }, { ...PENDING, statut: 'ACCEPTEE' }, { ...PENDING, type: 'projet360', targetType: 'ORGANISATION', targetId: 'orgA' }, { ...PENDING, type: 'plan_action', targetType: 'RISQUE', targetId: 'ri1' }, { ...PENDING, statut: 'EXPIREE' }]) {
      proposalFindUnique.mockResolvedValue(p)
      for (const action of ['accept', 'reject']) {
        const res = await PATCH(req({ action }), params)
        expect({ status: res.status, body: await res.json() }).toEqual(attendu)
      }
    }
    expect(proposalUpdate).not.toHaveBeenCalled()
  })
  it('dans le périmètre, une proposition déjà traitée reste signalée en 409', async () => {
    proposalFindUnique.mockResolvedValue({ ...PENDING, statut: 'ACCEPTEE' })
    expect((await PATCH(req({ action: 'accept' }), params)).status).toBe(409)
  })
})

describe('tampon MCP : expiration, acceptation partielle d’un lot, statut qualité', () => {
  const IMPORT = { idempotencyKey: 'mcp-imp-123456', analysis: { title: 'Portail' }, risks: [{ externalId: 'R1', title: 'Fuite' }, { externalId: 'R2', title: 'Rançon' }], actions: [{ externalId: 'A1', title: 'Durcir', riskExternalId: 'R2' }], links: [{ riskExternalId: 'R2', actionExternalId: 'A1' }] }

  it('proposition échue (EN_ATTENTE, échéance passée) → 410 proposition_expiree, ni acceptation ni rejet', async () => {
    proposalFindUnique.mockResolvedValue({ ...PENDING, expiresAt: new Date(Date.now() - 1000) })
    for (const action of ['accept', 'reject']) {
      const res = await PATCH(req({ action }), params)
      expect(res.status).toBe(410)
      expect(await res.json()).toEqual({ error: 'proposition_expiree' })
    }
    expect(risqueCreate).not.toHaveBeenCalled()
    expect(proposalUpdate).not.toHaveBeenCalled()
  })

  it('proposition déjà marquée EXPIREE → 410 ; hors périmètre, aucun signal d’expiration', async () => {
    proposalFindUnique.mockResolvedValue({ ...PENDING, statut: 'EXPIREE', expiresAt: null })
    expect((await PATCH(req({ action: 'accept' }), params)).status).toBe(410)
    analyseFindFirst.mockResolvedValue(null)
    expect([403, 404]).toContain((await PATCH(req({ action: 'accept' }), params)).status)
  })

  it('échéance future → acceptation normale, enregistrée TOTALE', async () => {
    proposalFindUnique.mockResolvedValue({ ...PENDING, expiresAt: new Date(Date.now() + 86_400_000) })
    const res = await PATCH(req({ action: 'accept' }), params)
    expect(res.status).toBe(200)
    expect(argOf(proposalUpdate).data).toMatchObject({ statut: 'ACCEPTEE', acceptation: 'TOTALE' })
  })

  it('le risque accepté entre en BROUILLON, même si le payload prétend VALIDE_4_YEUX', async () => {
    proposalFindUnique.mockResolvedValue({ ...PENDING, payload: { ...PENDING.payload, statutQualite: 'VALIDE_4_YEUX', qualiteValideurIds: ['x', 'y'] } })
    await PATCH(req({ action: 'accept' }), params)
    expect(argOf(risqueCreate).data.statutQualite).toBe('BROUILLON')
    expect(argOf(risqueCreate).data.qualiteValideurIds).toBeUndefined()
  })

  it('lot (import d’analyse) accepté partiellement : seule la sélection est appliquée, acceptation PARTIELLE enregistrée', async () => {
    proposalFindUnique.mockResolvedValue({ ...PENDING, type: 'analysis_import', nature: 'LOT', payload: IMPORT })
    const res = await PATCH(req({ action: 'accept', lignes: [0] }), params)
    expect(res.status).toBe(200)
    const applique = applyAnalysisImportContent.mock.calls[0][0] as typeof IMPORT
    expect(applique.risks.map(r => r.externalId)).toEqual(['R1'])
    expect(applique.actions).toEqual([])
    expect(applique.links).toEqual([])
    expect(argOf(proposalUpdate).data).toMatchObject({ statut: 'ACCEPTEE', acceptation: 'PARTIELLE', lignesAcceptees: [0] })
  })

  it('lot accepté sans sélection → tout est appliqué, TOTALE', async () => {
    proposalFindUnique.mockResolvedValue({ ...PENDING, type: 'analysis_import', nature: 'LOT', payload: IMPORT })
    await PATCH(req({ action: 'accept' }), params)
    expect((applyAnalysisImportContent.mock.calls[0][0] as typeof IMPORT).risks).toHaveLength(2)
    expect(argOf(proposalUpdate).data).toMatchObject({ acceptation: 'TOTALE' })
  })

  it('nouvelle analyse acceptée partiellement : l’import ne reçoit que les risques retenus', async () => {
    proposalFindUnique.mockResolvedValue({ ...PENDING, type: 'analysis_create', targetType: 'ORGANISATION', targetId: 'orgA', payload: { origine: 'EXPRESSION_BESOINS', ...IMPORT } })
    expect((await PATCH(req({ action: 'accept', lignes: [1, 2] }), params)).status).toBe(200)
    expect((executeAnalysisImport.mock.calls[0][0] as typeof IMPORT).risks.map(r => r.externalId)).toEqual(['R2'])
    expect(argOf(proposalUpdate).data).toMatchObject({ acceptation: 'PARTIELLE', lignesAcceptees: [1, 2] })
  })

  it('PSSI acceptée partiellement : seules les exigences retenues, acceptation transmise à l’import', async () => {
    const payload = sanitizePssiProposal({ titre: 'PSSI', version: '1', exigences: [{ ref: 'A-01', nom: 'a' }, { ref: 'B-01', nom: 'b' }] })
    proposalFindUnique.mockResolvedValue({ ...PENDING, type: 'pssi', targetType: 'ORGANISATION', targetId: 'orgA', payload })
    expect((await PATCH(req({ action: 'accept', lignes: [1] }), params)).status).toBe(200)
    const [p, c] = importerPssi.mock.calls[0] as unknown as [{ referentiel: { exigences: { ref: string }[] } }, { acceptation: unknown }]
    expect(p.referentiel.exigences.map(e => e.ref)).toEqual(['B-01'])
    expect(c.acceptation).toEqual({ acceptation: 'PARTIELLE', lignesAcceptees: [1] })
  })

  it('sélection invalide, ou sélection sur une proposition unitaire → 400 selection_invalide, aucune écriture', async () => {
    proposalFindUnique.mockResolvedValue({ ...PENDING, type: 'analysis_import', payload: IMPORT })
    const r1 = await PATCH(req({ action: 'accept', lignes: [9] }), params)
    expect(r1.status).toBe(400); expect(await r1.json()).toEqual({ error: 'selection_invalide' })
    proposalFindUnique.mockResolvedValue({ ...PENDING })
    const r2 = await PATCH(req({ action: 'accept', lignes: [0] }), params)
    expect(r2.status).toBe(400); expect(await r2.json()).toEqual({ error: 'selection_invalide' })
    expect(applyAnalysisImportContent).not.toHaveBeenCalled()
    expect(risqueCreate).not.toHaveBeenCalled()
    expect(proposalUpdate).not.toHaveBeenCalled()
  })
})

describe('décision conditionnée au statut lu (course acceptation / rejet / expiration)', () => {
  const GARDE = { id: 'p1', organizationId: 'orgA', statut: 'EN_ATTENTE' }
  const conflit = async (res: Response) => { expect(res.status).toBe(409); expect(await res.json()).toEqual({ error: 'conflit_concurrent' }) }
  const IMPORT = { idempotencyKey: 'mcp-imp-123456', analysis: { title: 'Portail' }, risks: [{ externalId: 'R1', title: 'Fuite' }] }

  it('rejet : écriture gardée par le statut ; traitée entre-temps → 409 conflit_concurrent', async () => {
    await PATCH(req({ action: 'reject' }), params)
    expect(argOf(proposalUpdate).where).toEqual(GARDE)
    proposalUpdate.mockResolvedValueOnce({ count: 0 })
    await conflit(await PATCH(req({ action: 'reject' }), params))
  })

  it('risque : marquage gardé dans la transaction de création ; count 0 → 409 (transaction annulée)', async () => {
    await PATCH(req({ action: 'accept' }), params)
    expect(argOf(proposalUpdate).where).toEqual(GARDE)
    proposalUpdate.mockResolvedValueOnce({ count: 0 })
    await conflit(await PATCH(req({ action: 'accept' }), params))
  })

  it('plan d’action : même garde', async () => {
    proposalFindUnique.mockResolvedValue({ id: 'p1', statut: 'EN_ATTENTE', type: 'plan_action', targetType: 'RISQUE', targetId: 'ri1', organizationId: 'orgA', payload: { titre: 'X' } })
    riskItemCount.mockResolvedValue(1); effRole.value = 'RISK_MANAGER'
    proposalUpdate.mockResolvedValueOnce({ count: 0 })
    await conflit(await PATCH(req({ action: 'accept' }), params))
  })

  it('import dans une analyse : la garde s’exécute dans la transaction de l’import ; count 0 → 409', async () => {
    proposalFindUnique.mockResolvedValue({ ...PENDING, type: 'analysis_import', payload: IMPORT })
    applyAnalysisImportContent.mockImplementationOnce(async (_p: unknown, _ctx: unknown, opts: unknown) => { await (opts as { avantEcriture: (tx: unknown) => Promise<void> }).avantEcriture({ mcpProposal: { updateMany: proposalUpdate }, analyse: { update: analyseUpdate } }); return {} })
    proposalUpdate.mockResolvedValueOnce({ count: 0 })
    await conflit(await PATCH(req({ action: 'accept' }), params))
    expect(argOf(proposalUpdate).where).toEqual(GARDE)
  })

  it('nouvelle analyse : la garde s’exécute dans la transaction de création ; count 0 → 409', async () => {
    proposalFindUnique.mockResolvedValue({ ...PENDING, type: 'analysis_create', targetType: 'ORGANISATION', targetId: 'orgA', payload: IMPORT })
    executeAnalysisImport.mockImplementationOnce(async (_p: unknown, ctx: unknown) => { await (ctx as { avantCommit: (tx: unknown, id: string) => Promise<void> }).avantCommit({ mcpProposal: { updateMany: proposalUpdate } }, 'analyse-new'); return { replayed: false, analyseId: 'analyse-new' } })
    proposalUpdate.mockResolvedValueOnce({ count: 0 })
    await conflit(await PATCH(req({ action: 'accept' }), params))
  })

  it('projet 360 : décision gardée en tête de la transaction de création ; count 0 → 409, rien créé', async () => {
    proposalFindUnique.mockResolvedValue({ ...PENDING, type: 'projet360', targetType: 'ORGANISATION', targetId: 'orgA', payload: { nom: 'P', secteur: 'Santé / Médico-social', patternsArchi: ['EXPOSITION_INTERNET'] } })
    proposalUpdate.mockResolvedValueOnce({ count: 0 })
    await conflit(await PATCH(req({ action: 'accept' }), params))
    expect(argOf(proposalUpdate).where).toEqual(GARDE)
    expect(creerProjet360).not.toHaveBeenCalled()
  })

  it('projet 360 : échec de création → transaction annulée, aucune réservation à rendre (pas de retour EN_ATTENTE compensatoire)', async () => {
    proposalFindUnique.mockResolvedValue({ ...PENDING, type: 'projet360', targetType: 'ORGANISATION', targetId: 'orgA', payload: { nom: 'P', secteur: 'Santé / Médico-social', patternsArchi: ['EXPOSITION_INTERNET'] } })
    creerProjet360.mockRejectedValueOnce(new Error('db'))
    await expect(PATCH(req({ action: 'accept' }), params)).rejects.toThrow('db')
    // Seule la décision (en tête de transaction, annulée avec elle) a été écrite ; aucun appliedId, aucune compensation.
    expect(proposalUpdate).toHaveBeenCalledTimes(1)
    expect(argOf(proposalUpdate).data).toMatchObject({ statut: 'ACCEPTEE' })
  })
})

// O6 (rejeu v2-2, 2026-12-16) : un RISK_MANAGER ou un RSSI sans partage d'édition peut REJETER une proposition ancrée
// à une analyse qu'il peut LIRE (le rejet n'écrit rien dans l'analyse) ; l'ACCEPTATION reste soumise à l'édition.
describe('O6 : rejet par un valideur lecteur de l’ancre, acceptation réservée à l’éditeur', () => {
  // Analyse d'un autre auteur, sans partage, à un statut publié (lisible par la 2ᵉ ligne, n° 63).
  const PUBLIEE = { ...ANALYSE, statut: 'APPROUVE', approuveLe: new Date('2026-12-15') }
  for (const r of ['RISK_MANAGER', 'RSSI']) {
    it(`${r} sans partage : rejet 200 (REJETEE, rien créé), acceptation 403`, async () => {
      sessionRole.value = r; effRole.value = r
      analyseFindFirst.mockResolvedValue({ ...PUBLIEE })
      const acc = await PATCH(req({ action: 'accept' }), params)
      expect(acc.status).toBe(403)
      expect(proposalUpdate).not.toHaveBeenCalled()
      const rej = await PATCH(req({ action: 'reject', note: 'doublon' }), params)
      expect(rej.status).toBe(200)
      expect(decision('REJETEE')).toMatchObject({ statut: 'REJETEE', reviewedById: 'reviewer', reviewNote: 'doublon' })
      expect(risqueCreate).not.toHaveBeenCalled()
      expect(analyseUpdate).not.toHaveBeenCalled()
    })
  }
  it('RSSI sans partage sur une analyse EN_COURS qu’il ne peut pas lire : rejet refusé (403), rien écrit', async () => {
    sessionRole.value = 'RSSI'; effRole.value = 'RSSI'
    analyseFindFirst.mockResolvedValue({ ...ANALYSE, statut: 'EN_COURS', approuveLe: null })
    const res = await PATCH(req({ action: 'reject' }), params)
    expect(res.status).toBe(403)
    expect(proposalUpdate).not.toHaveBeenCalled()
  })
  it('ANALYSTE non éditeur d’une analyse publiée : rejet refusé (403)', async () => {
    sessionRole.value = 'ANALYSTE'; effRole.value = 'ANALYSTE'
    analyseFindFirst.mockResolvedValue({ ...PUBLIEE })
    expect((await PATCH(req({ action: 'reject' }), params)).status).toBe(403)
    expect(proposalUpdate).not.toHaveBeenCalled()
  })
  it('isolation entre organisations : RM d’une autre organisation (ancre hors périmètre) → 404, rien écrit', async () => {
    sessionRole.value = 'RISK_MANAGER'; effRole.value = null
    analyseFindFirst.mockResolvedValue(null)
    for (const action of ['accept', 'reject']) {
      const res = await PATCH(req({ action }), params)
      expect(res.status).toBe(404)
    }
    expect(proposalUpdate).not.toHaveBeenCalled()
  })
})
