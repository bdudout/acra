// Outil propose_risk : dépose une proposition (ne crée PAS de risque). Org-scopé :
// analyse hors périmètre → introuvable (isError), sans divulgation.
import { describe, it, expect, vi, beforeEach } from 'vitest'

// Existence de l'ancre = prisma.<modèle>.count. On pilote analyse/riskItem.
const analyseCount = vi.fn()
const riskItemCount = vi.fn()
const conformiteCount = vi.fn()
const proposalCreate = vi.fn()
const proposalFindUnique = vi.fn()
const risqueCreate = vi.fn()
vi.mock('@/lib/prisma', () => ({
  prisma: {
    analyse: { count: (...a: unknown[]) => analyseCount(...a) },
    riskItem: { count: (...a: unknown[]) => riskItemCount(...a) },
    conformite: { count: (...a: unknown[]) => conformiteCount(...a) },
    mcpProposal: { create: (...a: unknown[]) => proposalCreate(...a), findUnique: (...a: unknown[]) => proposalFindUnique(...a) },
    risque: { create: (...a: unknown[]) => risqueCreate(...a) },
    organization: { count: (...a: unknown[]) => orgCount(...a) },
    referentiel: { count: (...a: unknown[]) => referentielCount(...a) },
  },
}))

const scale = vi.hoisted(() => ({ nbNiveaux: 4 }))
const orgCfg = vi.hoisted(() => ({ projets360Active: true, patternsArchiMax: 12, conformiteActive: true, registreRisquesActive: true, controlePermanentActive: true, auditInterneActive: true, incidentsActive: true } as Record<string, unknown>))
const referentielCount = vi.hoisted(() => vi.fn(async (..._a: unknown[]) => 0))
const orgCount = vi.hoisted(() => vi.fn())
vi.mock('@/lib/configuration-server', () => ({ getEffectiveScaleConfig: vi.fn(async () => scale) }))
vi.mock('@/lib/org-config.server', () => ({ getOrgConfig: vi.fn(async () => orgCfg) }))

import { proposeProjet360Tool, proposeNouvelleAnalyseTool, proposePssiTool } from '@/lib/mcp/tools-propose.server'
import { previewAnalysisImportTool, proposeAnalysisImportTool, proposeRiskTool, proposeMeasureTool, proposePlanActionTool, proposeConformiteTool } from '@/lib/mcp/tools-propose.server'

const ctx = { organizationId: 'orgA', keyId: 'key1', acteur: { userId: 'u1', role: 'ADMIN' as const } }
const parse = (r: { content: { text: string }[] }) => JSON.parse(r.content[0].text)

beforeEach(() => { analyseCount.mockReset(); riskItemCount.mockReset(); conformiteCount.mockReset(); proposalCreate.mockReset(); proposalFindUnique.mockReset(); risqueCreate.mockReset() })

describe('propose_risk', () => {
  it('analyse hors organisation → isError, aucune écriture', async () => {
    analyseCount.mockResolvedValue(0)
    const res = await proposeRiskTool.handler({ analyseId: 'other', risque: { nom: 'X' } }, ctx)
    expect(res.isError).toBe(true)
    // La requête d'existence est bornée à l'organisation de la clé.
    expect(analyseCount.mock.calls[0][0].where).toMatchObject({ id: 'other', organizationId: 'orgA' })
    expect(proposalCreate).not.toHaveBeenCalled()
    expect(risqueCreate).not.toHaveBeenCalled()
  })

  it('proposition valide → crée une McpProposal EN_ATTENTE (pas de risque réel)', async () => {
    analyseCount.mockResolvedValue(1)
    proposalCreate.mockResolvedValue({ id: 'prop1', statut: 'EN_ATTENTE' })
    const res = await proposeRiskTool.handler({ analyseId: 'an1', risque: { nom: 'Rançongiciel', gravite: 4, vraisemblance: 3 } }, ctx)
    expect(res.isError).toBeUndefined()
    const data = proposalCreate.mock.calls[0][0].data
    expect(data).toMatchObject({ organizationId: 'orgA', apiKeyId: 'key1', type: 'risk', targetType: 'ANALYSE', targetId: 'an1', statut: 'EN_ATTENTE' })
    expect(data.payload).toMatchObject({ nom: 'Rançongiciel', niveauRisque: 12 }) // 4×3 recalculé
    expect(risqueCreate).not.toHaveBeenCalled() // JAMAIS de mutation directe
    expect(parse(res)).toMatchObject({ proposalId: 'prop1', statut: 'EN_ATTENTE' })
  })

  it('proposition sans nom → isError, pas de création', async () => {
    analyseCount.mockResolvedValue(1)
    const res = await proposeRiskTool.handler({ analyseId: 'an1', risque: { nom: '   ' } }, ctx)
    expect(res.isError).toBe(true)
    expect(proposalCreate).not.toHaveBeenCalled()
  })
})

describe('propose_measure', () => {
  it('valide → crée une McpProposal type "measure" EN_ATTENTE (pas de mesure réelle)', async () => {
    analyseCount.mockResolvedValue(1)
    proposalCreate.mockResolvedValue({ id: 'prop2', statut: 'EN_ATTENTE' })
    const res = await proposeMeasureTool.handler({ analyseId: 'an1', mesure: { nom: 'MFA', type: 'BOGUS', priorite: 1 } }, ctx)
    expect(res.isError).toBeUndefined()
    const data = proposalCreate.mock.calls[0][0].data
    expect(data).toMatchObject({ organizationId: 'orgA', apiKeyId: 'key1', type: 'measure', targetType: 'ANALYSE', targetId: 'an1', statut: 'EN_ATTENTE' })
    expect(data.payload).toMatchObject({ nom: 'MFA', type: 'PREVENTIVE', priorite: 1 }) // type inconnu normalisé
  })

  it('analyse hors organisation → isError, aucune écriture', async () => {
    analyseCount.mockResolvedValue(0)
    const res = await proposeMeasureTool.handler({ analyseId: 'other', mesure: { nom: 'X' } }, ctx)
    expect(res.isError).toBe(true)
    expect(proposalCreate).not.toHaveBeenCalled()
  })
})

describe('propose_plan_action', () => {
  it('ancré à un RISQUE existant → crée une McpProposal type "plan_action"', async () => {
    riskItemCount.mockResolvedValue(1)
    proposalCreate.mockResolvedValue({ id: 'prop3', statut: 'EN_ATTENTE' })
    const res = await proposePlanActionTool.handler(
      { targetType: 'RISQUE', targetId: 'ri1', planAction: { titre: 'Durcir le VPN', priorite: 'CRITIQUE' } }, ctx)
    expect(res.isError).toBeUndefined()
    // Existence bornée à l'org.
    expect(riskItemCount.mock.calls[0][0].where).toMatchObject({ id: 'ri1', organizationId: 'orgA' })
    const data = proposalCreate.mock.calls[0][0].data
    expect(data).toMatchObject({ type: 'plan_action', targetType: 'RISQUE', targetId: 'ri1', statut: 'EN_ATTENTE' })
    expect(data.payload).toMatchObject({ titre: 'Durcir le VPN', priorite: 'CRITIQUE' })
  })

  it('type d\'ancre invalide → isError, aucune écriture', async () => {
    const res = await proposePlanActionTool.handler(
      { targetType: 'PLANETE', targetId: 'x', planAction: { titre: 'T' } }, ctx)
    expect(res.isError).toBe(true)
    expect(proposalCreate).not.toHaveBeenCalled()
  })

  it('ancre inexistante dans l\'org → isError', async () => {
    riskItemCount.mockResolvedValue(0)
    const res = await proposePlanActionTool.handler(
      { targetType: 'RISQUE', targetId: 'nope', planAction: { titre: 'T' } }, ctx)
    expect(res.isError).toBe(true)
    expect(proposalCreate).not.toHaveBeenCalled()
  })

  it('sans titre → isError', async () => {
    riskItemCount.mockResolvedValue(1)
    const res = await proposePlanActionTool.handler(
      { targetType: 'RISQUE', targetId: 'ri1', planAction: { titre: '  ' } }, ctx)
    expect(res.isError).toBe(true)
    expect(proposalCreate).not.toHaveBeenCalled()
  })
})

describe('propose_conformite', () => {
  it('ancré à un référentiel de conformité existant → McpProposal type "conformite"', async () => {
    conformiteCount.mockResolvedValue(1)
    proposalCreate.mockResolvedValue({ id: 'prop4', statut: 'EN_ATTENTE' })
    const res = await proposeConformiteTool.handler(
      { targetId: 'cf1', conformite: { ref: 'A.5.1', statut: 'non_conforme', commentaire: 'MFA absente' } }, ctx)
    expect(res.isError).toBeUndefined()
    // Existence bornée à l'org, ancre FIXE CONFORMITE.
    expect(conformiteCount.mock.calls[0][0].where).toMatchObject({ id: 'cf1', organizationId: 'orgA' })
    const data = proposalCreate.mock.calls[0][0].data
    expect(data).toMatchObject({ type: 'conformite', targetType: 'CONFORMITE', targetId: 'cf1', statut: 'EN_ATTENTE' })
    expect(data.payload).toMatchObject({ ref: 'A.5.1', statut: 'non_conforme', commentaire: 'MFA absente' })
    expect(parse(res)).toMatchObject({ proposalId: 'prop4', statut: 'EN_ATTENTE' })
  })

  it('référentiel hors organisation → isError, aucune écriture', async () => {
    conformiteCount.mockResolvedValue(0)
    const res = await proposeConformiteTool.handler({ targetId: 'nope', conformite: { ref: 'A.5.1', statut: 'conforme' } }, ctx)
    expect(res.isError).toBe(true)
    expect(proposalCreate).not.toHaveBeenCalled()
  })

  it('statut inconnu → isError (ref + statut connu requis)', async () => {
    conformiteCount.mockResolvedValue(1)
    const res = await proposeConformiteTool.handler({ targetId: 'cf1', conformite: { ref: 'A.5.1', statut: 'BOF' } }, ctx)
    expect(res.isError).toBe(true)
    expect(proposalCreate).not.toHaveBeenCalled()
  })
})

describe('import historique MCP', () => {
  it('prévisualise sans déposer de proposition ni créer de risque', async () => {
    const res = await previewAnalysisImportTool.handler({
      import: { analysis: { title: 'PRA' }, risks: [{ externalId: 'R-1', title: 'Indisponibilité' }] },
    }, ctx)

    expect(res.isError).toBeUndefined()
    expect(parse(res)).toMatchObject({ valid: true, created: { risks: 1 } })
    expect(proposalCreate).not.toHaveBeenCalled()
    expect(risqueCreate).not.toHaveBeenCalled()
  })

  it('dépose l’import sur une analyse de la bonne organisation sans créer les objets métier', async () => {
    analyseCount.mockResolvedValue(1)
    proposalCreate.mockResolvedValue({ id: 'prop-import', statut: 'EN_ATTENTE' })

    const res = await proposeAnalysisImportTool.handler({
      analyseId: 'an1',
      import: { analysis: { title: 'PRA' }, risks: [{ externalId: 'R-1', title: 'Indisponibilité' }] },
    }, ctx)

    expect(res.isError).toBeUndefined()
    expect(analyseCount.mock.calls[0][0].where).toMatchObject({ id: 'an1', organizationId: 'orgA' })
    expect(proposalCreate.mock.calls[0][0].data).toMatchObject({
      organizationId: 'orgA', type: 'analysis_import', targetType: 'ANALYSE', targetId: 'an1', statut: 'EN_ATTENTE',
    })
    expect(risqueCreate).not.toHaveBeenCalled()
  })

  // B-IMP-73 : paquet v3 (contenu des ateliers EBIOS RM).
  it('aperçu d’un paquet v3 : volumes des ateliers et références orphelines résumés', async () => {
    const res = await previewAnalysisImportTool.handler({
      import: { analysis: { title: 'Dossier EBIOS' }, businessValues: [{ externalId: 'VM_01', title: 'Paiements' }], supportAssets: [{ externalId: 'BS_01', title: 'Serveur', businessValueExternalIds: ['VM_99'] }] },
    }, ctx)
    const j = parse(res)
    expect(j.ateliers.counts).toMatchObject({ businessValues: 1, supportAssets: 1 })
    expect(j.ateliers.warnings).toContain('support_asset_business_value_not_found:VM_99')
  })
  it('import dans une analyse EXISTANTE avec contenu d’ateliers : refusé explicitement (jamais ignoré en silence), renvoi vers propose_nouvelle_analyse', async () => {
    analyseCount.mockResolvedValue(1)
    const res = await proposeAnalysisImportTool.handler({
      analyseId: 'an1', import: { analysis: { title: 'PRA' }, businessValues: [{ externalId: 'VM_01', title: 'Paiements' }] },
    }, ctx)
    expect(res.isError).toBe(true)
    expect(res.content[0].text).toContain('propose_nouvelle_analyse')
    expect(proposalCreate).not.toHaveBeenCalled()
  })
})

describe('propose_risk — échelle de l’organisation', () => {
  it('5 niveaux acceptés si l’échelle de l’organisation en a 5 ; domaine, mesures et plans déposés avec le risque', async () => {
    analyseCount.mockResolvedValue(1); proposalCreate.mockResolvedValue({ id: 'p', statut: 'EN_ATTENTE' }); scale.nbNiveaux = 5
    await proposeRiskTool.handler({ analyseId: 'an1', risque: { nom: 'Fuite', gravite: 5, vraisemblance: 4, domaine: 'CYBER', plans: [{ titre: 'AIPD', priorite: 'CRITIQUE' }] } }, ctx)
    expect(proposalCreate.mock.calls[0][0].data.payload).toMatchObject({ gravite: 5, niveauRisque: 20, domaine: 'CYBER', plans: [{ titre: 'AIPD', priorite: 'CRITIQUE', echeance: null }] })
    scale.nbNiveaux = 4
  })
})

describe('propose_projet360', () => {
  const projet = { nom: 'Espace adhérent 2027', secteur: 'Santé / Médico-social', sousSecteurs: ['sante-amc'], patternsArchi: ['EXPOSITION_INTERNET'], miseEnService: '2027-03-01' }
  it('dépose une proposition ancrée à l’organisation de la clé (jamais une autre), sans rien créer', async () => {
    proposalCreate.mockResolvedValue({ id: 'pp', statut: 'EN_ATTENTE' })
    const res = await proposeProjet360Tool.handler({ projet }, ctx)
    expect(res.isError).toBeUndefined()
    expect(proposalCreate.mock.calls[0][0].data).toMatchObject({ organizationId: 'orgA', type: 'projet360', targetType: 'ORGANISATION', targetId: 'orgA', statut: 'EN_ATTENTE' })
    expect(proposalCreate.mock.calls[0][0].data.payload).toMatchObject({ nom: 'Espace adhérent 2027', sousSecteurs: ['sante-amc'], miseEnService: '2027-03-01' })
  })
  it('sans pattern d’architecture, ou module Projets 360 désactivé : erreur, rien n’est déposé', async () => {
    expect((await proposeProjet360Tool.handler({ projet: { ...projet, patternsArchi: [] } }, ctx)).isError).toBe(true)
    orgCfg.projets360Active = false
    expect((await proposeProjet360Tool.handler({ projet }, ctx)).isError).toBe(true)
    orgCfg.projets360Active = true
    expect(proposalCreate).not.toHaveBeenCalled()
  })
})

describe('propose_nouvelle_analyse', () => {
  const paquet = { analysis: { title: 'Portail patients', methode: 'ISO_27005', secteur: 'Santé / Médico-social' }, context: { perimetre: 'Portail web' }, risks: [{ externalId: 'R1', title: 'Fuite de données' }] }
  it('dépose une proposition de création ancrée à l’organisation de la clé, paquet assaini et origine tracée', async () => {
    proposalCreate.mockResolvedValue({ id: 'pn', statut: 'EN_ATTENTE' })
    const res = await proposeNouvelleAnalyseTool.handler({ import: { ...paquet, organizationId: 'orgB' }, origine: 'ANALYSE_HISTORIQUE' }, ctx)
    expect(res.isError).toBeUndefined()
    const data = proposalCreate.mock.calls[0][0].data
    expect(data).toMatchObject({ organizationId: 'orgA', type: 'analysis_create', targetType: 'ORGANISATION', targetId: 'orgA', statut: 'EN_ATTENTE' })
    expect(data.payload).toMatchObject({ origine: 'ANALYSE_HISTORIQUE', analysis: { title: 'Portail patients', methode: 'ISO_27005' }, risks: [{ externalId: 'R1' }] })
    expect(data.payload.idempotencyKey).toMatch(/^mcp-new-/)
    expect(JSON.stringify(data.payload)).not.toContain('orgB')
  })
  it('origine par défaut : expression de besoins ; paquet invalide → erreur, rien n’est déposé', async () => {
    proposalCreate.mockResolvedValue({ id: 'pn', statut: 'EN_ATTENTE' })
    await proposeNouvelleAnalyseTool.handler({ import: paquet }, ctx)
    expect(proposalCreate.mock.calls[0][0].data.payload.origine).toBe('EXPRESSION_BESOINS')
    proposalCreate.mockReset()
    expect((await proposeNouvelleAnalyseTool.handler({ import: { analysis: {} } }, ctx)).isError).toBe(true)
    expect(proposalCreate).not.toHaveBeenCalled()
  })
})

describe('propose_pssi', () => {
  const pssi = { titre: 'PSSI groupe', version: '3.2', exigences: [{ ref: 'PSSI-01', nom: 'Gestion des accès', categorie: 'Accès' }] }
  it('dépose une proposition PSSI ancrée à l’organisation (référentiel PSSI assaini)', async () => {
    proposalCreate.mockResolvedValue({ id: 'ps', statut: 'EN_ATTENTE' })
    const res = await proposePssiTool.handler({ pssi }, ctx)
    expect(res.isError).toBeUndefined()
    const data = proposalCreate.mock.calls[0][0].data
    expect(data).toMatchObject({ organizationId: 'orgA', type: 'pssi', targetType: 'ORGANISATION', targetId: 'orgA' })
    expect(data.payload.referentiel).toMatchObject({ code: 'PSSI-3-2', type: 'PSSI', nom: 'PSSI groupe' })
  })
  it('sans exigence, code déjà pris ou module conformité inactif : erreur, rien n’est déposé', async () => {
    expect((await proposePssiTool.handler({ pssi: { ...pssi, exigences: [] } }, ctx)).isError).toBe(true)
    referentielCount.mockResolvedValueOnce(1)
    const pris = await proposePssiTool.handler({ pssi }, ctx)
    expect(pris.isError).toBe(true); expect(pris.content[0].text).toContain('code_existant')
    orgCfg.conformiteActive = false
    expect((await proposePssiTool.handler({ pssi }, ctx)).isError).toBe(true)
    orgCfg.conformiteActive = true
    expect(proposalCreate).not.toHaveBeenCalled()
  })
})

describe('tampon MCP : nature, expiration, idempotence', () => {
  it('dépôt unitaire : nature UNITAIRE, échéance à 30 jours, clé d’idempotence générée', async () => {
    analyseCount.mockResolvedValue(1)
    proposalCreate.mockResolvedValue({ id: 'pt', statut: 'EN_ATTENTE', expiresAt: new Date() })
    const avant = Date.now()
    await proposeRiskTool.handler({ analyseId: 'an1', risque: { nom: 'X' } }, ctx)
    const data = proposalCreate.mock.calls[0][0].data
    expect(data.nature).toBe('UNITAIRE')
    expect(data.idempotencyKey).toMatch(/^mcp-[A-Za-z0-9-]{8,}$/)
    const ecart = new Date(data.expiresAt).getTime() - avant
    expect(ecart).toBeGreaterThanOrEqual(30 * 86_400_000 - 1000)
    expect(ecart).toBeLessThanOrEqual(30 * 86_400_000 + 5000)
  })

  it('dépôt d’un lot (import d’analyse) : nature LOT, clé du client conservée', async () => {
    analyseCount.mockResolvedValue(1)
    proposalCreate.mockResolvedValue({ id: 'pl', statut: 'EN_ATTENTE' })
    await proposeAnalysisImportTool.handler({ analyseId: 'an1', idempotencyKey: 'lot-client-0001', import: { analysis: { title: 'T' }, risks: [{ externalId: 'R1', title: 'R' }] } }, ctx)
    expect(proposalCreate.mock.calls[0][0].data).toMatchObject({ nature: 'LOT', idempotencyKey: 'lot-client-0001', organizationId: 'orgA' })
  })

  it('clé d’idempotence invalide → erreur stable, aucune écriture', async () => {
    analyseCount.mockResolvedValue(1)
    const res = await proposeMeasureTool.handler({ analyseId: 'an1', idempotencyKey: 'cle invalide !', mesure: { nom: 'MFA' } }, ctx)
    expect(res.isError).toBe(true)
    expect(res.content[0].text).toBe('idempotence_invalide')
    expect(proposalCreate).not.toHaveBeenCalled()
  })

  it('même clé déjà déposée dans l’organisation (P2002) → renvoie la proposition existante, sans doublon', async () => {
    analyseCount.mockResolvedValue(1)
    proposalCreate.mockRejectedValue(Object.assign(new Error('unique'), { code: 'P2002' }))
    proposalFindUnique.mockResolvedValue({ id: 'existante', statut: 'EN_ATTENTE', expiresAt: null, type: 'measure', targetType: 'ANALYSE', targetId: 'an1', payload: { nom: 'MFA', type: 'PREVENTIVE', priorite: 2, statut: 'A_FAIRE' } })
    const res = await proposeMeasureTool.handler({ analyseId: 'an1', idempotencyKey: 'rejeu-000001', mesure: { nom: 'MFA' } }, ctx)
    expect(res.isError).toBeUndefined()
    expect(parse(res)).toMatchObject({ proposalId: 'existante', statut: 'EN_ATTENTE', rejeu: true })
    // Recherche bornée à l'organisation de la clé d'API.
    expect(proposalFindUnique.mock.calls[0][0].where).toEqual({ organizationId_idempotencyKey: { organizationId: 'orgA', idempotencyKey: 'rejeu-000001' } })
  })

  it('autre erreur de base → propagée (pas avalée)', async () => {
    analyseCount.mockResolvedValue(1)
    proposalCreate.mockRejectedValue(new Error('db down'))
    await expect(proposeMeasureTool.handler({ analyseId: 'an1', mesure: { nom: 'MFA' } }, ctx)).rejects.toThrow('db down')
  })

  it('chaque outil propose_* expose un argument idempotencyKey optionnel', () => {
    for (const t of [proposeRiskTool, proposeMeasureTool, proposePlanActionTool, proposeConformiteTool, proposeAnalysisImportTool, proposeNouvelleAnalyseTool, proposeProjet360Tool, proposePssiTool]) {
      const schema = t.inputSchema as { properties: Record<string, unknown>; required?: string[] }
      expect(schema.properties.idempotencyKey).toMatchObject({ type: 'string' })
      expect(schema.required ?? []).not.toContain('idempotencyKey')
    }
  })
})

describe('tampon MCP : rejeu d’une clé d’idempotence', () => {
  const MESURE = { nom: 'MFA', type: 'PREVENTIVE', priorite: 2, statut: 'A_FAIRE' }
  const existante = (x: object) => ({ id: 'existante', statut: 'EN_ATTENTE', expiresAt: null, type: 'measure', targetType: 'ANALYSE', targetId: 'an1', payload: MESURE, ...x })
  beforeEach(() => { analyseCount.mockResolvedValue(1); proposalCreate.mockRejectedValue(Object.assign(new Error('unique'), { code: 'P2002' })) })

  it('même clé, contenu différent → idempotence_conflit', async () => {
    proposalFindUnique.mockResolvedValue(existante({ payload: { ...MESURE, nom: 'Autre' } }))
    const res = await proposeMeasureTool.handler({ analyseId: 'an1', idempotencyKey: 'rejeu-000001', mesure: MESURE }, ctx)
    expect(res.isError).toBe(true); expect(res.content[0].text).toBe('idempotence_conflit')
  })
  it('même clé, même ancre absente (autre analyse) → idempotence_conflit', async () => {
    proposalFindUnique.mockResolvedValue(existante({ targetId: 'an9' }))
    const res = await proposeMeasureTool.handler({ analyseId: 'an1', idempotencyKey: 'rejeu-000001', mesure: MESURE }, ctx)
    expect(res.content[0].text).toBe('idempotence_conflit')
  })
  it('proposition existante rejetée ou expirée → idempotence_cle_consommee', async () => {
    for (const statut of ['REJETEE', 'EXPIREE']) {
      proposalFindUnique.mockResolvedValue(existante({ statut }))
      const res = await proposeMeasureTool.handler({ analyseId: 'an1', idempotencyKey: 'rejeu-000001', mesure: MESURE }, ctx)
      expect(res.isError).toBe(true); expect(res.content[0].text).toBe('idempotence_cle_consommee')
    }
  })
  it('existante acceptée, même contenu → rejeu (statut ACCEPTEE renvoyé)', async () => {
    proposalFindUnique.mockResolvedValue(existante({ statut: 'ACCEPTEE' }))
    const res = await proposeMeasureTool.handler({ analyseId: 'an1', idempotencyKey: 'rejeu-000001', mesure: MESURE }, ctx)
    expect(parse(res)).toMatchObject({ proposalId: 'existante', statut: 'ACCEPTEE', rejeu: true })
  })
})

describe('propose_* : RBAC des analyses et arguments stricts (MCP-1, MCP-15)', () => {
  const analyste = { ...ctx, acteur: { userId: 'u9', role: 'ANALYSTE' as const } }
  it('propose_risk / propose_measure / propose_analysis_import : l’analyse doit être visible du créateur de la clé', async () => {
    analyseCount.mockResolvedValue(0)
    expect((await proposeRiskTool.handler({ analyseId: 'a1', risque: { nom: 'X' } }, analyste)).isError).toBe(true)
    expect((await proposeMeasureTool.handler({ analyseId: 'a1', mesure: { nom: 'X' } }, analyste)).isError).toBe(true)
    expect((await proposeAnalysisImportTool.handler({ analyseId: 'a1', import: { analysis: { title: 'T' } } }, analyste)).isError).toBe(true)
    for (const call of analyseCount.mock.calls) {
      expect(call[0].where).toMatchObject({ id: 'a1', organizationId: 'orgA' })
      expect(call[0].where.AND[0].OR).toEqual(expect.arrayContaining([{ userId: 'u9' }]))
    }
    expect(proposalCreate).not.toHaveBeenCalled()
  })
  it('propose_plan_action ancré à une ANALYSE : même filtre', async () => {
    analyseCount.mockResolvedValue(0)
    const r = await proposePlanActionTool.handler({ targetType: 'ANALYSE', targetId: 'a1', planAction: { titre: 'P' } }, analyste)
    expect(r.isError).toBe(true)
    expect(analyseCount.mock.calls[0][0].where.AND[0].OR).toEqual(expect.arrayContaining([{ userId: 'u9' }]))
  })
  it('argument inconnu refusé explicitement (guardArgs), aucune écriture', async () => {
    analyseCount.mockResolvedValue(1)
    const r = await proposeRiskTool.handler({ analyseId: 'a1', risk: { nom: 'X' } }, ctx)
    expect(r.isError).toBe(true)
    expect(r.content[0].text).toMatch(/^argument_inconnu: risk/)
    for (const t of [proposeProjet360Tool, proposeNouvelleAnalyseTool, proposePssiTool, proposeMeasureTool, proposePlanActionTool, proposeConformiteTool, proposeAnalysisImportTool]) {
      expect((await t.handler({ inconnu: 1 }, ctx)).content[0].text, t.name).toMatch(/^argument_inconnu/)
    }
    expect(proposalCreate).not.toHaveBeenCalled()
  })
})

describe('propose_conformite : ancre documentée (MCP-8)', () => {
  it('la description renvoie à l’identifiant fourni par read_conformite', () => {
    expect(proposeConformiteTool.description).toMatch(/read_conformite/)
  })
})

describe('propose_plan_action / propose_conformite : ancre de domaine lisible (module actif + droit de lecture)', () => {
  const avec = (cfg: Record<string, unknown>) => Object.assign(orgCfg, { registreRisquesActive: true, conformiteActive: true, controlePermanentActive: true, auditInterneActive: true, incidentsActive: true }, cfg)
  it('module inactif : même réponse qu’une ancre introuvable, aucune lecture de l’ancre', async () => {
    avec({ registreRisquesActive: false })
    riskItemCount.mockResolvedValue(1)
    const r = await proposePlanActionTool.handler({ targetType: 'RISQUE', targetId: 'r1', planAction: { titre: 'P' } }, ctx)
    expect(r.content[0].text).toBe('ancre_introuvable')
    expect(riskItemCount).not.toHaveBeenCalled()
    avec({})
  })
  it('rôle sans lecture de la conformité (LECTEUR) : ancre_introuvable, pour propose_conformite et propose_plan_action', async () => {
    avec({})
    conformiteCount.mockResolvedValue(1)
    const lecteur = { ...ctx, acteur: { userId: 'u9', role: 'LECTEUR' as const } }
    expect((await proposeConformiteTool.handler({ targetId: 'c1', conformite: { ref: 'A.5.1', statut: 'conforme' } }, lecteur)).content[0].text).toBe('ancre_introuvable')
    expect((await proposePlanActionTool.handler({ targetType: 'CONFORMITE', targetId: 'c1', planAction: { titre: 'P' } }, lecteur)).content[0].text).toBe('ancre_introuvable')
    expect(conformiteCount).not.toHaveBeenCalled()
    expect(proposalCreate).not.toHaveBeenCalled()
  })
})
