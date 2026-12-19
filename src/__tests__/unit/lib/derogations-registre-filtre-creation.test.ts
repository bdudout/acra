// v2-rejeu-9 (KO-R9-7) : après l'envoi d'une dérogation, le registre affiche un onglet qui la contient.
import { describe, expect, it } from 'vitest'
import { filtreApresCreation } from '@/lib/derogations-registre'

describe('filtreApresCreation', () => {
  it('demande en revue (DEMANDEE, DOUBLE_REGARD, VALIDATION_METIER) → onglet « En revue »', () => {
    for (const statut of ['DEMANDEE', 'DOUBLE_REGARD', 'VALIDATION_METIER']) {
      expect(filtreApresCreation('EN_COURS_EXP', { statut, dateFin: null })).toBe('EN_REVUE')
    }
  })
  it('dérogation active d’emblée (workflow sans revue) : l’onglet courant la contient déjà → inchangé', () => {
    const dateFin = new Date(Date.now() + 200 * 86400000).toISOString()
    expect(filtreApresCreation('EN_COURS_EXP', { statut: 'ACTIVE', dateFin })).toBe('EN_COURS_EXP')
    expect(filtreApresCreation('EN_COURS', { statut: 'ACTIVE', dateFin })).toBe('EN_COURS')
  })
  it('onglet courant qui ne la contient pas → premier onglet qui la contient', () => {
    const dateFin = new Date(Date.now() + 200 * 86400000).toISOString()
    expect(filtreApresCreation('CLOTUREES', { statut: 'ACTIVE', dateFin })).toBe('EN_COURS_EXP')
  })
  it('statut inconnu → onglet courant conservé', () => {
    expect(filtreApresCreation('EXPIREES', { statut: '', dateFin: null })).toBe('EXPIREES')
  })
})
