// Double validation (quatre yeux) : quand une action l'exige, et qui peut décider (jamais le demandeur ; droit requis).
import { describe, expect, it } from 'vitest'
import { risquesHorsAppetit, contratTicCritique, risqueRegistreHorsAppetit, controlerDecision } from '@/lib/double-validation'

const appetit = { seuilGlobal: 8, parCategorie: { FRAUDE: 4 } }

describe('déclencheurs', () => {
  it('analyse : risques résiduels au-dessus du seuil applicable (catégorie, sinon global)', () => {
    expect(risquesHorsAppetit([{ niveauResiduel: 9, taxonomieCode: null }, { niveauResiduel: 6, taxonomieCode: null }], appetit)).toBe(1)
    expect(risquesHorsAppetit([{ niveauResiduel: 6, taxonomieCode: 'FRAUDE' }], appetit)).toBe(1)
    expect(risquesHorsAppetit([{ niveauResiduel: null, taxonomieCode: null }], appetit)).toBe(0)
    expect(risquesHorsAppetit([{ niveauResiduel: 25, taxonomieCode: null }], { seuilGlobal: null, parCategorie: {} })).toBe(0)
  })
  it('registre : résiduel = gravité × vraisemblance résiduelles', () => {
    expect(risqueRegistreHorsAppetit({ graviteResiduelle: 3, vraisemblanceResiduelle: 3, taxonomieCode: null }, appetit)).toBe(true)
    expect(risqueRegistreHorsAppetit({ graviteResiduelle: 2, vraisemblanceResiduelle: 4, taxonomieCode: null }, appetit)).toBe(false)
    expect(risqueRegistreHorsAppetit({ graviteResiduelle: null, vraisemblanceResiduelle: 4, taxonomieCode: null }, appetit)).toBe(false)
  })
  it('contrat TIC : critique ou important (fonction critique ou importante au sens DORA)', () => {
    expect(contratTicCritique('CRITIQUE')).toBe(true)
    expect(contratTicCritique('IMPORTANTE')).toBe(true)
    expect(contratTicCritique('NON_CRITIQUE')).toBe(false)
  })
})

describe('controlerDecision', () => {
  const base = { statut: 'EN_ATTENTE', demandeurId: 'alice', valideurId: 'bob', decision: 'APPROUVER' as const, autorise: true }
  it('une autre personne habilitée approuve', () => {
    expect(controlerDecision(base)).toBeNull()
  })
  it('le demandeur ne peut ni approuver ni rejeter sa propre demande, mais peut l’annuler', () => {
    expect(controlerDecision({ ...base, valideurId: 'alice' })).toBe('auto_validation_interdite')
    expect(controlerDecision({ ...base, valideurId: 'alice', decision: 'REJETER', motif: 'x' })).toBe('auto_validation_interdite')
    expect(controlerDecision({ ...base, valideurId: 'alice', decision: 'ANNULER', autorise: false })).toBeNull()
  })
  it('droit requis pour approuver ou rejeter ; seul le demandeur annule', () => {
    expect(controlerDecision({ ...base, autorise: false })).toBe('droits_insuffisants')
    expect(controlerDecision({ ...base, decision: 'ANNULER' })).toBe('annulation_reservee_au_demandeur')
  })
  it('un rejet doit être motivé ; une demande déjà tranchée ne bouge plus', () => {
    expect(controlerDecision({ ...base, decision: 'REJETER' })).toBe('motif_requis')
    expect(controlerDecision({ ...base, statut: 'APPROUVEE' })).toBe('demande_close')
  })
})

import { statutCreationRegistre } from '@/lib/double-validation'
describe('statutCreationRegistre (création directe au statut ACCEPTE)', () => {
  const appetit2 = { seuilGlobal: 6, parCategorie: {} }
  const r = { intitule: 'x', statut: 'ACCEPTE', graviteResiduelle: 3, vraisemblanceResiduelle: 3, taxonomieCode: null }
  it('hors appétit, option active : enregistré EVALUE + demande', () => {
    expect(statutCreationRegistre(r, true, appetit2)).toEqual({ item: { ...r, statut: 'EVALUE' }, demander: true })
  })
  it('dans l’appétit, option inactive ou autre statut : inchangé', () => {
    expect(statutCreationRegistre({ ...r, graviteResiduelle: 2 }, true, appetit2).demander).toBe(false)
    expect(statutCreationRegistre(r, false, appetit2)).toEqual({ item: r, demander: false })
    expect(statutCreationRegistre({ ...r, statut: 'TRAITE' }, true, appetit2).demander).toBe(false)
  })
})

// ─── Lot G2b : donnée golden (VALIDATION_4_YEUX, REVUE_DONNEE) ───
import {
  TYPES_DEMANDE, CIBLES_QUALITE, MOTIFS_REVUE, validerPayloadRevue, lirePayload4Yeux, effetRevue, effetValidation4Yeux, objetQualitePour, MAX_MOTIF,
} from '@/lib/double-validation'
import { peutEcrireRegistreRisques } from '@/lib/permissions'

describe('nouveaux types de demande', () => {
  it('VALIDATION_4_YEUX et REVUE_DONNEE généralisent DemandeValidation', () => {
    expect(TYPES_DEMANDE).toContain('VALIDATION_4_YEUX')
    expect(TYPES_DEMANDE).toContain('REVUE_DONNEE')
    expect(CIBLES_QUALITE).toEqual(['INCIDENT', 'CONTRAT_TIC', 'PROCESSUS', 'RISQUE', 'RISK_ITEM'])
    expect(MOTIFS_REVUE).toEqual(['INEXACTE', 'OBSOLETE', 'DOUBLON', 'AUTRE'])
  })
})

describe('validerPayloadRevue', () => {
  it('payload propre : commentaire nettoyé, champs inconnus retirés', () => {
    expect(validerPayloadRevue({ cibleType: 'INCIDENT', motif: 'INEXACTE', commentaire: '  date fausse ', x: 1 }))
      .toEqual({ ok: true, payload: { cibleType: 'INCIDENT', motif: 'INEXACTE', commentaire: 'date fausse' } })
    expect(validerPayloadRevue({ cibleType: 'RISK_ITEM', motif: 'DOUBLON', commentaire: '   ' }))
      .toEqual({ ok: true, payload: { cibleType: 'RISK_ITEM', motif: 'DOUBLON' } })
  })
  it('codes d’erreur stables', () => {
    expect(validerPayloadRevue(null)).toEqual({ ok: false, erreur: 'cible_type_invalide' })
    expect(validerPayloadRevue({ cibleType: 'ACTIF', motif: 'AUTRE' })).toEqual({ ok: false, erreur: 'cible_type_invalide' })
    expect(validerPayloadRevue({ cibleType: 'INCIDENT' })).toEqual({ ok: false, erreur: 'motif_signalement_invalide' })
    expect(validerPayloadRevue({ cibleType: 'INCIDENT', motif: 'FAUX' })).toEqual({ ok: false, erreur: 'motif_signalement_invalide' })
    expect(validerPayloadRevue({ cibleType: 'INCIDENT', motif: 'AUTRE', commentaire: 'x'.repeat(MAX_MOTIF + 1) })).toEqual({ ok: false, erreur: 'commentaire_trop_long' })
    expect(validerPayloadRevue({ cibleType: 'INCIDENT', motif: 'AUTRE', commentaire: 3 })).toEqual({ ok: false, erreur: 'commentaire_trop_long' })
  })
})

describe('lirePayload4Yeux', () => {
  it('lit la cible et l’étape (1 par défaut) ; cible inconnue → null', () => {
    expect(lirePayload4Yeux({ cibleType: 'PROCESSUS', etape: 2 })).toEqual({ cibleType: 'PROCESSUS', etape: 2 })
    expect(lirePayload4Yeux({ cibleType: 'RISQUE' })).toEqual({ cibleType: 'RISQUE', etape: 1 })
    expect(lirePayload4Yeux({ cibleType: 'RISQUE', etape: 7 })).toEqual({ cibleType: 'RISQUE', etape: 1 })
    expect(lirePayload4Yeux({ cibleType: 'TIERS' })).toBeNull()
    expect(lirePayload4Yeux('x')).toBeNull()
  })
})

describe('effetRevue', () => {
  it('signalement fondé : retour en BROUILLON, valideurs vidés, drapeau levé', () => {
    expect(effetRevue('APPROUVER')).toEqual({ statutQualite: 'BROUILLON', contestee: false, qualiteValideurIds: [], qualiteValideLe: null })
  })
  it('signalement rejeté ou annulé : seul le drapeau est levé', () => {
    expect(effetRevue('REJETER')).toEqual({ contestee: false })
    expect(effetRevue('ANNULER')).toEqual({ contestee: false })
  })
  it('une autre revue en attente sur la même cible maintient le drapeau', () => {
    expect(effetRevue('REJETER', true)).toEqual({ contestee: true })
    expect(effetRevue('APPROUVER', true)).toMatchObject({ statutQualite: 'BROUILLON', contestee: true })
  })
})

describe('effetValidation4Yeux', () => {
  const le = new Date('2026-11-14T10:00:00Z')
  const base = { statut: 'BROUILLON', auteurId: 'alice', valideurId: 'bob', valideursPrecedents: [] as string[], quatreYeuxRequis: true, maintenant: le }
  it('étape 1 : BROUILLON → VALIDE, ouvre l’étape 2 si quatre yeux requis', () => {
    expect(effetValidation4Yeux(base)).toEqual({ patch: { statutQualite: 'VALIDE', qualiteValideurIds: ['bob'], qualiteValideLe: le }, ouvrirEtape2: true })
    expect(effetValidation4Yeux({ ...base, quatreYeuxRequis: false })).toMatchObject({ ouvrirEtape2: false })
  })
  it('depuis BROUILLON, les anciens valideurs sont oubliés (redescente)', () => {
    expect(effetValidation4Yeux({ ...base, valideursPrecedents: ['carol'] })).toMatchObject({ patch: { qualiteValideurIds: ['bob'] } })
  })
  it('étape 2 : VALIDE → VALIDE_4_YEUX par un second valideur distinct', () => {
    expect(effetValidation4Yeux({ ...base, statut: 'VALIDE', valideurId: 'carol', valideursPrecedents: ['bob'] }))
      .toEqual({ patch: { statutQualite: 'VALIDE_4_YEUX', qualiteValideurIds: ['bob', 'carol'], qualiteValideLe: le }, ouvrirEtape2: false })
  })
  it('existant repris en VALIDE sans valideur : pas de VALIDE_4_YEUX en une étape', () => {
    expect(effetValidation4Yeux({ ...base, statut: 'VALIDE', valideursPrecedents: [] }))
      .toEqual({ patch: { statutQualite: 'VALIDE', qualiteValideurIds: ['bob'], qualiteValideLe: le }, ouvrirEtape2: true })
  })
  it('refus : auteur, même valideur, déjà validé ; statut inconnu lu comme BROUILLON', () => {
    expect(effetValidation4Yeux({ ...base, valideurId: 'alice' })).toEqual({ erreur: 'auteur_exclu' })
    expect(effetValidation4Yeux({ ...base, statut: 'VALIDE', valideursPrecedents: ['bob'] })).toEqual({ erreur: 'valideur_deja_compte' })
    expect(effetValidation4Yeux({ ...base, statut: 'VALIDE_4_YEUX', valideursPrecedents: ['x', 'y'] })).toEqual({ erreur: 'deja_valide' })
    expect(effetValidation4Yeux({ ...base, statut: 'VALIDE', quatreYeuxRequis: false })).toEqual({ erreur: 'deja_valide' })
    expect(effetValidation4Yeux({ ...base, statut: '???' })).toMatchObject({ patch: { statutQualite: 'VALIDE' } })
  })
})

describe('objetQualitePour (périmètre du quatre yeux par type de cible)', () => {
  it('incident majeur = date de classement majeur posée', () => {
    expect(objetQualitePour('INCIDENT', { doraClasseMajeurLe: new Date() })).toEqual({ type: 'INCIDENT', classeMajeur: true })
    expect(objetQualitePour('INCIDENT', { doraClasseMajeurLe: null })).toEqual({ type: 'INCIDENT', classeMajeur: false })
  })
  it('contrat TIC, processus, risques d’analyse et du registre', () => {
    expect(objetQualitePour('CONTRAT_TIC', {})).toEqual({ type: 'CONTRAT_TIC' })
    expect(objetQualitePour('PROCESSUS', { criticiteDora: 'CRITIQUE' })).toEqual({ type: 'PROCESSUS', criticiteDora: 'CRITIQUE' })
    expect(objetQualitePour('RISQUE', { gravite: 4, vraisemblance: 3, reporteRegulateur: true }))
      .toEqual({ type: 'RISQUE', gravite: 4, vraisemblance: 3, reporteRegulateur: true })
    expect(objetQualitePour('RISK_ITEM', { graviteInherente: 2, vraisemblanceInherente: null, reporteRegulateur: false }))
      .toEqual({ type: 'RISQUE', gravite: 2, vraisemblance: null, reporteRegulateur: false })
  })
})

describe('peutEcrireRegistreRisques', () => {
  it('tout rôle sauf LECTEUR (comme la route du registre)', () => {
    expect(peutEcrireRegistreRisques('LECTEUR')).toBe(false)
    expect(peutEcrireRegistreRisques('ANALYSTE')).toBe(true)
    expect(peutEcrireRegistreRisques('ADMIN')).toBe(true)
  })
})

import { patchApresModification } from '@/lib/double-validation'
describe('patchApresModification (redescente en BROUILLON)', () => {
  it('champ non neutre modifié sur une donnée validée : BROUILLON, valideurs et date vidés', () => {
    expect(patchApresModification('VALIDE_4_YEUX', ['intitule'])).toEqual({ statutQualite: 'BROUILLON', qualiteValideurIds: [], qualiteValideLe: null })
  })
  it('champs neutres seuls, ou donnée déjà en BROUILLON : aucun patch', () => {
    expect(patchApresModification('VALIDE', ['commentaire'])).toEqual({})
    expect(patchApresModification('BROUILLON', ['intitule'])).toEqual({})
    expect(patchApresModification('???', ['intitule'])).toEqual({})
  })
})

import { effetValidation4Yeux as eff4, codeErreurPublic } from '@/lib/double-validation'
describe('G2b corrections', () => {
  const le = new Date('2026-11-14T10:00:00Z')
  it('VALIDE repris sans valideur : 1re validation enregistrée, étape 2 ouverte', () => {
    expect(eff4({ statut: 'VALIDE', auteurId: null, valideurId: 'bob', valideursPrecedents: [], quatreYeuxRequis: true, maintenant: le }))
      .toEqual({ patch: { statutQualite: 'VALIDE', qualiteValideurIds: ['bob'], qualiteValideLe: le }, ouvrirEtape2: true })
  })
  it('codeErreurPublic : codes métier connus seulement, sinon erreur_interne', () => {
    for (const c of ['cible_introuvable', 'conflit_concurrent', 'valideur_deja_compte', 'auteur_exclu', 'deja_valide', 'cible_type_invalide', 'ANALYSE_GELEE', 'RISQUES_NON_COTES', 'ANALYSE_NON_SOUMISE']) expect(codeErreurPublic(c)).toBe(c)
    expect(codeErreurPublic('P2025')).toBe('erreur_interne')
    expect(codeErreurPublic(undefined)).toBe('erreur_interne')
  })
})
