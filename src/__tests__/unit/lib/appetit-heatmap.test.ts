// Recette 2026-12-16 (v2-couloir-3, KO-B2) : la case d'un risque au-dessus du seuil de SA catégorie n'était pas
// marquée « Hors appétit » sur la heatmap, alors que l'indicateur le comptait.
import { describe, it, expect } from 'vitest'
import { celluleHorsAppetit } from '@/lib/appetit'

const cfg = { seuilGlobal: 8, parCategorie: { BALE_7: 3 } }

describe('celluleHorsAppetit — marquage des cases de la heatmap', () => {
  it('case au-delà du seuil global : marquée, même vide', () => {
    expect(celluleHorsAppetit(3, 3, [], cfg)).toBe(true)
  })
  it('case sous le seuil global avec un risque au-dessus du seuil de sa catégorie : marquée', () => {
    expect(celluleHorsAppetit(2, 2, [{ taxonomieCode: 'BALE_7', niveauResiduel: 4 }], cfg)).toBe(true)
  })
  it('case sous le seuil global, risques dans l’appétit de leur catégorie : non marquée', () => {
    expect(celluleHorsAppetit(1, 2, [{ taxonomieCode: 'BALE_7', niveauResiduel: 2 }, { taxonomieCode: null, niveauResiduel: 6 }], cfg)).toBe(false)
  })
  it('sans configuration d’appétit : jamais marquée', () => {
    expect(celluleHorsAppetit(5, 5, [{ taxonomieCode: 'BALE_7', niveauResiduel: 25 }], null)).toBe(false)
  })
})
