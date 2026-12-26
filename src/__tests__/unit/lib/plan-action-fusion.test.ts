// Une action = une ligne (docs/specs/plan-action-unique.md, R3) : fusion des lignes d'un même plan et des objets couverts, pur.
import { describe, expect, it } from 'vitest'
import {
  enrichirActions, filterActionItems, fusionnerPlans, normalizeAuditConstat, normalizeConformiteTraitement, normalizeControleAnomalie,
  normalizeIncident, normalizeLinkedPlanAction, normalizeMesure, normalizeRiskAction, porteCle, summarizeActionItems, type ActionItem, type DetailPlan, type OrigineAction,
} from '@/lib/action-items'
import { listerActionsPage, lireFiltresActions } from '@/lib/action-items-liste'
import { feuilleDeRouteStrategie } from '@/lib/strategie-feuille-route'

const NOW = new Date('2026-12-26T00:00:00Z')
const T = new Date('2026-12-01T00:00:00Z')
const plan = { id: 'p1', titre: 'Déployer le MFA', porteur: 'Alice', statut: 'EN_COURS', priorite: 'CRITIQUE' }
const risque = { ...normalizeRiskAction({ ...plan, intitule: plan.titre, responsable: 'Alice', riskItemId: 'r1' }, { lien: '/registre?item=r1' }), planActionId: 'p1' }
const conf = { ...normalizeConformiteTraitement({ ...plan, intitule: plan.titre, responsable: 'Alice' }, { lien: '/conformite/socle?ref=ISO' }), planActionId: 'p1' }
const o = (origine: OrigineAction['origine'], libelle: string, lien: string | null) => ({ origine, libelle, lien })
const lien = (type: string, targetId: string, ref: string | null = null, createdAt = T) => ({ type, targetId, ref, createdAt })
const detail = (liens: DetailPlan['liens'], ajustements: DetailPlan['ajustements'] = []) => new Map([['p1', { id: 'p1', liens, ajustements }]])
const origines = new Map([
  ['RISQUE|r1|', o('risque', 'Vol de comptes', '/registre?item=r1')],
  ['CONFORMITE|ISO|A.5', o('conformite', 'ISO A.5', '/conformite/socle?ref=ISO')],
  ['AUDIT|c1|', o('audit', 'Constat 1', '/audit?mission=m1')],
  ['AUDIT|c2|', o('regulateur', 'Constat 2', '/audit?mission=m1')],
])
const rien = { porteurSeul: new Set<string>(), parents: new Map<string, string>() }

describe('fusionnerPlans', () => {
  it('risque + conformité : une seule ligne, id de l’origine principale conservé, deux origines', () => {
    const r = fusionnerPlans([risque, conf], detail([lien('CONFORMITE', 'ISO', 'A.5'), lien('RISQUE', 'r1')]), origines, rien)
    expect(r).toHaveLength(1)
    expect(r[0]).toMatchObject({ id: 'RISK_ACTION:p1', origine: 'risque', lien: '/registre?item=r1', priorite: 'CRITIQUE', planActionId: 'p1' })
    expect(r[0].origines).toEqual([o('risque', 'Vol de comptes', '/registre?item=r1'), o('conformite', 'ISO A.5', '/conformite/socle?ref=ISO')])
    expect(summarizeActionItems(r, NOW).total).toBe(1)
  })
  it('titre, priorité, entité, responsable, échéance et statut viennent de l’action, jamais de la première ligne', () => {
    const d = new Map([['p1', { id: 'p1', liens: [lien('CONFORMITE', 'ISO', 'A.5')], ajustements: [], titre: 'Titre de l’action', description: 'D', porteur: 'Zoé', entite: 'DSI', entiteId: 'e1', echeance: NOW, statut: 'A_FAIRE', priorite: 'CRITIQUE' }]])
    expect(fusionnerPlans([conf], d, origines, rien)[0]).toMatchObject({ id: 'CONFORMITE:p1', titre: 'Titre de l’action', description: 'D', porteur: 'Zoé', entite: 'DSI', entiteId: 'e1', echeance: NOW, statut: 'A_FAIRE', priorite: 'CRITIQUE' })
  })
  it('origine illisible : non nommée', () => {
    const r = fusionnerPlans([risque], detail([lien('RISQUE', 'r1'), lien('RISQUE_ANALYSE', 'secret', 'a-privee')]), origines, rien)
    expect(r[0].origines).toHaveLength(1)
    expect(JSON.stringify(r)).not.toMatch(/secret|a-privee/)
  })
  it('action réduite au porteur : aucune origine nommée', () => {
    const r = fusionnerPlans([{ ...risque, lien: null }], detail([lien('RISQUE', 'r1')]), origines, { ...rien, porteurSeul: new Set(['RISK_ACTION:p1']) })
    expect(r[0].origines).toEqual([o('risque', '', null)])
  })
  it('compte les ajustements ; une ligne hors plan n’en a pas', () => {
    const autre = normalizeMesure({ id: 'm9', nom: 'Autre' })
    const r = fusionnerPlans([risque, autre], detail([lien('RISQUE', 'r1')], [
      { statut: 'PROPOSE', vuLe: null, createdAt: NOW }, { statut: 'RETENU', vuLe: NOW, createdAt: NOW },
    ]), origines, rien)
    expect(r.map(i => i.ajustements)).toEqual([{ total: 2, nouveaux: 1, proposes: 1 }, { total: 0, nouveaux: 0, proposes: 0 }])
    expect(r.map(i => i.planActionId)).toEqual(['p1', null])
    expect(r[1].origines).toEqual([o('risque', 'Autre', null)])
  })

  describe('couverture exacte', () => {
    const constat = normalizeAuditConstat({ id: 'c1', intitule: 'Constat 1' })
    const incident = normalizeIncident({ id: 'i1', intitule: 'Incident 1' })!
    const anomalie = normalizeControleAnomalie({ id: 'e1', controleNom: 'Sauvegardes' })
    const mesure = normalizeMesure({ id: 'me1', nom: 'MFA' })
    const parents = new Map([['CONTROLE:e1', 'ctl1'], ['MESURE:me1', 'a1']])
    const lignes = [risque, constat, incident, anomalie, mesure]
    const ids = (d: Map<string, DetailPlan>) => fusionnerPlans(lignes, d, origines, { ...rien, parents }).map(i => i.id)

    it('constat, incident, anomalie et mesure couverts : plus de ligne à eux', () => {
      expect(ids(detail([lien('RISQUE', 'r1'), lien('AUDIT', 'c1'), lien('INCIDENT', 'i1'), lien('CONTROLE', 'ctl1', 'e1'), lien('ANALYSE', 'a1', 'me1')]))).toEqual(['RISK_ACTION:p1'])
    })
    it('lien ancien sans ref, ou ref d’un autre parent : la ligne reste', () => {
      expect(ids(detail([lien('RISQUE', 'r1'), lien('CONTROLE', 'ctl1'), lien('ANALYSE', 'a1')]))).toEqual(['RISK_ACTION:p1', 'AUDIT:c1', 'INCIDENT:i1', 'CONTROLE:e1', 'MESURE:me1'])
      expect(ids(detail([lien('CONTROLE', 'autre', 'e1'), lien('ANALYSE', 'autre', 'me1')]))).toContain('CONTROLE:e1')
    })
    it('action non visible (absente des lignes) : le constat garde sa ligne', () => {
      expect(fusionnerPlans([constat], detail([lien('AUDIT', 'c1')]), origines, rien).map(i => i.id)).toEqual(['AUDIT:c1'])
    })
    it('lien apporté par un ajustement encore proposé : la ligne reste jusqu’à l’accord', () => {
      const aj = (statut: string) => [{ statut, vuLe: null, createdAt: NOW, lienType: 'AUDIT', lienTargetId: 'c1', lienRef: null }]
      expect(ids(detail([lien('AUDIT', 'c1', null, NOW)], aj('PROPOSE')))).toContain('AUDIT:c1')
      expect(ids(detail([lien('AUDIT', 'c1', null, NOW)], aj('RETENU')))).not.toContain('AUDIT:c1')
    })
    it('un plan lié à un constat du régulateur prend l’origine « régulateur »', () => {
      const p = normalizeLinkedPlanAction(plan, 'audit', { lien: '/audit?mission=m1' })
      expect(fusionnerPlans([p], detail([lien('AUDIT', 'c2')]), origines, rien)[0]).toMatchObject({ id: 'PLAN_ACTION:p1', origine: 'regulateur', planActionId: 'p1' })
    })
  })
})

describe('filtres, facettes et axes', () => {
  const fusion = () => fusionnerPlans([risque, conf], detail([lien('RISQUE', 'r1'), lien('CONFORMITE', 'ISO', 'A.5')]), origines, rien)
  it('l’action est trouvée par chacune de ses origines (facette, catégorie, colonne)', () => {
    const items = enrichirActions(fusion(), new Map(), new Map())
    for (const origine of ['risque', 'conformite'] as const) expect(filterActionItems(items, { origine }, NOW)).toHaveLength(1)
    expect(filterActionItems(items, { origine: 'audit' }, NOW)).toHaveLength(0)
    expect(filterActionItems(items, { categorie: 'CONFORMITE' }, NOW)).toHaveLength(1)
    const page = (q: string) => listerActionsPage(items, lireFiltresActions(new URLSearchParams(q)), { page: 1, taille: 50, tri: 'defaut', ordre: 'asc', q: '' }, [], NOW)
    expect(page('').valeurs.origine).toEqual(['conformite', 'risque'])
    expect(page(`col=${encodeURIComponent('{"origine":["conformite"]}')}`).items).toHaveLength(1)
    expect(page(`col=${encodeURIComponent('{"origine":["audit"]}')}`).items).toHaveLength(0)
    expect(page('').synthese.total).toBe(1)
  })
  it('les axes rattachés sous une autre clé du même plan, ou sous l’objet couvert, sont fusionnés', () => {
    const constat = normalizeAuditConstat({ id: 'c1', intitule: 'Constat 1' })
    const items = fusionnerPlans([risque, constat], detail([lien('RISQUE', 'r1'), lien('AUDIT', 'c1')]), origines, rien)
    const axe = (id: string) => [{ strategieId: 's', strategieTitre: 'S', axeId: id, axeTitre: id }]
    const [it0] = enrichirActions(items, new Map(), new Map([['CONFORMITE:p1', axe('x1')], ['PLAN_ACTION:p1', axe('x1')], ['AUDIT:c1', axe('x2')]]))
    expect(it0.axes?.map(a => a.axeId).sort()).toEqual(['x1', 'x2'])
    expect(porteCle(it0, 'AUDIT', 'c1')).toBe(true)
    expect(porteCle(it0, 'PLAN_ACTION', 'p1')).toBe(true)
    expect(porteCle(it0, 'AUDIT', 'c2')).toBe(false)
  })
  it('feuille de route d’une stratégie : retrouvée par une autre clé, comptée une fois', () => {
    const [it0] = fusion() as ActionItem[]
    const f = feuilleDeRouteStrategie({ axes: [{ id: 'x', titre: 'X', objectifs: [], rattachements: [{ sourceType: 'CONFORMITE', sourceId: 'p1' }, { sourceType: 'RISK_ACTION', sourceId: 'p1' }] }] }, [it0], NOW)
    expect(f.global.total).toBe(1)
  })
})
