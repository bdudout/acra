// Recette 2026-12-16 (KO-6) : un nouveau risque d'atelier 5 avait un résiduel G2/V1 (« Faible ») avant toute mesure —
// matrice résiduelle optimiste par défaut. Le résiduel initial est désormais égal au brut.
import { describe, expect, it } from 'vitest'
import { nouveauRisqueA5 } from '@/lib/atelier5-nouveau-risque'

describe('nouveauRisqueA5', () => {
  it('depuis un scénario opérationnel : brut repris, résiduel = brut (aucune mesure posée)', () => {
    const r = nouveauRisqueA5({ id: 'r1', nom: 'Risque — SO1', so: { id: 'so1', nom: 'SO1', gravite: 4, vraisemblance: 3 }, erRef: 'er1' })
    expect(r).toMatchObject({ gravite: 4, vraisemblance: 3, niveauRisque: 12, graviteResiduelle: 4, vraisemblanceResiduelle: 3, niveauResiduel: 12, scenarioOpId: 'so1', evenementRedouteRef: 'er1' })
  })
  it('saisie manuelle sans scénario : valeurs par défaut G3/V2, résiduel identique', () => {
    const r = nouveauRisqueA5({ id: 'r2', nom: '' })
    expect(r).toMatchObject({ gravite: 3, vraisemblance: 2, niveauRisque: 6, graviteResiduelle: 3, vraisemblanceResiduelle: 2, niveauResiduel: 6, scenarioOpId: '' })
  })
  it('un risque G1/V1 n\'a jamais un résiduel supérieur au brut', () => {
    const r = nouveauRisqueA5({ id: 'r3', nom: 'x', so: { id: 's', nom: 's', gravite: 1, vraisemblance: 1 } })
    expect(r.niveauResiduel).toBeLessThanOrEqual(r.niveauRisque)
  })
})
