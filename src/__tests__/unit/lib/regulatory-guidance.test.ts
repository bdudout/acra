import { describe, it, expect } from 'vitest'
import { regulatoryObligations, suggestsComplianceModule, reportUsageNotes, nis2Classification, doraPrevailsOverNis2 } from '@/lib/regulatory-guidance'

// Obligations réglementaires différenciées selon le statut (issue #68).

describe('regulatoryObligations', () => {
  it('OIV → obligations SIIV + double régime NIS2 (issue #98)', () => {
    const o = regulatoryObligations('OIV')
    expect(o).toContain('oivAnssiSubmit')
    expect(o).toContain('oivSectorGuide')
    expect(o).toContain('oivCrisisExercise')
    expect(o).toEqual(expect.arrayContaining(['eeiRegister', 'eeiIncident']))
    expect(regulatoryObligations('OIV', 'Banque / Finance')).toEqual(expect.arrayContaining(['eeiRegisterFinance', 'eeiIncidentFinance']))
    expect(o).toContain('oivNis2Cumul') // double obligation OIV (LPM) + EEI (NIS2)
  })
  it('EEI (NIS2) → obligations NIS2 (notification d\'incident)', () => {
    const o = regulatoryObligations('EEI')
    expect(o.length).toBeGreaterThan(0)
    expect(o).toContain('eeiIncident')
  })
  it('EEI santé, télécoms, énergie, eau : ANSSI comme les autres secteurs (loi n° 2026-1234, art. 14 et 19 ; remplace #81 et #93)', () => {
    for (const secteur of ['Santé / Médico-social', 'Télécommunications', 'Énergie', 'Eau / Assainissement']) {
      expect(regulatoryObligations('EEI', secteur), secteur).toEqual(expect.arrayContaining(['eeiRegister', 'eeiIncident']))
    }
  })
  it('EEI + finance → autorité ACPR/AMF (issue #93)', () => {
    const o = regulatoryObligations('EEI', 'Banque / Finance')
    expect(o).toContain('eeiRegisterFinance')
    expect(o).toContain('eeiIncidentFinance')
  })
  it('EEI secteur non régulé spécifiquement → texte générique (ANSSI)', () => {
    const o = regulatoryObligations('EEI', 'Industrie / Manufacturing')
    expect(o).toContain('eeiIncident')
  })
  it('OSE (ancien statut) → au moins une obligation', () => {
    expect(regulatoryObligations('OSE').length).toBeGreaterThan(0)
  })
  it('aucun / null / inconnu → []', () => {
    expect(regulatoryObligations('aucun')).toEqual([])
    expect(regulatoryObligations(null)).toEqual([])
    expect(regulatoryObligations(undefined)).toEqual([])
    expect(regulatoryObligations('xxx')).toEqual([])
  })
})

describe('suggestsComplianceModule (issue #73)', () => {
  it('vrai pour les secteurs réglementés (NIS2 / régulés)', () => {
    for (const s of ['Banque / Finance', 'Santé / Médico-social', 'Énergie / Utilities',
      'Administration publique', 'Eau / Assainissement', 'Télécommunications', 'Défense / Sécurité nationale']) {
      expect(suggestsComplianceModule(s)).toBe(true)
    }
  })
  it('vrai dès qu\'un statut réglementaire est renseigné (même secteur neutre)', () => {
    expect(suggestsComplianceModule('Médias / Culture', 'EEI')).toBe(true)
    expect(suggestsComplianceModule(null, 'OIV')).toBe(true)
  })
  it('couvre l’enseignement supérieur et la recherche (ESR) (issue #101)', () => {
    expect(suggestsComplianceModule('Éducation / Recherche')).toBe(true)
    expect(suggestsComplianceModule('Université / enseignement supérieur')).toBe(true)
  })
  it('faux pour un secteur non réglementé sans statut', () => {
    expect(suggestsComplianceModule('Médias / Culture')).toBe(false)
    expect(suggestsComplianceModule('Tourisme / Hôtellerie-restauration', 'aucun')).toBe(false)
    expect(suggestsComplianceModule('')).toBe(false)
    expect(suggestsComplianceModule(null)).toBe(false)
  })
})

describe('reportUsageNotes (issues #70/#74)', () => {
  it('DORA sélectionné → note documentation risque ICT (art. 8)', () => {
    expect(reportUsageNotes(['DORA', 'ISO27001'], 'Banque / Finance')).toContain('doraArt8')
  })
  it('secteur public → note dossier d\'homologation SSI', () => {
    expect(reportUsageNotes(['ANSSI_HYG'], 'Administration publique')).toContain('homologationSSI')
    expect(reportUsageNotes([], 'Collectivité territoriale')).toContain('homologationSSI')
  })
  it('assurance → note d’articulation ORSA (Solvabilité II) (issue #96/#128)', () => {
    // En prod, un assureur a secteur = 'Banque / Finance' (libellé TOP-LEVEL de
    // SECTEURS_ACTIVITE) + sousSecteur = 'banque-assurance' (id). La note ORSA doit
    // se déclencher via le sous-secteur, pas seulement via le secteur top-level (#128).
    expect(reportUsageNotes([], 'Banque / Finance', false, 'banque-assurance')).toContain('orsaSolva2')
    // Le libellé de sous-secteur (« Assurance / mutuelle ») fonctionne aussi.
    expect(reportUsageNotes([], 'Assurance / mutuelle')).toContain('orsaSolva2')
    // Banque hors assurance (sans sous-secteur, ou sous-secteur ≠ assurance) → pas d'ORSA.
    expect(reportUsageNotes(['DORA'], 'Banque / Finance')).not.toContain('orsaSolva2')
    expect(reportUsageNotes(['DORA'], 'Banque / Finance', false, 'banque-detail')).not.toContain('orsaSolva2')
  })
  it('défense privée (BITD) avec VM classifiée → note homologation II 901 (issue #103)', () => {
    // Seulement si une valeur métier est classifiée (DR/SD)
    expect(reportUsageNotes(['ISO27001'], 'Défense / BITD', true)).toContain('homologationII901')
    // Défense sans VM classifiée → pas de note II 901
    expect(reportUsageNotes(['ISO27001'], 'Défense / BITD', false)).not.toContain('homologationII901')
    // Hors défense, même avec VM classifiée → pas de note II 901
    expect(reportUsageNotes([], 'Administration publique', true)).not.toContain('homologationII901')
  })
  it('ni DORA ni public → aucune note', () => {
    expect(reportUsageNotes(['ISO27001'], 'Tourisme / Hôtellerie-restauration')).toEqual([])
    expect(reportUsageNotes(undefined, null)).toEqual([])
  })
})

describe('nis2Classification (issues #85/#92)', () => {
  it('secteurs Annexe I → entité essentielle', () => {
    for (const s of ['Administration publique', 'Banque / Finance', 'Énergie / Utilities',
      'Santé / Médico-social', 'Télécommunications', 'Transports / Logistique', 'Eau / Assainissement',
      'Informatique / Numérique']) {
      expect(nis2Classification(s)).toBe('essentielle')
    }
  })
  it('secteurs Annexe II → entité importante (dont ESR — recherche)', () => {
    for (const s of ['Industrie / Manufacturing', 'Agriculture / Agroalimentaire',
      'E-commerce / Marketplace', 'Éducation / Recherche', 'Université / enseignement supérieur']) {
      expect(nis2Classification(s)).toBe('importante')
    }
  })
  it('hors périmètre NIS2 → null (défense exclue, commerce, juridique, immobilier…)', () => {
    for (const s of ['Défense / Sécurité nationale', 'Commerce / Distribution',
      "Professions juridiques / Cabinet d'avocats", 'Immobilier / Construction',
      'Médias / Culture', 'Tourisme / Hôtellerie-restauration', 'Associations / ESS', 'Autre', '']) {
      expect(nis2Classification(s)).toBeNull()
    }
  })
})

describe('doraPrevailsOverNis2 (issue #84)', () => {
  it('vrai pour le secteur financier', () => {
    expect(doraPrevailsOverNis2('Banque / Finance')).toBe(true)
    expect(doraPrevailsOverNis2('Assurance')).toBe(true)
  })
  it('faux hors finance', () => {
    expect(doraPrevailsOverNis2('Santé / Médico-social')).toBe(false)
    expect(doraPrevailsOverNis2(null)).toBe(false)
  })
})

// Pack postal, lot L1 : classification NIS2 par sous-secteur (directive (UE) 2022/2555, annexes I et II).
describe('nis2Classification — sous-secteurs', () => {
  it('fret / logistique seul : à confirmer (null) ; modes voyageurs : essentielle', () => {
    expect(nis2Classification('Transports / Logistique', ['transport-logistique'])).toBeNull()
    expect(nis2Classification('Transports / Logistique', ['transport-ferroviaire'])).toBe('essentielle')
    expect(nis2Classification('Transports / Logistique', ['transport-logistique', 'transport-aerien'])).toBe('essentielle')
  })
  it('sans sous-secteur : « logistique » seul ne suffit plus à déduire « essentielle »', () => {
    expect(nis2Classification('Transports / Logistique')).toBe('essentielle')
    expect(nis2Classification('Logistique')).toBeNull()
  })
  it('sous-secteur postal → importante (annexe II)', () => {
    expect(nis2Classification('Autre', ['postal-colis'])).toBe('importante')
  })
})

describe('nis2Classification — secteur postal (annexe II), 5 langues', () => {
  it('importante, avec ou sans sous-secteur', () => {
    for (const lib of ['Services postaux et d’expédition', 'Postal and courier services', 'Post- und Kurierdienste', 'Servicios postales y de mensajería', 'Servizi postali e di corriere']) expect(nis2Classification(lib), lib).toBe('importante')
    expect(nis2Classification("Services postaux et d’expédition", ['postal-colis'])).toBe('importante')
  })
})

// Pack postal, lot L8 : prestataires de services de confiance — directive (UE) 2022/2555, annexe I (8. Infrastructure
// numérique) ; entités essentielles quelle que soit leur taille s'ils sont qualifiés (art. 3, § 1, b), sinon importantes.
describe('nis2Classification — services de confiance', () => {
  it('numerique-confiance → importante (loi, art. 11, 3°) ; essentielle seulement si qualifié (art. 10, 4°), à confirmer', () => {
    expect(nis2Classification('Informatique / Numérique', ['numerique-confiance'])).toBe('importante')
  })
})


// L'assurance ne figure ni à l'annexe I ni à l'annexe II de NIS2 : aucun statut déduit, DORA s'applique.
describe('nis2Classification — assurance', () => {
  it('secteur ou sous-secteur assurance → null, avec renvoi DORA', () => {
    expect(nis2Classification('Assurance')).toBeNull()
    expect(nis2Classification('Banque / Finance', ['banque-assurance'])).toBeNull()
    expect(doraPrevailsOverNis2('Banque / Finance')).toBe(true)
  })
  it('bancassurance : l\'activité bancaire reste classée', () => {
    expect(nis2Classification('Banque / Finance', ['banque-detail', 'banque-assurance'])).toBe('essentielle')
  })
})
