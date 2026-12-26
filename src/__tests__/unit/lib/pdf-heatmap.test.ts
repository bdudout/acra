import { describe, it, expect } from 'vitest'
import { contrastRatio, encreSurBlanc } from '@/lib/contrast-color'
import { DEFAULT_SEUILS_MATRICE } from '@/lib/configuration-defaults'

describe('exports — niveau écrit en couleur sur fond blanc', () => {
  it('chaque couleur livrée reste lisible (4,5:1), une couleur déjà lisible est inchangée', () => {
    for (const s of DEFAULT_SEUILS_MATRICE) expect(contrastRatio(encreSurBlanc(s.couleur), '#ffffff')).toBeGreaterThanOrEqual(4.5)
    expect(encreSurBlanc('#7f1d1d')).toBe('#7f1d1d')
    expect(encreSurBlanc('invalide')).toBe('#111827')
  })
})
