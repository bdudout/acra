import { describe, it, expect } from 'vitest'
import { mapRisqueToRiskItem, mapAnalyseRisques, indexPublishedRisks, publicationFailureMessage, donneesRepublication } from '@/lib/risk-publication'

const analyse = { id: 'an1', nom: 'Analyse SI RH', organisation: 'DRH' }

describe('mapRisqueToRiskItem', () => {
  it('mappe un risque avec résiduel → TRAITE, provenance et traçabilité', () => {
    const item = mapRisqueToRiskItem(
      { id: 'rq1', nom: 'Fuite de données RH', description: 'exfiltration', gravite: 4, vraisemblance: 3, graviteResiduelle: 2, vraisemblanceResiduelle: 1 },
      analyse,
    )
    expect(item).toMatchObject({
      intitule: 'Fuite de données RH', description: 'exfiltration', entite: 'DRH',
      graviteInherente: 4, vraisemblanceInherente: 3, graviteResiduelle: 2, vraisemblanceResiduelle: 1,
      statut: 'TRAITE', provenance: 'ACRA', sourceType: 'analyse', sourceId: 'rq1',
    })
  })
  it('sans résiduel → EVALUE', () => {
    const item = mapRisqueToRiskItem(
      { id: 'rq2', nom: 'DDoS', description: null, gravite: 3, vraisemblance: 4, graviteResiduelle: null, vraisemblanceResiduelle: null },
      analyse,
    )
    expect(item.statut).toBe('EVALUE')
    expect(item.graviteResiduelle).toBeNull()
    expect(item.entite).toBe('DRH')
  })
  it('borne les cotes ACRA (1-4) dans le domaine registre (1-5)', () => {
    const item = mapRisqueToRiskItem(
      { id: 'rq3', nom: 'X', description: null, gravite: 0, vraisemblance: 9, graviteResiduelle: null, vraisemblanceResiduelle: null },
      { id: 'an', nom: 'A', organisation: null },
    )
    expect(item.graviteInherente).toBe(1)
    expect(item.vraisemblanceInherente).toBe(5)
    expect(item.entite).toBeNull()
  })
})

describe('mapAnalyseRisques', () => {
  it('mappe la liste et préserve la traçabilité par risque', () => {
    const items = mapAnalyseRisques(
      [
        { id: 'a', nom: 'A', description: null, gravite: 2, vraisemblance: 2, graviteResiduelle: null, vraisemblanceResiduelle: null },
        { id: 'b', nom: 'B', description: null, gravite: 3, vraisemblance: 3, graviteResiduelle: 1, vraisemblanceResiduelle: 1 },
      ],
      analyse,
    )
    expect(items.map(i => i.sourceId)).toEqual(['a', 'b'])
    expect(items.every(i => i.provenance === 'ACRA' && i.sourceType === 'analyse')).toBe(true)
  })
})

describe('indexPublishedRisks', () => {
  it('détecte une provenance source déjà présente plusieurs fois sans choisir arbitrairement une ligne', () => {
    const result = indexPublishedRisks([
      { id: 'r1', sourceId: 'source-1' }, { id: 'r2', sourceId: 'source-1' },
      { id: 'r3', sourceId: 'source-2' }, { id: 'ancien', sourceId: null },
    ])
    expect(result.duplicateSourceIds).toEqual(['source-1'])
    expect(result.idParSource.get('source-2')).toBe('r3')
  })
})

describe('publicationFailureMessage', () => {
  const messages = { general: 'Échec', duplicate: 'Doublons détectés, aucune modification' }

  it('explique explicitement le conflit de provenance', () => {
    expect(publicationFailureMessage(409, 'publication_source_dupliquee', messages)).toBe(messages.duplicate)
  })

  it('conserve le message générique pour les autres erreurs', () => {
    expect(publicationFailureMessage(500, 'internal', messages)).toBe(messages.general)
    expect(publicationFailureMessage(409, 'other', messages)).toBe(messages.general)
  })
})

describe('mapRisqueToRiskItem — famille de risque TIC depuis le domaine Projet 360', () => {
  const base = { description: null, gravite: 2, vraisemblance: 2, graviteResiduelle: null, vraisemblanceResiduelle: null }
  it('domaine CYBER/IT/OUTSOURCING → famille ; autre ou absent → null', () => {
    expect(mapRisqueToRiskItem({ ...base, id: 'a', nom: 'A', domaine: 'OUTSOURCING' }, analyse).familleRisqueTic).toBe('TIERS_TIC')
    expect(mapRisqueToRiskItem({ ...base, id: 'b', nom: 'B', domaine: 'CYBER' }, analyse).familleRisqueTic).toBe('CYBER')
    expect(mapRisqueToRiskItem({ ...base, id: 'c', nom: 'C', domaine: 'FRAUD' }, analyse).familleRisqueTic).toBeNull()
    expect(mapRisqueToRiskItem({ ...base, id: 'd', nom: 'D' }, analyse).familleRisqueTic).toBeNull()
  })
})

describe('donneesRepublication — mise à jour d’un risque déjà publié', () => {
  it('rafraîchit libellés et cotations, sans jamais toucher la famille TIC ni le statut', () => {
    const item = mapRisqueToRiskItem({ id: 'z', nom: 'Z', description: 'd', gravite: 3, vraisemblance: 2, graviteResiduelle: 1, vraisemblanceResiduelle: 1, domaine: 'OUTSOURCING' }, analyse)
    expect(item.familleRisqueTic).toBe('TIERS_TIC')
    const data = donneesRepublication(item)
    expect(data).toEqual({
      intitule: 'Z', description: 'd', entite: 'DRH',
      graviteInherente: 3, vraisemblanceInherente: 2, graviteResiduelle: 1, vraisemblanceResiduelle: 1,
    })
    expect('familleRisqueTic' in data).toBe(false)
    expect('statut' in data).toBe(false)
  })
})

// ─── Lot L1-bis : republication d'un risque ACCEPTE soumise au contrôle d'appétit ─────────────────────────────────
import { republicationRegistre } from '@/lib/risk-publication'

describe('republicationRegistre — double validation', () => {
  const appetit = { seuilGlobal: 6, parCategorie: {} }
  const item = mapRisqueToRiskItem({ id: 'p', nom: 'P', description: null, gravite: 4, vraisemblance: 4, graviteResiduelle: 4, vraisemblanceResiduelle: 4 }, analyse)
  const accepte = { statut: 'ACCEPTE', graviteResiduelle: 2, vraisemblanceResiduelle: 2, taxonomieCode: null }
  it('risque ACCEPTE re-coté hors appétit : repasse EVALUE et une demande est ouverte', () => {
    const r = republicationRegistre(item, accepte, true, appetit)
    expect(r.demander).toBe(true)
    expect(r.data).toMatchObject({ statut: 'EVALUE', graviteResiduelle: 4, vraisemblanceResiduelle: 4 })
  })
  it('option inactive, cotation inchangée ou dans l’appétit : statut préservé, pas de demande', () => {
    expect(republicationRegistre(item, accepte, false, appetit)).toEqual({ data: donneesRepublication(item), demander: false })
    expect(republicationRegistre(item, { ...accepte, graviteResiduelle: 4, vraisemblanceResiduelle: 4 }, true, appetit).demander).toBe(false)
    const faible = mapRisqueToRiskItem({ id: 'q', nom: 'Q', description: null, gravite: 2, vraisemblance: 2, graviteResiduelle: 1, vraisemblanceResiduelle: 2 }, analyse)
    expect(republicationRegistre(faible, accepte, true, appetit)).toEqual({ data: donneesRepublication(faible), demander: false })
    expect('statut' in republicationRegistre(item, { ...accepte, statut: 'TRAITE' }, true, appetit).data).toBe(false)
  })
  it('risque ACCEPTE dont la cotation résiduelle disparaît : repasse EVALUE (acceptation sans fondement), sans demande', () => {
    const sansResiduel = mapRisqueToRiskItem({ id: 's', nom: 'S', description: null, gravite: 2, vraisemblance: 2, graviteResiduelle: null, vraisemblanceResiduelle: null }, analyse)
    expect(republicationRegistre(sansResiduel, accepte, true, appetit)).toEqual({ data: { ...donneesRepublication(sansResiduel), statut: 'EVALUE' }, demander: false })
  })
})
