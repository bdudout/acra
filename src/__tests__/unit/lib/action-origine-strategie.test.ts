// Une action créée depuis la stratégie a une raison d'être : elle n'est pas « orpheline ».
import { describe, expect, it } from 'vitest'
import { enrichirActions, filterActionItems, normalizeOrphanPlanAction, sansFiche, type AxeRattache } from '@/lib/action-items'

const axe: AxeRattache = { strategieId: 's1', strategieTitre: 'Cap 2027', axeId: 'a1', axeTitre: 'Accès' }
const plan = (id: string) => normalizeOrphanPlanAction({ id, titre: id, statut: 'A_FAIRE', priorite: 'MAJEUR' } as Parameters<typeof normalizeOrphanPlanAction>[0])
const [liee, seule, risque] = enrichirActions([plan('p1'), plan('p2'), { ...plan('p3'), origine: 'risque' }], new Map(), new Map([['PLAN_ACTION:p1', [axe]], ['PLAN_ACTION:p3', [axe]]]))

describe('origine « stratégie »', () => {
  it('action sans autre source rattachée à un axe : origine stratégie, avec lien vers elle', () => {
    expect(liee.origine).toBe('strategie')
    expect(liee.origines).toEqual([{ origine: 'strategie', libelle: 'Cap 2027', lien: '/strategie/s1' }])
  })
  it('sans axe : orpheline ; une origine métier n’est jamais remplacée', () => {
    expect([seule.origine, risque.origine]).toEqual(['orpheline', 'risque'])
    expect(filterActionItems([liee, seule, risque], { origine: 'orpheline' }, new Date()).map(i => i.titre)).toEqual(['p2'])
  })
  it('les deux restent modifiables en place, faute de fiche source', () => { expect([liee, seule, risque].map(sansFiche)).toEqual([true, true, false]) })
})
