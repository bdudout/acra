// Recette 2026-12-16 (balayage actions, KO-1 / 1e) : un plan d'action unifié lié à un incident, un audit, un contrôle ou
// une analyse (liens polymorphes, créés par l'API ou par l'acceptation d'une proposition MCP) doit apparaître dans le
// plan unifié des rôles qui lisent l'objet lié, et dans « Mes actions » de son porteur (action seule si l'objet ne lui
// est pas lisible). Un test par type de lien, y compris conformité et registre (déjà couverts, non régressés).
import { beforeEach, describe, expect, it, vi } from 'vitest'

const m = vi.hoisted(() => ({
  analyseFindMany: vi.fn(), mesureFindMany: vi.fn(), planFindMany: vi.fn(),
  traitementFindMany: vi.fn(), constatFindMany: vi.fn(), executionFindMany: vi.fn(), incidentFindMany: vi.fn(),
  missionFindMany: vi.fn(), controleFindMany: vi.fn(),
  userFindUnique: vi.fn(), riskItemFindMany: vi.fn(), rattachementFindMany: vi.fn(),
}))
vi.mock('@/lib/prisma', () => ({ prisma: {
  analyse: { findMany: m.analyseFindMany }, mesure: { findMany: m.mesureFindMany },
  planAction: { findMany: m.planFindMany }, conformiteTraitement: { findMany: m.traitementFindMany },
  auditConstat: { findMany: m.constatFindMany }, auditMission: { findMany: m.missionFindMany },
  controleExecution: { findMany: m.executionFindMany }, controle: { findMany: m.controleFindMany },
  incident: { findMany: m.incidentFindMany }, user: { findUnique: m.userFindUnique },
  riskItem: { findMany: m.riskItemFindMany }, rattachementStrategique: { findMany: m.rattachementFindMany },
} }))

import { gatherActionItems } from '@/lib/action-items.server'
import { filterActionItems, type ActionItem } from '@/lib/action-items'
import { filtrerMesActions } from '@/lib/mes-actions'
import { contenuRecap } from '@/lib/recap-mes-actions'

const tous = { incidentsActive: true, controlePermanentActive: true, auditInterneActive: true, registreRisquesActive: true, conformiteActive: true }
const rssi = { userId: 'u-rssi', role: 'RSSI' as const, scope: { visibleOrgIds: ['org'], isSuperAdmin: false } }
const metier = { userId: 'u-metier', role: 'METIER' as const, scope: { visibleOrgIds: ['org'], isSuperAdmin: false } }
const moiMetier = { name: 'Rémi Metier', email: 'rcd.metier@example.test' }
const echeance = new Date('2027-03-01T00:00:00Z')

type Lien = { type: string; targetId: string; ref?: string | null }
const plan = (id: string, liens: Lien[], porteur = 'rcd.metier@example.test', porteurId: string | null = porteur.includes('@') ? 'u-metier' : null) => ({
  id, porteurId, titre: `PLAN-${id}`, description: `secret ${id}`, porteur, entite: null, entiteId: null,
  echeance, statut: 'A_FAIRE', priorite: 'MAJEUR', liens,
})
const PLANS_LIES = [
  plan('p-inc', [{ type: 'INCIDENT', targetId: 'inc1' }]),
  plan('p-mis', [{ type: 'AUDIT', targetId: 'mis1' }]),
  plan('p-cst', [{ type: 'AUDIT', targetId: 'cst1' }]),
  plan('p-ctl', [{ type: 'CONTROLE', targetId: 'ctl1' }]),
  plan('p-ana', [{ type: 'ANALYSE', targetId: 'a1' }]),
  plan('p-autre', [{ type: 'INCIDENT', targetId: 'inc1' }], 'Bob Autre'),
  // Son nom, sans compte désigné : ne lui ouvre pas une action dont l'objet ne lui est pas lisible.
  plan('p-nom', [{ type: 'CONTROLE', targetId: 'ctl1' }], 'Rémi Metier'),
]

type Where = Record<string, unknown> & { id?: { in?: string[]; notIn?: string[] }; liens?: { some?: { type?: unknown; ref?: unknown } } }

beforeEach(() => {
  vi.clearAllMocks()
  m.userFindUnique.mockResolvedValue(moiMetier)
  m.analyseFindMany.mockImplementation(async ({ where }: { where: Where }) => (where.id?.notIn ? [] : [{ id: 'a1', scenariosStrategiques: [] }]))
  m.mesureFindMany.mockResolvedValue([])
  m.traitementFindMany.mockResolvedValue([])
  m.executionFindMany.mockResolvedValue([])
  m.riskItemFindMany.mockResolvedValue([])
  m.rattachementFindMany.mockResolvedValue([])
  m.planFindMany.mockImplementation(async ({ where }: { where: Where }) => {
    const type = where.liens?.some?.type
    if (type === 'RISQUE') return [{ ...plan('p-reg', []), liens: [{ targetId: 'ri1' }] }]
    if (type === 'CONFORMITE') return [{ ...plan('p-conf', []), liens: [{ targetId: 'ISO27001', ref: 'A.5.1' }] }]
    if (type && typeof type === 'object' && (type as { in?: string[] }).in?.includes('INCIDENT')) return PLANS_LIES
    return []
  })
  // Objets liés (filtrés par organisation et par identifiant) ; la requête des incidents « actions » n'a pas de where.id.
  m.incidentFindMany.mockImplementation(async ({ where }: { where: Where }) => (where.id?.in ? [{ id: 'inc1' }] : []))
  m.missionFindMany.mockImplementation(async ({ where }: { where: Where }) => (where.id?.in?.includes('mis1') ? [{ id: 'mis1', responsable: 'Alice Audit' }] : []))
  m.constatFindMany.mockImplementation(async ({ where }: { where: Where }) =>
    where.id?.in?.includes('cst1') ? [{ id: 'cst1', missionId: 'mis2', responsableAction: 'Carl', mission: { responsable: 'Alice Audit' } }] : [])
  m.controleFindMany.mockImplementation(async ({ where }: { where: Where }) => (where.id?.in?.includes('ctl1') ? [{ id: 'ctl1', responsable: 'Claire Controle' }] : []))
})

const parId = (items: ActionItem[]) => new Map(items.map(i => [i.id, i]))

describe('gatherActionItems — plans d’action liés (un par type de lien), RSSI', () => {
  it('incident : origine « incident », lien vers la fiche', async () => {
    const it0 = parId(await gatherActionItems('org', tous, rssi)).get('PLAN_ACTION:p-inc')
    expect(it0).toMatchObject({ origine: 'incident', lien: '/incidents?incident=inc1', description: 'secret p-inc', porteur: 'rcd.metier@example.test' })
  })
  it('audit (mission ou constat) : origine « audit », lien vers la mission', async () => {
    const items = parId(await gatherActionItems('org', tous, rssi))
    expect(items.get('PLAN_ACTION:p-mis')).toMatchObject({ origine: 'audit', lien: '/audit?mission=mis1' })
    expect(items.get('PLAN_ACTION:p-cst')).toMatchObject({ origine: 'audit', lien: '/audit?mission=mis2' })
  })
  it('contrôle : origine « controle », lien vers le contrôle', async () => {
    expect(parId(await gatherActionItems('org', tous, rssi)).get('PLAN_ACTION:p-ctl')).toMatchObject({ origine: 'controle', lien: '/controles?controle=ctl1' })
  })
  it('analyse lisible : origine « risque », lien vers l’analyse', async () => {
    expect(parId(await gatherActionItems('org', tous, rssi)).get('PLAN_ACTION:p-ana')).toMatchObject({ origine: 'risque', lien: '/analyses/a1' })
  })
  it('conformité et registre : toujours présents avec leur origine (non-régression)', async () => {
    const items = parId(await gatherActionItems('org', tous, rssi))
    expect(items.get('CONFORMITE:p-conf')?.origine).toBe('conformite')
    expect(items.get('RISK_ACTION:p-reg')).toMatchObject({ origine: 'risque', lien: '/registre?item=ri1' })
  })
  it('facettes par origine et décompte : chaque plan lié compté une fois', async () => {
    const items = await gatherActionItems('org', tous, rssi)
    const now = new Date('2026-12-16T00:00:00Z')
    expect(filterActionItems(items, { origine: 'incident' }, now).map(i => i.id).sort()).toEqual(['PLAN_ACTION:p-autre', 'PLAN_ACTION:p-inc'])
    expect(filterActionItems(items, { origine: 'audit' }, now)).toHaveLength(2)
    expect(filterActionItems(items, { origine: 'controle' }, now)).toHaveLength(2)
    expect(new Set(items.map(i => i.id)).size).toBe(items.length)
  })
  it('requêtes des objets liés bornées à l’organisation', async () => {
    await gatherActionItems('org', tous, rssi)
    for (const f of [m.missionFindMany, m.controleFindMany]) expect(f.mock.calls[0][0].where).toMatchObject({ organizationId: 'org' })
    const inc = m.incidentFindMany.mock.calls.find(([q]) => (q as { where: Where }).where.id?.in)?.[0] as { where: Where }
    expect(inc.where).toMatchObject({ organizationId: 'org', id: { in: ['inc1'] } })
  })
  it('un plan lié à plusieurs origines n’apparaît qu’une fois', async () => {
    m.planFindMany.mockImplementation(async ({ where }: { where: Where }) => {
      const type = where.liens?.some?.type
      if (type === 'RISQUE') return [{ ...plan('p-multi', []), liens: [{ targetId: 'ri1' }] }]
      if (type && typeof type === 'object' && (type as { in?: string[] }).in?.includes('INCIDENT')) return [plan('p-multi', [{ type: 'INCIDENT', targetId: 'inc1' }])]
      return []
    })
    const items = await gatherActionItems('org', tous, rssi)
    expect(items.filter(i => i.sourceId === 'p-multi')).toHaveLength(1)
  })
  it('objet lié introuvable dans l’organisation : plan absent pour un non-porteur', async () => {
    m.incidentFindMany.mockResolvedValue([])
    const items = parId(await gatherActionItems('org', tous, { ...rssi }))
    expect(items.has('PLAN_ACTION:p-autre')).toBe(false)
  })
})

describe('gatherActionItems — plans d’action liés, METIER porteur', () => {
  it('« Mes actions » : chaque plan lié dont il est porteur, réduit à l’action quand l’objet ne lui est pas lisible', async () => {
    m.analyseFindMany.mockImplementation(async ({ where }: { where: Where }) => (where.id?.notIn ? [] : []))
    const items = await gatherActionItems('org', tous, metier)
    const miennes = filtrerMesActions(items, moiMetier).filter(i => i.source === 'PLAN_ACTION')
    const ids = miennes.map(i => i.id).sort()
    expect(ids).toEqual(['PLAN_ACTION:p-ana', 'PLAN_ACTION:p-cst', 'PLAN_ACTION:p-ctl', 'PLAN_ACTION:p-inc', 'PLAN_ACTION:p-mis'])
    const parI = parId(miennes)
    // Incident (module ouvert à tous les membres) : lien conservé, en consultation.
    expect(parI.get('PLAN_ACTION:p-inc')).toMatchObject({ origine: 'incident', lien: '/incidents?incident=inc1', lecture: true })
    // Audit, contrôle, analyse non lisibles : action seule (ni description, ni lien), origine conservée.
    for (const id of ['PLAN_ACTION:p-mis', 'PLAN_ACTION:p-cst', 'PLAN_ACTION:p-ctl', 'PLAN_ACTION:p-ana']) {
      expect(parI.get(id)).toMatchObject({ description: null, lien: null, lecture: true })
    }
    expect(parI.get('PLAN_ACTION:p-ctl')?.origine).toBe('controle')
    expect(parI.get('PLAN_ACTION:p-mis')?.origine).toBe('audit')
    expect(parI.get('PLAN_ACTION:p-ana')?.origine).toBe('risque')
    expect(JSON.stringify(items.filter(i => i.id !== 'PLAN_ACTION:p-inc' && i.id !== 'PLAN_ACTION:p-autre'))).not.toMatch(/secret p-(mis|cst|ctl|ana)/)
  })
  it('responsable du contrôle : plan complet', async () => {
    m.controleFindMany.mockResolvedValue([{ id: 'ctl1', responsable: 'rcd.metier@example.test' }])
    expect(parId(await gatherActionItems('org', tous, metier)).get('PLAN_ACTION:p-ctl')).toMatchObject({ lien: '/controles?controle=ctl1', description: 'secret p-ctl' })
  })
  it('module de l’objet lié désactivé : porteur seul, rien pour les autres', async () => {
    const items = parId(await gatherActionItems('org', { ...tous, incidentsActive: false }, metier))
    expect(items.get('PLAN_ACTION:p-inc')).toMatchObject({ lien: null, description: null })
    expect(items.has('PLAN_ACTION:p-autre')).toBe(false)
    m.userFindUnique.mockResolvedValue({ name: 'Rita Rssi', email: 'rssi@example.test' })
    const r = parId(await gatherActionItems('org', { ...tous, incidentsActive: false }, rssi))
    expect(r.has('PLAN_ACTION:p-inc')).toBe(false)
  })
  it('le récapitulatif e-mail retient le plan lié du porteur', async () => {
    const miennes = filtrerMesActions(await gatherActionItems('org', tous, metier), moiMetier)
    const recap = contenuRecap(miennes, [], 20, 120, new Date('2026-12-16T00:00:00Z'))
    expect(recap?.actions.map(a => a.titre)).toEqual(expect.arrayContaining(['PLAN-p-inc', 'PLAN-p-ctl', 'PLAN-p-mis']))
  })
})
