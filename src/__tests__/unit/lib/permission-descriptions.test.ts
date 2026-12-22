// Recette 2026-12-16 : le texte de repli de l'option de partage « Approbation » suit le libellé corrigé de l'i18n.
import { describe, it, expect } from 'vitest'
import { PERMISSION_DESCRIPTIONS } from '@/lib/permissions'
import { fr } from '@/lib/i18n/fr'

describe('PERMISSION_DESCRIPTIONS (repli de AccessPanel)', () => {
  it('APPROBATION : même texte que access.permDescs.APPROBATION (fr)', () => {
    expect(PERMISSION_DESCRIPTIONS.APPROBATION).toBe(fr.access.permDescs.APPROBATION)
  })
  it('LECTURE et EDITION restent alignés', () => {
    expect(PERMISSION_DESCRIPTIONS.LECTURE).toBe(fr.access.permDescs.LECTURE)
    expect(PERMISSION_DESCRIPTIONS.EDITION).toBe(fr.access.permDescs.EDITION)
  })
})
