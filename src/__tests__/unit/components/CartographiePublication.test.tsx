// Message de publication des risques vers le registre : créés / mis à jour + demandes de double validation transmises.
import { describe, expect, it } from 'vitest'
import { fr } from '@/lib/i18n/fr'
import { en } from '@/lib/i18n/en'
import { messagePublication } from '@/components/Cartographie'

describe('messagePublication', () => {
  it('sans demande de validation : message inchangé', () => {
    expect(messagePublication(fr.cartographie, { crees: 2, maj: 1 })).toBe('2 créé(s), 1 mis à jour.')
    expect(messagePublication(fr.cartographie, { crees: 2, maj: 1, demandesValidation: 0 })).toBe('2 créé(s), 1 mis à jour.')
  })
  it('affiche le nombre de demandes de validation transmises', () => {
    expect(messagePublication(fr.cartographie, { crees: 2, maj: 1, demandesValidation: 3 })).toBe('2 créé(s), 1 mis à jour. 3 demande(s) de validation transmise(s).')
    expect(messagePublication(en.cartographie, { crees: 1, maj: 0, demandesValidation: 1 })).toContain('1 validation request')
  })
})
