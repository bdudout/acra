import { describe, it, expect } from 'vitest'
import {
  classifierIncident, criteresDeclenches, estEvalueDora, cleanDoraCriteres,
  synthetiserDora, synthetiserLdc, DORA_SEUILS_DEFAUT,
} from '@/lib/dora'

// Règles et seuils : règlement délégué (UE) 2024/1772, art. 6, 8 § 1 et 9
// (texte officiel : docs/sources/rts-2024-1772-classification-incidents-fr.txt).

describe('dora — seuils de l’art. 9 (strictement « dépasse »)', () => {
  it('valeurs du texte', () => {
    expect(DORA_SEUILS_DEFAUT).toEqual({
      clientsPct: 10, clientsNombre: 100_000, contrepartiesPct: 30,
      transactionsNombrePct: 10, transactionsValeurPct: 10,
      dureeIncidentMinutes: 24 * 60, interruptionMinutes: 120, impactEconomique: 100_000,
    })
  })
  it('§ 1 : UN seul critère « clients, contreparties et transactions », quelle que soit la condition a–f', () => {
    expect(criteresDeclenches({ clientsPct: 10.5 })).toEqual(['clients']) // a
    expect(criteresDeclenches({ clientsPct: 10 })).toEqual([]) // « dépasse 10 % »
    expect(criteresDeclenches({ clientsAffectes: 100_001 })).toEqual(['clients']) // b
    expect(criteresDeclenches({ clientsAffectes: 100_000 })).toEqual([])
    expect(criteresDeclenches({ contrepartiesPct: 31 })).toEqual(['clients']) // c
    expect(criteresDeclenches({ transactionsNombrePct: 11 })).toEqual(['clients']) // d
    expect(criteresDeclenches({ transactionsValeurPct: 11 })).toEqual(['clients']) // e
    expect(criteresDeclenches({ clientsImportants: true })).toEqual(['clients']) // f
    // plusieurs conditions du § 1 = toujours un seul seuil atteint
    expect(criteresDeclenches({ clientsPct: 50, transactionsNombrePct: 50, clientsImportants: true })).toEqual(['clients'])
  })
  it('le nombre absolu de transactions (champ ITS 3.9) ne déclenche rien seul', () => {
    expect(criteresDeclenches({ transactionsAffectees: 1_000_000 })).toEqual([])
  })
  it('§ 3 : durée > 24 h OU interruption > 2 h (un seul critère)', () => {
    expect(criteresDeclenches({ dureeIncidentMinutes: 24 * 60 + 1 })).toEqual(['duree'])
    expect(criteresDeclenches({ dureeIncidentMinutes: 24 * 60 })).toEqual([])
    expect(criteresDeclenches({ dureeIndispoMinutes: 121 })).toEqual(['duree']) // interruption (§ 3 b)
    expect(criteresDeclenches({ dureeIndispoMinutes: 120 })).toEqual([])
    expect(criteresDeclenches({ dureeIncidentMinutes: 2000, dureeIndispoMinutes: 500 })).toEqual(['duree'])
  })
  it('§ 2, § 4, § 5 a, § 6', () => {
    expect(criteresDeclenches({ reputation: true })).toEqual(['reputation'])
    expect(criteresDeclenches({ etendueGeo: true })).toEqual(['geo'])
    expect(criteresDeclenches({ pertesDonnees: true })).toEqual(['donnees'])
    expect(criteresDeclenches({ impactEconomique: 100_001 })).toEqual(['economique'])
    expect(criteresDeclenches({ impactEconomique: 100_000 })).toEqual([])
  })
  it('§ 5 b : accès malveillant distinct de § 5 a ; vaut aussi service critique (art. 6 c)', () => {
    expect(criteresDeclenches({ accesMalveillant: true })).toEqual(['accesMalveillant', 'serviceCritique'])
  })
})

describe('dora — classement (art. 8 § 1)', () => {
  it('service critique + 2 seuils → MAJEUR', () => {
    const e = classifierIncident({ serviceCritique: true, reputation: true, impactEconomique: 200_000 })
    expect(e.classe).toBe('MAJEUR')
    expect(e.serviceCritique).toBe(true)
    expect(e.nbSeuils).toBe(2)
  })
  it('service critique + accès malveillant (§ 5 b) seul → MAJEUR', () => {
    expect(classifierIncident({ serviceCritique: true, accesMalveillant: true }).classe).toBe('MAJEUR')
    expect(classifierIncident({ accesMalveillant: true }).classe).toBe('MAJEUR') // art. 6 c
  })
  it('service critique + 1 seul seuil → pas majeur', () => {
    expect(classifierIncident({ serviceCritique: true, impactEconomique: 200_000 }).classe).toBe('SIGNIFICATIF')
  })
  it('sans service critique, même tous les seuils → pas majeur', () => {
    const e = classifierIncident({ reputation: true, etendueGeo: true, pertesDonnees: true, clientsPct: 50, impactEconomique: 1e6, dureeIncidentMinutes: 5000 })
    expect(e.classe).toBe('SIGNIFICATIF')
    expect(e.nbSeuils).toBe(6)
  })
  it('deux conditions du § 1 ne comptent que pour un seuil', () => {
    expect(classifierIncident({ serviceCritique: true, clientsPct: 50, transactionsValeurPct: 50 }).classe).toBe('SIGNIFICATIF')
  })
  it('SIGNIFICATIF (« non majeur, à surveiller ») : service critique seul ou ≥ 1 seuil', () => {
    expect(classifierIncident({ serviceCritique: true }).classe).toBe('SIGNIFICATIF')
    expect(classifierIncident({ reputation: true }).classe).toBe('SIGNIFICATIF')
  })
  it('MINEUR : aucun signal', () => {
    expect(classifierIncident({ clientsAffectes: 10, dureeIndispoMinutes: 5 }).classe).toBe('MINEUR')
  })
  it('rétrocompatibilité : anciens critères absolus', () => {
    // clientsAffectes = § 1 b ; dureeIndispoMinutes = interruption § 3 b
    expect(classifierIncident({ serviceCritique: true, clientsAffectes: 200_000, dureeIndispoMinutes: 180 }).classe).toBe('MAJEUR')
    // ancien seuil (1 000) : ne déclenche plus
    expect(classifierIncident({ serviceCritique: true, clientsAffectes: 5000, transactionsAffectees: 5000, reputation: true }).classe).toBe('SIGNIFICATIF')
  })
})

describe('dora — évaluation renseignée', () => {
  it('détecte si au moins un critère est saisi', () => {
    expect(estEvalueDora(null)).toBe(false)
    expect(estEvalueDora({})).toBe(false)
    expect(estEvalueDora({ reputation: false })).toBe(false)
    expect(estEvalueDora({ clientsAffectes: 5 })).toBe(true)
    expect(estEvalueDora({ serviceCritique: true })).toBe(true)
    expect(estEvalueDora({ clientsPct: 0 })).toBe(true)
    expect(estEvalueDora({ accesMalveillant: true })).toBe(true)
    expect(estEvalueDora({ clientsImportants: true })).toBe(true)
  })
})

describe('dora — nettoyage', () => {
  it('coerce nombres/booleens, rejette négatifs et non-numériques', () => {
    const c = cleanDoraCriteres({ clientsAffectes: '500', impactEconomique: -3, dureeIndispoMinutes: 'x', serviceCritique: true, reputation: 'oui' })
    expect(c.clientsAffectes).toBe(500)
    expect(c.impactEconomique).toBeNull() // négatif rejeté
    expect(c.dureeIndispoMinutes).toBeNull()
    expect(c.serviceCritique).toBe(true)
    expect(c.reputation).toBe(false) // 'oui' n'est pas true strict
  })
  it('nouveaux champs : pourcentages bornés à 100, booléens stricts', () => {
    const c = cleanDoraCriteres({ clientsPct: '12.5', contrepartiesPct: 150, transactionsNombrePct: 5, transactionsValeurPct: null, dureeIncidentMinutes: '1500', accesMalveillant: true, clientsImportants: 'true' })
    expect(c.clientsPct).toBe(12.5)
    expect(c.contrepartiesPct).toBeNull() // > 100 % rejeté
    expect(c.transactionsNombrePct).toBe(5)
    expect(c.transactionsValeurPct).toBeNull()
    expect(c.dureeIncidentMinutes).toBe(1500)
    expect(c.accesMalveillant).toBe(true)
    expect(c.clientsImportants).toBe(false)
  })
})

describe('dora — synthèses', () => {
  it('compte par classe', () => {
    expect(synthetiserDora(['MAJEUR', 'MAJEUR', 'SIGNIFICATIF', 'MINEUR']))
      .toEqual({ evalues: 4, majeurs: 2, significatifs: 1, mineurs: 1 })
  })
  it('LDC : exclut REJETE, agrège brut/récup/net', () => {
    const s = synthetiserLdc([
      { montantBrut: 1000, recuperations: 200, statut: 'CLOTURE' }, // net 800
      { montantBrut: 500, recuperations: null, statut: 'QUALIFIE' }, // net 500
      { montantBrut: 9999, recuperations: 0, statut: 'REJETE' }, // exclu
    ])
    expect(s).toEqual({ nbIncidents: 2, perteBruteTotale: 1500, recuperationsTotales: 200, perteNetteTotale: 1300 })
  })
})
