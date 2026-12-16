// Recette 2026-12-16 (K4) : la clôture d'une campagne RCSA ne touche un risque que si sa cotation change,
// et ne dégrade jamais un statut de décision (ACCEPTE, TRAITE, CLOTURE).
import { describe, it, expect } from 'vitest'
import { majRisqueCloture } from '@/lib/campagne'

const cot = { graviteInherente: 4, vraisemblanceInherente: 4, graviteResiduelle: 3, vraisemblanceResiduelle: 3 }

describe('majRisqueCloture', () => {
  it('cotation inchangée → aucune écriture, quel que soit le statut', () => {
    for (const statut of ['IDENTIFIE', 'EVALUE', 'TRAITE', 'ACCEPTE', 'CLOTURE']) {
      expect(majRisqueCloture({ statut, ...cot }, cot)).toBeNull()
    }
  })
  it('cotation modifiée → seules les cotations sont écrites pour un statut de décision', () => {
    for (const statut of ['TRAITE', 'ACCEPTE', 'CLOTURE', 'EVALUE']) {
      expect(majRisqueCloture({ statut, ...cot }, { ...cot, vraisemblanceResiduelle: 2 })).toEqual({ ...cot, vraisemblanceResiduelle: 2 })
    }
  })
  it('cotation modifiée d’un risque seulement IDENTIFIE → il passe EVALUE', () => {
    expect(majRisqueCloture({ statut: 'IDENTIFIE', ...cot }, { ...cot, graviteInherente: 2 })).toEqual({ ...cot, graviteInherente: 2, statut: 'EVALUE' })
  })
  it('cotation nulle à l’origine puis posée → écrite', () => {
    expect(majRisqueCloture({ statut: 'IDENTIFIE', graviteInherente: null, vraisemblanceInherente: null, graviteResiduelle: null, vraisemblanceResiduelle: null }, cot))
      .toEqual({ ...cot, statut: 'EVALUE' })
  })
})
