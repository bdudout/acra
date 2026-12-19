// Lot S4 : feuille de route d'une stratégie (axe × trimestre), avancement par axe — logique pure.
import { describe, expect, it } from 'vitest'
import { feuilleDeRouteStrategie, TRIMESTRES_MAX, type ActionFeuilleSource, type CadreFeuilleSource } from '@/lib/strategie-feuille-route'

const NOW = new Date('2027-05-15T00:00:00.000Z')
const cadre = (o: Partial<CadreFeuilleSource> = {}): CadreFeuilleSource => ({
  periodeDebut: '2027-01-01T00:00:00.000Z', periodeFin: '2027-12-31T00:00:00.000Z',
  axes: [
    {
      id: 'a1', titre: 'Protéger',
      objectifs: [
        { id: 'o1', titre: 'MFA généralisée', echeance: '2027-03-31T00:00:00.000Z' },
        { id: 'o2', titre: 'Segmentation', echeance: '2027-11-30T00:00:00.000Z' },
        { id: 'o3', titre: 'Sans date', echeance: null },
      ],
      rattachements: [
        { sourceType: 'AUDIT', sourceId: 'c1' }, { sourceType: 'PLAN_ACTION', sourceId: 'p1' },
        { sourceType: 'PLAN_ACTION', sourceId: 'p2' }, { sourceType: 'MESURE', sourceId: 'm-invisible' },
      ],
    },
    { id: 'a2', titre: 'Détecter', objectifs: [], rattachements: [{ sourceType: 'PLAN_ACTION', sourceId: 'p1' }] },
  ],
  ...o,
})
const actions: ActionFeuilleSource[] = [
  { source: 'AUDIT', sourceId: 'c1', titre: 'Revue des accès', statut: 'FAIT', echeance: '2027-02-10T00:00:00.000Z', porteur: 'DSI' },
  { source: 'PLAN_ACTION', sourceId: 'p1', titre: 'Déployer l’EDR', statut: 'EN_COURS', echeance: '2027-04-30T00:00:00.000Z', porteur: null },
  { source: 'PLAN_ACTION', sourceId: 'p2', titre: 'Former les équipes', statut: 'A_FAIRE', echeance: null, porteur: 'RH' },
  { source: 'CONTROLE', sourceId: 'k9', titre: 'Non rattachée', statut: 'A_FAIRE', echeance: null, porteur: null },
]

describe('feuilleDeRouteStrategie', () => {
  it('trimestres de la période de la stratégie (UTC), jalons d’objectifs et d’actions par trimestre', () => {
    const f = feuilleDeRouteStrategie(cadre(), actions, NOW)
    expect(f.trimestres.map(q => q.cle)).toEqual(['2027-T1', '2027-T2', '2027-T3', '2027-T4'])
    expect(f.tronquee).toBe(false)
    const a1 = f.axes[0]
    expect(a1.cellules['2027-T1'].map(j => j.titre)).toEqual(['Revue des accès', 'MFA généralisée'])
    expect(a1.cellules['2027-T2'].map(j => j.titre)).toEqual(['Déployer l’EDR'])
    expect(a1.cellules['2027-T4'].map(j => [j.kind, j.titre])).toEqual([['objectif', 'Segmentation']])
    expect(a1.cellules['2027-T3']).toEqual([])
  })
  it('sans échéance : colonne dédiée (actions et objectifs)', () => {
    const a1 = feuilleDeRouteStrategie(cadre(), actions, NOW).axes[0]
    expect(a1.sansEcheance.map(j => j.titre)).toEqual(['Former les équipes', 'Sans date'])
  })
  it('actions rattachées visibles seulement (titre, statut, échéance, porteur), triées par échéance', () => {
    const a1 = feuilleDeRouteStrategie(cadre(), actions, NOW).axes[0]
    expect(a1.actions.map(a => [a.titre, a.statut, a.porteur])).toEqual([
      ['Revue des accès', 'FAIT', 'DSI'], ['Déployer l’EDR', 'EN_COURS', null], ['Former les équipes', 'A_FAIRE', 'RH'],
    ])
    expect(a1.actions.some(a => a.sourceId === 'm-invisible')).toBe(false)
  })
  it('avancement : % terminées, retards (échéance passée, non terminée), objectifs échus', () => {
    const f = feuilleDeRouteStrategie(cadre(), actions, NOW)
    expect(f.axes[0].avancement).toEqual({ total: 3, terminees: 1, pct: 33, enRetard: 1, objectifsEchus: 1 })
    expect(f.axes[0].actions.find(a => a.sourceId === 'p1')?.enRetard).toBe(true)
    expect(f.axes[1].avancement).toEqual({ total: 1, terminees: 0, pct: 0, enRetard: 1, objectifsEchus: 0 })
    // Global : actions distinctes (p1 rattachée à deux axes comptée une fois).
    expect(f.global).toEqual({ total: 3, terminees: 1, pct: 33, enRetard: 1, objectifsEchus: 1 })
  })
  it('axe sans action : avancement non défini (pct null)', () => {
    const f = feuilleDeRouteStrategie(cadre({ axes: [{ id: 'a', titre: 'Vide', objectifs: [], rattachements: [] }] }), actions, NOW)
    expect(f.axes[0].avancement.pct).toBeNull()
    expect(f.global.pct).toBeNull()
  })
  it('sans période : étendue des échéances ; aucune date : grille vide', () => {
    const f = feuilleDeRouteStrategie(cadre({ periodeDebut: null, periodeFin: null }), actions, NOW)
    expect(f.trimestres.map(q => q.cle)).toEqual(['2027-T1', '2027-T2', '2027-T3', '2027-T4'])
    const vide = feuilleDeRouteStrategie(cadre({ periodeDebut: null, periodeFin: null, axes: [{ id: 'a', titre: 'X', objectifs: [], rattachements: [] }] }), [], NOW)
    expect(vide.trimestres).toEqual([])
    expect(vide.tronquee).toBe(false)
  })
  it('période au-delà de 16 trimestres : grille tronquée, signalée ; échéances hors grille mises à part', () => {
    const f = feuilleDeRouteStrategie(cadre({ periodeDebut: '2027-01-01T00:00:00.000Z', periodeFin: '2032-12-31T00:00:00.000Z',
      axes: [{ id: 'a', titre: 'Long', objectifs: [{ id: 'o', titre: 'Lointain', echeance: '2031-06-01T00:00:00.000Z' }], rattachements: [] }] }), [], NOW)
    expect(TRIMESTRES_MAX).toBe(16)
    expect(f.trimestres).toHaveLength(16)
    expect(f.trimestres[15].cle).toBe('2030-T4')
    expect(f.tronquee).toBe(true)
    expect(f.trimestresTotal).toBe(24)
    expect(f.axes[0].horsGrille.map(j => j.titre)).toEqual(['Lointain'])
  })
  it('échéance avant la période : hors grille', () => {
    const a = feuilleDeRouteStrategie(cadre({ periodeDebut: '2027-04-01T00:00:00.000Z' }), actions, NOW).axes[0]
    expect(a.horsGrille.map(j => j.titre)).toEqual(['Revue des accès', 'MFA généralisée'])
  })
})
