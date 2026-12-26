// Donnée golden (G2a) : statut qualité, champs neutres, validation par étapes, périmètre quatre yeux, remontée N3,
// garde d'édition réglementaire.
import { describe, expect, it } from 'vitest'
import {
  STATUTS_QUALITE, estStatutQualite, CHAMPS_NEUTRES, statutApresModification, appliquerValidation,
  exigeQuatreYeux, estNiveauSuperieur, classerRemontee, DEFAULT_REGLE_N3, TYPES_OBJET_QUALITE,
  objetsBloquantsEdition, partNonValidee,
} from '@/lib/qualite-donnee'
import type { ScaleConfig } from '@/lib/risk-scale'

// Échelle à 5 paliers (5 niveaux, scores jusqu'à 25)
const scale5: Partial<ScaleConfig> = {
  nbNiveaux: 5,
  seuilsMatrice: [
    { scoreMin: 1, scoreMax: 2, label: 'Négligeable', couleur: '#0f0' },
    { scoreMin: 3, scoreMax: 5, label: 'Faible', couleur: '#0f0' },
    { scoreMin: 6, scoreMax: 9, label: 'Modéré', couleur: '#ff0' },
    // volontairement dans le désordre : le tri par scoreMin est fait par la lib
    { scoreMin: 16, scoreMax: 25, label: 'Critique', couleur: '#f00' },
    { scoreMin: 10, scoreMax: 15, label: 'Majeur', couleur: '#f80' },
  ],
}

describe('statut qualité', () => {
  it('liste et garde de type', () => {
    expect(STATUTS_QUALITE).toEqual(['BROUILLON', 'VALIDE', 'VALIDE_4_YEUX'])
    expect(estStatutQualite('VALIDE')).toBe(true)
    expect(estStatutQualite('valide')).toBe(false)
    expect(estStatutQualite(null)).toBe(false)
    expect(estStatutQualite(3)).toBe(false)
  })
})

describe('champs neutres (D6)', () => {
  it('commentaires et pièces jointes ne font pas redescendre', () => {
    expect(CHAMPS_NEUTRES).toEqual(expect.arrayContaining(['commentaire', 'commentaires', 'piecesJointes', 'updatedAt', 'statutQualite']))
    expect(statutApresModification('VALIDE_4_YEUX', ['commentaires', 'piecesJointes'])).toBe('VALIDE_4_YEUX')
    expect(statutApresModification('VALIDE', [])).toBe('VALIDE')
  })
  it('un champ métier modifié → BROUILLON', () => {
    expect(statutApresModification('VALIDE_4_YEUX', ['commentaires', 'gravite'])).toBe('BROUILLON')
    expect(statutApresModification('VALIDE', ['libelle'])).toBe('BROUILLON')
    expect(statutApresModification('BROUILLON', ['libelle'])).toBe('BROUILLON')
  })
  it('liste de neutres personnalisée', () => {
    expect(statutApresModification('VALIDE', ['tags'], ['tags'])).toBe('VALIDE')
    expect(statutApresModification('VALIDE', ['commentaires'], ['tags'])).toBe('BROUILLON')
  })
})

describe('validation par étapes', () => {
  const base = { auteurId: 'a', valideursPrecedents: [] as string[], quatreYeuxRequis: true }
  it('auteur jamais valideur', () => {
    expect(appliquerValidation({ ...base, statut: 'BROUILLON', valideurId: 'a' })).toEqual({ erreur: 'auteur_exclu' })
    expect(appliquerValidation({ ...base, statut: 'VALIDE', valideurId: 'a', valideursPrecedents: ['b'] })).toEqual({ erreur: 'auteur_exclu' })
  })
  it('BROUILLON → VALIDE puis VALIDE_4_YEUX par un second valideur distinct', () => {
    expect(appliquerValidation({ ...base, statut: 'BROUILLON', valideurId: 'b' })).toEqual({ statut: 'VALIDE' })
    expect(appliquerValidation({ ...base, statut: 'VALIDE', valideurId: 'c', valideursPrecedents: ['b'] })).toEqual({ statut: 'VALIDE_4_YEUX' })
  })
  it('VALIDE sans valideur enregistré (existant repris) : la validation compte comme 1re, puis un 2e distinct', () => {
    expect(appliquerValidation({ ...base, statut: 'VALIDE', valideurId: 'b', valideursPrecedents: [] })).toEqual({ statut: 'VALIDE' })
    expect(appliquerValidation({ ...base, statut: 'VALIDE', valideurId: 'c', valideursPrecedents: ['b'] })).toEqual({ statut: 'VALIDE_4_YEUX' })
  })
  it('le second valideur ne peut pas être le premier', () => {
    expect(appliquerValidation({ ...base, statut: 'VALIDE', valideurId: 'b', valideursPrecedents: ['b'] })).toEqual({ erreur: 'valideur_deja_compte' })
  })
  it('VALIDE sans quatre yeux requis, ou VALIDE_4_YEUX → deja_valide', () => {
    expect(appliquerValidation({ ...base, quatreYeuxRequis: false, statut: 'VALIDE', valideurId: 'c', valideursPrecedents: ['b'] })).toEqual({ erreur: 'deja_valide' })
    expect(appliquerValidation({ ...base, statut: 'VALIDE_4_YEUX', valideurId: 'd', valideursPrecedents: ['b', 'c'] })).toEqual({ erreur: 'deja_valide' })
  })
  it('auteur null (import / MCP) : seule la distinction des valideurs compte', () => {
    expect(appliquerValidation({ ...base, auteurId: null, statut: 'BROUILLON', valideurId: 'b' })).toEqual({ statut: 'VALIDE' })
    expect(appliquerValidation({ ...base, auteurId: null, statut: 'VALIDE', valideurId: 'b', valideursPrecedents: ['b'] })).toEqual({ erreur: 'valideur_deja_compte' })
    expect(appliquerValidation({ ...base, auteurId: null, statut: 'VALIDE', valideurId: 'c', valideursPrecedents: ['b'] })).toEqual({ statut: 'VALIDE_4_YEUX' })
  })
})

describe('niveau supérieur (N3 sur l\'échelle de l\'org)', () => {
  it('échelle par défaut (4 paliers) : Majeur et Critique', () => {
    expect(estNiveauSuperieur(4, 4, null)).toBe(true)   // 16 Critique
    expect(estNiveauSuperieur(2, 4, null)).toBe(true)   // 8 Majeur
    expect(estNiveauSuperieur(2, 3, null)).toBe(false)  // 6 Modéré
    expect(estNiveauSuperieur(1, 1, undefined)).toBe(false)
  })
  it('échelle à 5 paliers : Majeur et Critique (tri par scoreMin)', () => {
    expect(estNiveauSuperieur(5, 5, scale5)).toBe(true)
    expect(estNiveauSuperieur(2, 5, scale5)).toBe(true)  // 10 Majeur
    expect(estNiveauSuperieur(3, 3, scale5)).toBe(false) // 9 Modéré
  })
  it('paliersN3 hors bornes ramenés dans [2, nb paliers]', () => {
    expect(estNiveauSuperieur(2, 4, null, 1)).toBe(true)    // ramené à 2 : Majeur compte
    expect(estNiveauSuperieur(2, 4, null, 0)).toBe(true)
    expect(estNiveauSuperieur(2, 4, null, -3)).toBe(true)
    expect(estNiveauSuperieur(1, 1, null, 99)).toBe(true)   // ramené à 4 : tout compte
    expect(estNiveauSuperieur(2, 2, null, 3)).toBe(true)    // 4 Modéré compte avec 3 paliers
    expect(estNiveauSuperieur(1, 2, null, 3)).toBe(false)   // 2 Mineur non
    expect(estNiveauSuperieur(2, 4, null, Number.NaN)).toBe(true)
    expect(estNiveauSuperieur(2, 3, null, Number.NaN)).toBe(false)
  })
  it('mode qualitatif : le niveau saisi par case prime', () => {
    const quali: Partial<ScaleConfig> = {
      matriceMode: 'QUALITATIVE',
      matriceQualitative: [{ gravite: 1, vraisemblance: 1, seuilLabel: 'Critique' }, { gravite: 4, vraisemblance: 4, seuilLabel: 'Mineur' }],
    }
    expect(estNiveauSuperieur(1, 1, quali)).toBe(true)
    expect(estNiveauSuperieur(4, 4, quali)).toBe(false)
    expect(estNiveauSuperieur(3, 3, quali)).toBe(true) // case non définie → repli quantitatif (9 Majeur)
  })
  it('gravité ou vraisemblance absente → false', () => {
    expect(estNiveauSuperieur(null, 4, null)).toBe(false)
    expect(estNiveauSuperieur(4, null, null)).toBe(false)
  })
})

describe('périmètre quatre yeux (D1)', () => {
  const on = { doubleValidationActive: true }
  it('option inactive → jamais', () => {
    expect(exigeQuatreYeux({ type: 'CONTRAT_TIC' }, { doubleValidationActive: false })).toBe(false)
    expect(exigeQuatreYeux({ type: 'INCIDENT', classeMajeur: true }, { doubleValidationActive: false, typesEtendus: ['INCIDENT'] })).toBe(false)
  })
  it('incident majeur, registre TIC, fonction critique ou importante', () => {
    expect(exigeQuatreYeux({ type: 'INCIDENT', classeMajeur: true }, on)).toBe(true)
    expect(exigeQuatreYeux({ type: 'INCIDENT', classeMajeur: false }, on)).toBe(false)
    expect(exigeQuatreYeux({ type: 'CONTRAT_TIC' }, on)).toBe(true)
    expect(exigeQuatreYeux({ type: 'PROCESSUS', criticiteDora: 'CRITIQUE' }, on)).toBe(true)
    expect(exigeQuatreYeux({ type: 'PROCESSUS', criticiteDora: 'IMPORTANTE' }, on)).toBe(true)
    expect(exigeQuatreYeux({ type: 'PROCESSUS', criticiteDora: null }, on)).toBe(false)
  })
  it('risque : reporté au régulateur ou niveau majeur / critique de l\'échelle de l\'org', () => {
    expect(exigeQuatreYeux({ type: 'RISQUE', gravite: 1, vraisemblance: 1, reporteRegulateur: true }, on)).toBe(true)
    expect(exigeQuatreYeux({ type: 'RISQUE', gravite: 4, vraisemblance: 4 }, on)).toBe(true)
    expect(exigeQuatreYeux({ type: 'RISQUE', gravite: 3, vraisemblance: 3 }, { ...on, scale: scale5 })).toBe(false)
    expect(exigeQuatreYeux({ type: 'RISQUE', gravite: 3, vraisemblance: 3 }, { ...on, scale: scale5, paliersN3: 3 })).toBe(true)
    expect(exigeQuatreYeux({ type: 'RISQUE', gravite: null, vraisemblance: null }, on)).toBe(false)
  })
  it('autres types : non par défaut, oui si l\'ADMIN élargit ; jamais de restriction', () => {
    expect(TYPES_OBJET_QUALITE).toEqual(expect.arrayContaining(['INCIDENT', 'CONTRAT_TIC', 'PROCESSUS', 'RISQUE', 'CONTROLE']))
    expect(exigeQuatreYeux({ type: 'CONTROLE' }, on)).toBe(false)
    expect(exigeQuatreYeux({ type: 'CONTROLE' }, { ...on, typesEtendus: ['CONTROLE'] })).toBe(true)
    expect(exigeQuatreYeux({ type: 'INCIDENT', classeMajeur: false }, { ...on, typesEtendus: ['INCIDENT'] })).toBe(true)
    expect(exigeQuatreYeux({ type: 'CONTRAT_TIC' }, { ...on, typesEtendus: [] })).toBe(true)
  })
})

describe('remontée N3 (D2 / D9)', () => {
  it('règle par défaut', () => {
    expect(DEFAULT_REGLE_N3).toEqual({ paliersN3: 2, criticiteAuditMin: 4 })
  })
  it('risque', () => {
    expect(classerRemontee({ type: 'RISQUE', gravite: 4, vraisemblance: 3 })).toBe('N3')
    expect(classerRemontee({ type: 'RISQUE', gravite: 1, vraisemblance: 3 })).toBe('AUTONOME')
    expect(classerRemontee({ type: 'RISQUE', gravite: null, vraisemblance: 3 })).toBe('AUTONOME')
    expect(classerRemontee({ type: 'RISQUE', gravite: 2, vraisemblance: 5 }, { scale: scale5 })).toBe('N3')
  })
  it('incident majeur', () => {
    expect(classerRemontee({ type: 'INCIDENT', classeMajeur: true })).toBe('N3')
    expect(classerRemontee({ type: 'INCIDENT', classeMajeur: false })).toBe('AUTONOME')
  })
  it('appétit : dépassement strict du seuil, pas la simple alerte', () => {
    expect(classerRemontee({ type: 'APPETIT', niveauResiduel: 9, seuil: 8 })).toBe('N3')
    expect(classerRemontee({ type: 'APPETIT', niveauResiduel: 8, seuil: 8 })).toBe('AUTONOME')
    expect(classerRemontee({ type: 'APPETIT', niveauResiduel: null, seuil: 8 })).toBe('AUTONOME')
    expect(classerRemontee({ type: 'APPETIT', niveauResiduel: 20, seuil: null })).toBe('AUTONOME')
  })
  it('contrôle clé en anomalie', () => {
    expect(classerRemontee({ type: 'CONTROLE', cle: true, resultat: 'ANOMALIE' })).toBe('N3')
    expect(classerRemontee({ type: 'CONTROLE', cle: false, resultat: 'ANOMALIE' })).toBe('AUTONOME')
    expect(classerRemontee({ type: 'CONTROLE', cle: true, resultat: 'CONFORME' })).toBe('AUTONOME')
  })
  it('constat d\'audit : criticité la plus haute par défaut, seuil abaissable et borné', () => {
    expect(classerRemontee({ type: 'CONSTAT_AUDIT', criticite: 4 })).toBe('N3')
    expect(classerRemontee({ type: 'CONSTAT_AUDIT', criticite: 3 })).toBe('AUTONOME')
    expect(classerRemontee({ type: 'CONSTAT_AUDIT', criticite: null })).toBe('AUTONOME')
    expect(classerRemontee({ type: 'CONSTAT_AUDIT', criticite: 3 }, { criticiteAuditMin: 3 })).toBe('N3')
    expect(classerRemontee({ type: 'CONSTAT_AUDIT', criticite: 4 }, { criticiteAuditMin: 9 })).toBe('N3') // ramené à 4
    expect(classerRemontee({ type: 'CONSTAT_AUDIT', criticite: 1 }, { criticiteAuditMin: 0 })).toBe('N3')  // ramené à 1
    // D13 : criticité de 1 à 4 ; on ne peut que l'abaisser (un seuil relevé au-delà de 4 reste à 4)
    expect(classerRemontee({ type: 'CONSTAT_AUDIT', criticite: 3 }, { criticiteAuditMin: 9 })).toBe('AUTONOME')
    expect(classerRemontee({ type: 'CONSTAT_AUDIT', criticite: 2 }, { criticiteAuditMin: 2 })).toBe('N3')
  })
})

describe('garde d\'édition réglementaire et part non validée', () => {
  const objets = [
    { id: '1', type: 'RISQUE' as const, statut: 'VALIDE_4_YEUX' as const, contestee: false, quatreYeuxRequis: true },
    { id: '2', type: 'RISQUE' as const, statut: 'VALIDE_4_YEUX' as const, contestee: true, quatreYeuxRequis: true, libelle: 'R2' },
    { id: '3', type: 'CONTRAT_TIC' as const, statut: 'VALIDE' as const, contestee: false, quatreYeuxRequis: true },
    { id: '4', type: 'CONTROLE' as const, statut: 'BROUILLON' as const, contestee: false, quatreYeuxRequis: false },
    { id: '5', type: 'CONTROLE' as const, statut: 'VALIDE' as const, contestee: false, quatreYeuxRequis: false },
  ]
  it('liste les objets bloquants avec leur raison', () => {
    expect(objetsBloquantsEdition(objets)).toEqual([
      { id: '2', type: 'RISQUE', libelle: 'R2', raison: 'contestee' },
      { id: '3', type: 'CONTRAT_TIC', raison: 'non_valide_4_yeux' },
      { id: '4', type: 'CONTROLE', raison: 'non_valide' },
    ])
    expect(objetsBloquantsEdition([])).toEqual([])
  })
  it('part non validée', () => {
    expect(partNonValidee(objets)).toEqual({ total: 5, brouillon: 1, valide: 2, valide4yeux: 2, contestees: 1, pourcentBrouillon: 20 })
    expect(partNonValidee([])).toEqual({ total: 0, brouillon: 0, valide: 0, valide4yeux: 0, contestees: 0, pourcentBrouillon: 0 })
    expect(partNonValidee([{ statut: 'BROUILLON', contestee: false }, { statut: 'VALIDE', contestee: false }, { statut: 'VALIDE', contestee: false }]).pourcentBrouillon).toBe(33)
  })
})
