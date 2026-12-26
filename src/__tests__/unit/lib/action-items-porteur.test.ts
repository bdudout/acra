// Recette 2026-12-16 (couloir D KO-3/KO-4, couloir C KO-4) : toute action dont la personne est PORTEUSE apparaît dans
// « Mes actions », quelle que soit l'origine, sans élargir ce que le rôle peut lire (ni description, ni lien illisible).
import { beforeEach, describe, expect, it, vi } from 'vitest'

const m = vi.hoisted(() => ({
  analyseFindMany: vi.fn(), mesureFindMany: vi.fn(), planFindMany: vi.fn(),
  traitementFindMany: vi.fn(), constatFindMany: vi.fn(), executionFindMany: vi.fn(), incidentFindMany: vi.fn(),
  userFindUnique: vi.fn(), riskItemFindMany: vi.fn(), rattachementFindMany: vi.fn(), axeFindMany: vi.fn(),
}))
vi.mock('@/lib/prisma', () => ({ prisma: {
  analyse: { findMany: m.analyseFindMany }, mesure: { findMany: m.mesureFindMany },
  planAction: { findMany: m.planFindMany }, conformiteTraitement: { findMany: m.traitementFindMany },
  auditConstat: { findMany: m.constatFindMany }, controleExecution: { findMany: m.executionFindMany },
  incident: { findMany: m.incidentFindMany }, user: { findUnique: m.userFindUnique },
  riskItem: { findMany: m.riskItemFindMany }, rattachementStrategique: { findMany: m.rattachementFindMany }, axeStrategique: { findMany: m.axeFindMany },
} }))

import { gatherActionItems } from '@/lib/action-items.server'
import { actionPorteurSeul, type ActionItem } from '@/lib/action-items'
import { filtrerMesActions } from '@/lib/mes-actions'
import { contenuRecap } from '@/lib/recap-mes-actions'

const modules = { incidentsActive: false, controlePermanentActive: false, auditInterneActive: false, registreRisquesActive: false, conformiteActive: false }
const metier = { userId: 'u-metier', role: 'METIER' as const, scope: { visibleOrgIds: ['org'], isSuperAdmin: false } }
const moi = { name: 'Rémi Metier', email: 'rcd.metier@example.test' }
const echeance = new Date('2026-12-20T00:00:00Z')

type Where = Record<string, unknown> & { id?: { notIn?: string[]; in?: string[] }; OR?: unknown }

beforeEach(() => {
  vi.clearAllMocks()
  m.userFindUnique.mockResolvedValue(moi)
  // Analyses lisibles (requête analyseWhereClause, avec OR) : aucune ; analyses « étrangères » de l'org (id.notIn) : a-privee.
  m.analyseFindMany.mockImplementation(async ({ where }: { where: Where }) => {
    if (where.id?.notIn) return [{ id: 'a-privee' }]
    return []
  })
  m.mesureFindMany.mockImplementation(async ({ where }: { where: { analyseId: { in: string[] } } }) =>
    where.analyseId.in.includes('a-privee')
      ? [
          { id: 'me1', nom: 'Durcir le VPN', description: 'détail secret de l’analyse', statut: 'A_FAIRE', priorite: 1, responsable: 'rcd.metier@example.test', entite: null, entiteId: null, echeance, analyseId: 'a-privee' },
          { id: 'me2', nom: 'Mesure d’un autre', description: 'secret 2', statut: 'A_FAIRE', priorite: 1, responsable: 'Rémi Metierx', entite: null, entiteId: null, echeance, analyseId: 'a-privee' },
        ]
      : [],
  )
  m.planFindMany.mockImplementation(async ({ where }: { where: { liens?: { some?: { type?: string; ref?: { in?: string[] } } } } }) => {
    const some = where.liens?.some
    if (some?.type === 'RISQUE_ANALYSE' && some.ref?.in?.includes('a-privee'))
      return [{ id: 'pa1', titre: 'Plan du risque R1', description: 'secret plan', porteur: 'RCD.Metier@example.test', porteurId: 'u-metier', entite: null, entiteId: null, echeance, statut: 'EN_COURS', priorite: 'MAJEUR', liens: [{ targetId: 'r1', ref: 'a-privee' }] }]
    if (some?.type === 'CONFORMITE')
      return [{ id: 'pc1', titre: 'Corriger l’écart A.5.1', description: 'secret conf', porteur: 'Remi Metier', porteurId: 'u-metier', echeance, statut: 'A_FAIRE', liens: [{ targetId: 'ISO27001', ref: 'A.5.1' }] }]
    return []
  })
  m.traitementFindMany.mockResolvedValue([
    { id: 'ct1', intitule: 'Plan d’action conformité', description: 'secret traitement', responsable: 'rcd.metier@example.test', echeance, statut: 'EN_COURS', referentiel: 'ISO27001', refs: ['A.8.1'] },
    { id: 'ct2', intitule: 'Action d’un autre', description: null, responsable: 'Bob', echeance, statut: 'EN_COURS', referentiel: 'ISO27001', refs: [] },
  ])
})

describe('gatherActionItems — actions dont la personne est porteuse (analyse non lisible)', () => {
  it('METIER porteur d’une mesure et d’un plan d’un risque d’analyse privée : présents, réduits à l’action', async () => {
    const items = await gatherActionItems('org', modules, metier)
    const ids = items.map(i => i.id).sort()
    expect(ids).toEqual(['MESURE:me1', 'PLAN_ACTION:pa1'])
    for (const it of items) {
      expect(it.lien).toBeNull()
      expect(it.description).toBeNull()
      expect(it.lecture).toBe(true)
      expect(it.riskItemId).toBeNull()
    }
    expect(items.find(i => i.id === 'MESURE:me1')).toMatchObject({ titre: 'Durcir le VPN', echeance, statut: 'A_FAIRE', porteur: 'rcd.metier@example.test' })
    expect(JSON.stringify(items)).not.toContain('secret')
    // Requêtes bornées à l'org, hors corbeille et hors analyses déjà lisibles, préfiltrées sur l'identité.
    const etrangeres = m.analyseFindMany.mock.calls.find(([q]) => (q as { where: Where }).where.id?.notIn)?.[0] as { where: Where }
    expect(etrangeres.where).toMatchObject({ organizationId: 'org', deletedAt: null, id: { notIn: [] } })
    const mesQ = m.mesureFindMany.mock.calls.find(([q]) => q.where.analyseId.in.includes('a-privee'))?.[0]
    // Mesure d'une analyse fermée : par l'adresse exacte seulement, jamais par le nom.
    expect(mesQ.where.responsable).toEqual({ contains: 'rcd.metier@example.test', mode: 'insensitive' })
    expect(mesQ.where.OR).toBeUndefined()
  })

  it('EMAIL_SEUL : un plan qui désigne son compte reste le sien, quel que soit le texte ; requête par compte, jamais par nom', async () => {
    const items = await gatherActionItems('org', { ...modules, conformiteActive: true }, { ...metier, correspondance: 'EMAIL_SEUL' })
    expect(items.map(i => i.id).sort()).toEqual(['CONFORMITE:ct1', 'CONFORMITE:pc1', 'MESURE:me1', 'PLAN_ACTION:pa1'])
    const q = m.planFindMany.mock.calls.map(([x]) => x.where).filter(w => 'porteurId' in w)
    expect(q.map(w => [w.organizationId, w.porteurId, w.OR])).toEqual([['org', 'u-metier', undefined], ['org', 'u-metier', undefined]])
  })

  it('sans identité connue : seuls les plans qui désignent son compte', async () => {
    m.userFindUnique.mockResolvedValue({ name: null, email: null })
    const items = await gatherActionItems('org', { ...modules, conformiteActive: true }, metier)
    expect(items.map(i => i.id).sort()).toEqual(['CONFORMITE:pc1', 'PLAN_ACTION:pa1'])
    expect(m.traitementFindMany).not.toHaveBeenCalled()
  })

  it('analyse lisible (ANALYSTE propriétaire) : pas de double chargement, lien et description conservés', async () => {
    m.analyseFindMany.mockImplementation(async ({ where }: { where: Where }) => (where.id?.notIn ? [] : [{ id: 'a-privee', scenariosStrategiques: [] }]))
    const items = await gatherActionItems('org', modules, { ...metier, role: 'ANALYSTE' })
    expect(items.filter(i => i.id === 'MESURE:me1')).toHaveLength(1)
    expect(items.find(i => i.id === 'MESURE:me1')).toMatchObject({ description: 'détail secret de l’analyse', lien: '/analyses/a-privee/atelier/5?tab=mesures#mesure-me1' })
  })
})

describe('gatherActionItems — conformité confiée à un rôle qui ne lit pas la conformité', () => {
  it('METIER : seules ses actions de conformité, sans description ni lien', async () => {
    const items = await gatherActionItems('org', { ...modules, conformiteActive: true }, metier)
    const conf = items.filter(i => i.source === 'CONFORMITE')
    expect(conf.map(i => i.id).sort()).toEqual(['CONFORMITE:ct1', 'CONFORMITE:pc1'])
    expect(conf.every(i => i.lien === null && i.description === null && i.lecture)).toBe(true)
    expect(JSON.stringify(items)).not.toContain('Action d’un autre')
  })

  it('RSSI (lit la conformité) : toutes les actions de conformité, liens conservés', async () => {
    const items = await gatherActionItems('org', { ...modules, conformiteActive: true }, { ...metier, role: 'RSSI' })
    expect(items.filter(i => i.source === 'CONFORMITE').map(i => i.id).sort()).toEqual(['CONFORMITE:ct1', 'CONFORMITE:ct2', 'CONFORMITE:pc1'])
    expect(items.find(i => i.id === 'CONFORMITE:ct1')?.lien).toContain('/conformite/socle')
  })

  it('RSSI : le plan unifié suit les analyses qu’il est habilité à voir (publiées, partagées, les siennes)', async () => {
    await gatherActionItems('org', modules, { ...metier, role: 'RSSI' })
    const lisibles = m.analyseFindMany.mock.calls[0][0].where
    expect(lisibles.OR).toEqual(expect.arrayContaining([{ statut: 'SOUMIS' }, { statut: 'APPROUVE' }, { userId: 'u-metier' }]))
  })
})

describe('actionPorteurSeul + récapitulatif e-mail (même source que « Mes actions »)', () => {
  const base: ActionItem = {
    id: 'MESURE:x', source: 'MESURE', origine: 'risque', sourceId: 'x', titre: 'Durcir le VPN', description: 'secret',
    porteur: 'rcd.metier@example.test', entite: null, entiteId: null, echeance, statut: 'A_FAIRE', priorite: 'MAJEUR',
    lien: '/analyses/a/atelier/5', riskItemId: 'r1',
  }
  it('ne garde que l’action : ni description, ni lien, ni risque lié ; consultation seule', () => {
    expect(actionPorteurSeul(base)).toMatchObject({ titre: 'Durcir le VPN', echeance, statut: 'A_FAIRE', description: null, lien: null, riskItemId: null, lecture: true })
  })
  it('le récapitulatif retient l’action du porteur, sans lien', () => {
    const miennes = filtrerMesActions([actionPorteurSeul(base)], moi)
    const recap = contenuRecap(miennes, [], 10, 30, new Date('2026-12-16T00:00:00Z'))
    expect(recap?.actions).toEqual([{ titre: 'Durcir le VPN', echeance, joursRetard: 0, lien: null }])
  })
})
