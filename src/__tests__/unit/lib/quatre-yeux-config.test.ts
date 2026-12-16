import { describe, it, expect } from 'vitest'
import { NIVEAUX_QUATRE_YEUX, ACTIONS_QUATRE_YEUX, resoudreQuatreYeux, quatreYeuxCouvre, actionQuatreYeuxDeCible, champsQuatreYeuxDepuisCorps, avantApresQuatreYeux } from '@/lib/quatre-yeux-config'
import { resolveOrgConfig, DEFAULT_ORG_CONFIG, COLONNES_COPIEES_A_LA_CREATION, valeursACopierALaCreation, type RawOrgConfig } from '@/lib/org-config'

describe('quatre-yeux-config — listes', () => {
  it('3 niveaux et 8 actions', () => {
    expect(NIVEAUX_QUATRE_YEUX).toEqual(['ACTIF', 'LIMITE', 'DESACTIVE'])
    expect(ACTIONS_QUATRE_YEUX).toEqual(['INCIDENT', 'CONTRAT_TIC', 'PROCESSUS', 'ANALYSE', 'RISK_ITEM', 'ACCEPTATION_RISQUES_ANALYSE', 'ACCEPTATION_RISQUE_REGISTRE', 'SUPPRESSION_CONTRAT_TIC', 'ACCEPTATION_ECART_CONFORMITE'])
  })
})

describe('resoudreQuatreYeux', () => {
  it('niveau inconnu ou absent → DESACTIVE', () => {
    expect(resoudreQuatreYeux(undefined, undefined).niveau).toBe('DESACTIVE')
    expect(resoudreQuatreYeux('PARTIEL', []).niveau).toBe('DESACTIVE')
    expect(resoudreQuatreYeux(42, null).niveau).toBe('DESACTIVE')
  })
  it('niveau connu conservé', () => {
    expect(resoudreQuatreYeux('ACTIF', null).niveau).toBe('ACTIF')
    expect(resoudreQuatreYeux('LIMITE', null).niveau).toBe('LIMITE')
  })
  it('actions filtrées (inconnues retirées) et dédoublonnées', () => {
    expect(resoudreQuatreYeux('LIMITE', ['INCIDENT', 'FOO', 'INCIDENT', 3, 'ANALYSE']).actions).toEqual(['INCIDENT', 'ANALYSE'])
    expect(resoudreQuatreYeux('LIMITE', 'INCIDENT').actions).toEqual([])
  })
  it('politique d’instance : FORCE_ON → ACTIF, FORCE_OFF → DESACTIVE, PER_ORG → org', () => {
    expect(resoudreQuatreYeux('DESACTIVE', [], 'FORCE_ON').niveau).toBe('ACTIF')
    expect(resoudreQuatreYeux('LIMITE', ['INCIDENT'], 'FORCE_OFF').niveau).toBe('DESACTIVE')
    expect(resoudreQuatreYeux('LIMITE', ['INCIDENT'], 'PER_ORG')).toEqual({ niveau: 'LIMITE', actions: ['INCIDENT'] })
  })
})

describe('quatreYeuxCouvre', () => {
  it('ACTIF couvre tout, DESACTIVE rien, LIMITE les actions cochées', () => {
    expect(quatreYeuxCouvre({ quatreYeuxNiveau: 'ACTIF', quatreYeuxActions: [] }, 'INCIDENT')).toBe(true)
    expect(quatreYeuxCouvre({ quatreYeuxNiveau: 'DESACTIVE', quatreYeuxActions: ['INCIDENT'] }, 'INCIDENT')).toBe(false)
    expect(quatreYeuxCouvre({ quatreYeuxNiveau: 'LIMITE', quatreYeuxActions: ['INCIDENT'] }, 'INCIDENT')).toBe(true)
    expect(quatreYeuxCouvre({ quatreYeuxNiveau: 'LIMITE', quatreYeuxActions: ['INCIDENT'] }, 'SUPPRESSION_CONTRAT_TIC')).toBe(false)
  })
  it('cible qualité RISQUE → action ANALYSE ; les autres cibles gardent leur nom', () => {
    expect(actionQuatreYeuxDeCible('RISQUE')).toBe('ANALYSE')
    expect(actionQuatreYeuxDeCible('RISK_ITEM')).toBe('RISK_ITEM')
    expect(actionQuatreYeuxDeCible('CONTRAT_TIC')).toBe('CONTRAT_TIC')
    expect(actionQuatreYeuxDeCible('ANALYSE')).toBe('ANALYSE')
  })
})

function row(partial: Partial<RawOrgConfig>): RawOrgConfig {
  return {
    entitesMesures: [], typesImpacts: [], referentielsActifs: [], referentielsDesactives: [], qualificationQuestionnaire: {},
    strategiesTraitement: [], exemplesAteliers: {}, echellesEcosysteme: {}, qualificationActive: false, qualificationObligatoire: false,
    conformiteActive: false, conformiteNiveau: 'ANALYSE', conformiteSnapshotMode: 'MANUEL', conformiteSnapshotPeriode: 'MENSUEL',
    conseilsAteliersActive: true, acceptationRisquesActive: false, gelApresAcceptationActive: false, interdireAutoApprobation: true,
    derogationsActive: false, derogationDureeDefautJours: 180, derogationAlerteJours: 30, derogationDureeMaxJours: 365,
    archivageMissionsAnnees: 5, derogationWorkflow: 'RSSI_METIER', derogationDoubleRegard: true, derogationSortCatalogue: true,
    taxonomieRisques: [], registreRisquesActive: false, ...partial,
  }
}

describe('resolveOrgConfig — quatre yeux (D10/D11)', () => {
  it('défaut : DESACTIVE, aucune action, validation systématique off, doubleValidationActive dérivé false', () => {
    const c = resolveOrgConfig([])
    expect(c.quatreYeuxNiveau).toBe('DESACTIVE')
    expect(c.quatreYeuxActions).toEqual([])
    expect(c.validationAnalyseSystematique).toBe(false)
    expect(c.doubleValidationActive).toBe(false)
    expect(DEFAULT_ORG_CONFIG.quatreYeuxNiveau).toBe('DESACTIVE')
  })
  it('héritage : la filiale sans row hérite du niveau et des actions du groupe', () => {
    const c = resolveOrgConfig([null, row({ quatreYeuxNiveau: 'LIMITE', quatreYeuxActions: ['INCIDENT', 'XX'], validationAnalyseSystematique: true })])
    expect(c.quatreYeuxNiveau).toBe('LIMITE')
    expect(c.quatreYeuxActions).toEqual(['INCIDENT'])
    expect(c.validationAnalyseSystematique).toBe(true)
    expect(c.doubleValidationActive).toBe(true)
  })
  it('la valeur propre de la filiale l’emporte ; niveau inconnu en base → DESACTIVE', () => {
    expect(resolveOrgConfig([row({ quatreYeuxNiveau: 'ACTIF' }), row({ quatreYeuxNiveau: 'DESACTIVE' })]).quatreYeuxNiveau).toBe('ACTIF')
    expect(resolveOrgConfig([row({ quatreYeuxNiveau: 'NIMPORTE' })]).quatreYeuxNiveau).toBe('DESACTIVE')
  })
  it('actions : celles de la ligne qui porte le niveau, [] = aucune (pas d’héritage des actions du groupe)', () => {
    const c = resolveOrgConfig([row({ quatreYeuxNiveau: 'LIMITE', quatreYeuxActions: [] }), row({ quatreYeuxNiveau: 'LIMITE', quatreYeuxActions: ['INCIDENT'] })])
    expect(c.quatreYeuxNiveau).toBe('LIMITE')
    expect(c.quatreYeuxActions).toEqual([])
    expect(quatreYeuxCouvre(c, 'INCIDENT')).toBe(false)
  })
  it('niveau hors liste sur une ligne : ignoré, on reprend celui du parent (et ses actions)', () => {
    const c = resolveOrgConfig([row({ quatreYeuxNiveau: 'TOUT', quatreYeuxActions: ['ANALYSE'] }), row({ quatreYeuxNiveau: 'LIMITE', quatreYeuxActions: ['INCIDENT'] })])
    expect(c.quatreYeuxNiveau).toBe('LIMITE')
    expect(c.quatreYeuxActions).toEqual(['INCIDENT'])
  })
  it('l’ancienne colonne doubleValidationActive n’est plus lue', () => {
    expect(resolveOrgConfig([row({ doubleValidationActive: true })]).doubleValidationActive).toBe(false)
  })
  it('recopiés à la création : niveau et validation systématique (pas doubleValidationActive)', () => {
    const cols = COLONNES_COPIEES_A_LA_CREATION as readonly string[]
    expect(cols).toContain('quatreYeuxNiveau')
    expect(cols).toContain('validationAnalyseSystematique')
    expect(cols).not.toContain('doubleValidationActive')
  })
  it('création d’une ligne : les actions héritées sont recopiées avec le niveau (sinon LIMITE sans action)', () => {
    const herite = resolveOrgConfig([null, row({ quatreYeuxNiveau: 'LIMITE', quatreYeuxActions: ['INCIDENT'] })])
    const v = valeursACopierALaCreation(herite)
    expect(v).toMatchObject({ quatreYeuxNiveau: 'LIMITE', quatreYeuxActions: ['INCIDENT'] })
    expect(resolveOrgConfig([v as unknown as RawOrgConfig]).quatreYeuxActions).toEqual(['INCIDENT'])
  })
})

describe('champsQuatreYeuxDepuisCorps (PUT organization-config)', () => {
  it('niveau valide accepté, invalide ignoré', () => {
    expect(champsQuatreYeuxDepuisCorps({ quatreYeuxNiveau: 'LIMITE' })).toEqual({ quatreYeuxNiveau: 'LIMITE' })
    expect(champsQuatreYeuxDepuisCorps({ quatreYeuxNiveau: 'TOUT' })).toEqual({})
  })
  it('actions nettoyées (sous-ensemble de la liste), non-tableau ignoré', () => {
    expect(champsQuatreYeuxDepuisCorps({ quatreYeuxActions: ['INCIDENT', 'X', 'INCIDENT'] })).toEqual({ quatreYeuxActions: ['INCIDENT'] })
    expect(champsQuatreYeuxDepuisCorps({ quatreYeuxActions: 'INCIDENT' })).toEqual({})
  })
  it('validation systématique : booléen seulement', () => {
    expect(champsQuatreYeuxDepuisCorps({ validationAnalyseSystematique: true })).toEqual({ validationAnalyseSystematique: true })
    expect(champsQuatreYeuxDepuisCorps({ validationAnalyseSystematique: 'oui' })).toEqual({})
  })
  it('compat : doubleValidationActive booléen → ACTIF / DESACTIVE (un niveau explicite prime)', () => {
    expect(champsQuatreYeuxDepuisCorps({ doubleValidationActive: true })).toEqual({ quatreYeuxNiveau: 'ACTIF' })
    expect(champsQuatreYeuxDepuisCorps({ doubleValidationActive: false })).toEqual({ quatreYeuxNiveau: 'DESACTIVE' })
    expect(champsQuatreYeuxDepuisCorps({ doubleValidationActive: true, quatreYeuxNiveau: 'LIMITE' })).toEqual({ quatreYeuxNiveau: 'LIMITE' })
  })
  it('corps vide ou invalide → rien', () => {
    expect(champsQuatreYeuxDepuisCorps(null)).toEqual({})
    expect(champsQuatreYeuxDepuisCorps({})).toEqual({})
  })
})

describe('avantApresQuatreYeux (journal d’audit)', () => {
  it('ne garde que les champs quatre yeux écrits, avec leur valeur avant (null si aucune ligne)', () => {
    expect(avantApresQuatreYeux({ quatreYeuxNiveau: 'ACTIF', quatreYeuxActions: null, validationAnalyseSystematique: false }, { quatreYeuxNiveau: 'LIMITE', kriActive: true }))
      .toEqual({ quatreYeuxNiveau: { avant: 'ACTIF', apres: 'LIMITE' } })
    expect(avantApresQuatreYeux(null, { quatreYeuxActions: ['INCIDENT'], validationAnalyseSystematique: true }))
      .toEqual({ quatreYeuxActions: { avant: null, apres: ['INCIDENT'] }, validationAnalyseSystematique: { avant: null, apres: true } })
  })
  it('aucun champ quatre yeux écrit → null', () => {
    expect(avantApresQuatreYeux(null, { kriActive: true })).toBeNull()
  })
})
