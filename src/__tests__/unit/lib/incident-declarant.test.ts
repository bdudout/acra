// Recette 2026-12-16 : K3 (liste blanche du déclarant) et K2 (les régulateurs ajoutés à la main survivent à la qualification).
import { describe, it, expect } from 'vitest'
import { champsInterditsDeclarant, fusionnerAttributs, CHAMPS_DECLARANT } from '@/lib/incident'

describe('champsInterditsDeclarant (K3)', () => {
  it('les champs du formulaire de déclaration sont permis', () => {
    expect(champsInterditsDeclarant({
      intitule: 'x', description: 'y', dateSurvenance: '2026-12-01', dateDetection: '2026-12-02', processusId: 'p1', entite: 'Siège',
      impactEstime: 2, typeEvenement: 'CYBER', quasiIncident: false, catalogueKey: 'k', champs: {}, statut: 'DECLARE',
      attributs: { significatif: true, donneesPersonnelles: false, contractuel: false },
    })).toEqual([])
    expect(CHAMPS_DECLARANT).toContain('description')
  })
  it.each([
    'doraClasseMajeurLe', 'doraInitialeSoumiseLe', 'doraIntermediaireSoumiseLe', 'doraFinaleSoumiseLe',
    'montantBrut', 'recuperations', 'pertes', 'recuperationsLignes', 'taxonomieCode', 'riskItemId', 'riskItemIds',
    'causeRacine', 'causeDetail', 'leconsApprises', 'chronologie', 'impactsNonFinanciers', 'allocations', 'dateReglement', 'clotureCommentaire',
  ])('%s est réservé à la 2ᵉ ligne', champ => {
    expect(champsInterditsDeclarant({ intitule: 'x', [champ]: null })).toEqual([champ])
  })
  it('les régimes de notification (attributs.regimes) sont réservés à la 2ᵉ ligne', () => {
    expect(champsInterditsDeclarant({ attributs: { significatif: true, regimes: ['NIS2'] } })).toEqual(['attributs.regimes'])
  })
})

describe('fusionnerAttributs (K2)', () => {
  it('conserve les régimes enregistrés quand le corps ne les envoie pas', () => {
    expect(fusionnerAttributs({ significatif: true, regimes: ['RGPD_33'] }, { significatif: true, donneesPersonnelles: false, contractuel: false }))
      .toEqual({ significatif: true, regimes: ['RGPD_33'] })
  })
  it('une clé envoyée remplace la valeur enregistrée (y compris pour retirer)', () => {
    expect(fusionnerAttributs({ significatif: true, regimes: ['RGPD_33'] }, { significatif: false, regimes: [] })).toEqual({})
    expect(fusionnerAttributs({ regimes: ['RGPD_33'] }, { regimes: ['NIS2', 'RGPD_33'] })).toEqual({ regimes: ['NIS2', 'RGPD_33'] })
  })
  it('valeurs enregistrées absentes ou invalides → seul le corps compte', () => {
    expect(fusionnerAttributs(null, { contractuel: true })).toEqual({ contractuel: true })
  })
})
