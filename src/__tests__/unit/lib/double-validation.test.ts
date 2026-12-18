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
    expect(CIBLES_QUALITE).toEqual(['INCIDENT', 'CONTRAT_TIC', 'PROCESSUS', 'RISQUE', 'RISK_ITEM', 'ANALYSE'])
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
    expect(objetQualitePour('RISK_ITEM', { graviteResiduelle: 2, vraisemblanceResiduelle: null, reporteRegulateur: false }))
      .toEqual({ type: 'RISQUE', gravite: 2, vraisemblance: null, reporteRegulateur: false })
  })
  it('D12 : risque du registre coté sur sa cotation RÉSIDUELLE (l’inhérente est ignorée)', () => {
    expect(objetQualitePour('RISK_ITEM', { graviteInherente: 4, vraisemblanceInherente: 4, graviteResiduelle: 1, vraisemblanceResiduelle: 2 }))
      .toEqual({ type: 'RISQUE', gravite: 1, vraisemblance: 2, reporteRegulateur: false })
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

// ─── Lot G2c-2 : risques d'analyse validés au global (D11) ───
import { controlerCibleValidation, effetValidationAnalyse, analyseExigeValidationGlobale, CODES_ERREUR_EXECUTION, estCibleQualite } from '@/lib/double-validation'

describe('cible ANALYSE (D11)', () => {
  it('ANALYSE est une cible qualité, lue dans le payload d’une VALIDATION_4_YEUX', () => {
    expect(estCibleQualite('ANALYSE')).toBe(true)
    expect(lirePayload4Yeux({ cibleType: 'ANALYSE', etape: 2 })).toEqual({ cibleType: 'ANALYSE', etape: 2 })
  })
  it('une VALIDATION_4_YEUX ne cible plus un risque d’analyse isolé', () => {
    expect(controlerCibleValidation('RISQUE')).toBe('risque_analyse_valide_au_global')
    expect(controlerCibleValidation('ANALYSE')).toBeNull()
    expect(controlerCibleValidation('RISK_ITEM')).toBeNull()
    expect(controlerCibleValidation('INCIDENT')).toBeNull()
    expect(CODES_ERREUR_EXECUTION).toContain('risque_analyse_valide_au_global')
  })
  it('le signalement d’un risque isolé reste permis', () => {
    expect(validerPayloadRevue({ cibleType: 'RISQUE', motif: 'INEXACTE' })).toMatchObject({ ok: true })
    expect(validerPayloadRevue({ cibleType: 'ANALYSE', motif: 'AUTRE' })).toMatchObject({ ok: true })
  })
})

describe('effetValidationAnalyse', () => {
  const le = new Date('2026-11-14T10:00:00Z')
  const r = (id: string, statut: string, quatreYeuxRequis: boolean, valideurs: string[] = []) => ({ id, statut, valideurs, quatreYeuxRequis })
  const base = { auteurId: 'alice', valideurId: 'bob', maintenant: le }
  it('analyse sans risque : aucun patch, pas d’étape 2', () => {
    expect(effetValidationAnalyse({ ...base, risques: [] })).toEqual({ patches: [], ouvrirEtape2: false })
  })
  it('étape 1 : chaque risque passe VALIDE ; étape 2 ouverte si un risque requis reste VALIDE', () => {
    expect(effetValidationAnalyse({ ...base, risques: [r('r1', 'BROUILLON', true), r('r2', 'BROUILLON', false)] })).toEqual({
      patches: [
        { id: 'r1', statutAttendu: 'BROUILLON', patch: { statutQualite: 'VALIDE', qualiteValideurIds: ['bob'], qualiteValideLe: le } },
        { id: 'r2', statutAttendu: 'BROUILLON', patch: { statutQualite: 'VALIDE', qualiteValideurIds: ['bob'], qualiteValideLe: le } },
      ],
      ouvrirEtape2: true,
    })
    expect(effetValidationAnalyse({ ...base, risques: [r('r2', 'BROUILLON', false)] })).toMatchObject({ ouvrirEtape2: false })
  })
  it('déjà VALIDE_4_YEUX ou déjà validé (non requis) : ignorés', () => {
    expect(effetValidationAnalyse({ ...base, risques: [r('r1', 'VALIDE_4_YEUX', true, ['x', 'y']), r('r2', 'VALIDE', false, ['x'])] }))
      .toEqual({ patches: [], ouvrirEtape2: false })
  })
  it('étape 2 : les risques requis passent VALIDE_4_YEUX par un second valideur', () => {
    expect(effetValidationAnalyse({ ...base, valideurId: 'carol', risques: [r('r1', 'VALIDE', true, ['bob']), r('r2', 'VALIDE', false, ['bob'])] })).toEqual({
      patches: [{ id: 'r1', statutAttendu: 'VALIDE', patch: { statutQualite: 'VALIDE_4_YEUX', qualiteValideurIds: ['bob', 'carol'], qualiteValideLe: le } }],
      ouvrirEtape2: false,
    })
  })
  it('auteur ou valideur déjà compté : erreur globale', () => {
    expect(effetValidationAnalyse({ ...base, valideurId: 'alice', risques: [r('r1', 'BROUILLON', true)] })).toEqual({ erreur: 'auteur_exclu' })
    expect(effetValidationAnalyse({ ...base, risques: [r('r0', 'BROUILLON', false), r('r1', 'VALIDE', true, ['bob'])] })).toEqual({ erreur: 'valideur_deja_compte' })
  })
})

describe('analyseExigeValidationGlobale', () => {
  const b = { systematique: false, couvreAnalyse: true, nbRisques: 2, petiteStructure: false }
  it('quatre yeux couvrant les analyses : au moins un risque requis', () => {
    expect(analyseExigeValidationGlobale({ ...b, risquesRequis: [false, true] })).toBe(true)
    expect(analyseExigeValidationGlobale({ ...b, risquesRequis: [false, false] })).toBe(false)
    expect(analyseExigeValidationGlobale({ ...b, couvreAnalyse: false, risquesRequis: [true, false] })).toBe(false)
  })
  it('option systématique (anti-sous-déclaration) : imposée même sans risque majeur ni quatre yeux', () => {
    expect(analyseExigeValidationGlobale({ ...b, systematique: true, couvreAnalyse: false, risquesRequis: [false, false] })).toBe(true)
  })
  it('jamais sans risque, ni en petite structure (aucun valideur éligible hors propriétaire)', () => {
    expect(analyseExigeValidationGlobale({ ...b, systematique: true, nbRisques: 0, risquesRequis: [] })).toBe(false)
    expect(analyseExigeValidationGlobale({ ...b, systematique: true, petiteStructure: true, risquesRequis: [true, true] })).toBe(false)
  })
})

import { analyseValidableQualite, effetValidationEtape, repartitionContesteeAnalyse } from '@/lib/double-validation'
describe('analyseValidableQualite', () => {
  it('analyse soumise, approuvée ou terminée (gelée comprise, D13) ; sinon non', () => {
    for (const s of ['SOUMIS', 'APPROUVE', 'TERMINE']) expect(analyseValidableQualite(s)).toBe(true)
    for (const s of ['EN_COURS', 'REJETE', 'ARCHIVE', '???']) expect(analyseValidableQualite(s)).toBe(false)
  })
})

describe('effetValidationEtape', () => {
  const le = new Date('2026-11-14T10:00:00Z')
  const base = { statut: 'VALIDE', auteurId: null, valideurId: 'carol', valideursPrecedents: ['bob'], quatreYeuxRequis: false, maintenant: le }
  it('étape 2 devenue non requise (deja_valide) : rien à écrire, sans erreur', () => {
    expect(effetValidationEtape({ ...base, etape: 2 })).toEqual({ rien: true })
  })
  it('étape 1 : deja_valide reste une erreur ; les autres cas délèguent à effetValidation4Yeux', () => {
    expect(effetValidationEtape({ ...base, etape: 1 })).toEqual({ erreur: 'deja_valide' })
    expect(effetValidationEtape({ ...base, etape: 2, valideurId: 'bob', quatreYeuxRequis: true })).toEqual({ erreur: 'valideur_deja_compte' })
    expect(effetValidationEtape({ ...base, etape: 2, quatreYeuxRequis: true })).toMatchObject({ patch: { statutQualite: 'VALIDE_4_YEUX' } })
  })
})

describe('repartitionContesteeAnalyse (drapeau des risques à la décision d’une revue d’analyse)', () => {
  it('sans autre revue de l’analyse : drapeau maintenu seulement sur les risques ayant leur propre revue en attente', () => {
    expect(repartitionContesteeAnalyse(['r1', 'r2', 'r3'], ['r2'], false)).toEqual({ maintenus: ['r2'], leves: ['r1', 'r3'] })
  })
  it('autre revue de l’analyse en attente : drapeau maintenu partout', () => {
    expect(repartitionContesteeAnalyse(['r1', 'r2'], [], true)).toEqual({ maintenus: ['r1', 'r2'], leves: [] })
  })
})

// ─── Durcissement (lot L1 : SEC-1, MET-11, SEC-2, SEC-5) ────────────────────────────────────────────────────────────
import { etatFinalRegistre, decisionAcceptationRegistre, abaissementCriticiteTic, demandeVisible } from '@/lib/double-validation'
describe('decisionAcceptationRegistre (état final fusionné base + corps)', () => {
  const ap = { seuilGlobal: 6, parCategorie: {} }
  const base = { statut: 'ACCEPTE', graviteResiduelle: 2, vraisemblanceResiduelle: 2, taxonomieCode: null }
  it('etatFinalRegistre : le corps prime, un champ absent garde la base', () => {
    expect(etatFinalRegistre(base, { graviteResiduelle: 4 })).toEqual({ ...base, graviteResiduelle: 4 })
    expect(etatFinalRegistre(base, { vraisemblanceResiduelle: null })).toEqual({ ...base, vraisemblanceResiduelle: null })
  })
  it('SEC-1 : risque déjà ACCEPTE rendu hors appétit par la modification → demande, statut EVALUE', () => {
    expect(decisionAcceptationRegistre(base, { ...base, graviteResiduelle: 4 }, true, ap)).toEqual({ action: 'demander', statut: 'EVALUE' })
  })
  it('SEC-1 : transition vers ACCEPTE hors appétit → demande, statut d’origine conservé', () => {
    const b = { ...base, statut: 'TRAITE', graviteResiduelle: 3, vraisemblanceResiduelle: 3 }
    expect(decisionAcceptationRegistre(b, { ...b, statut: 'ACCEPTE' }, true, ap)).toEqual({ action: 'demander', statut: 'TRAITE' })
  })
  it('risque ACCEPTE dont la cotation résiduelle ne change pas : modification directe (déjà validé)', () => {
    const b = { ...base, graviteResiduelle: 3, vraisemblanceResiduelle: 3 }
    expect(decisionAcceptationRegistre(b, b, true, ap)).toEqual({ action: 'appliquer' })
  })
  it('MET-11 : passage à ACCEPTE sans cotation résiduelle refusé (option active seulement)', () => {
    const b = { ...base, statut: 'IDENTIFIE', graviteResiduelle: null, vraisemblanceResiduelle: null }
    expect(decisionAcceptationRegistre(b, { ...b, statut: 'ACCEPTE' }, true, ap)).toEqual({ action: 'refuser', error: 'cotation_residuelle_requise' })
    expect(decisionAcceptationRegistre(base, { ...base, vraisemblanceResiduelle: null }, true, ap)).toEqual({ action: 'refuser', error: 'cotation_residuelle_requise' })
    expect(decisionAcceptationRegistre(b, { ...b, statut: 'ACCEPTE' }, false, ap)).toEqual({ action: 'appliquer' })
    expect(decisionAcceptationRegistre(null, { ...b, statut: 'ACCEPTE' }, true, ap)).toEqual({ action: 'refuser', error: 'cotation_residuelle_requise' })
  })
  it('dans l’appétit, autre statut ou option inactive : appliquer', () => {
    expect(decisionAcceptationRegistre({ ...base, statut: 'TRAITE' }, base, true, ap)).toEqual({ action: 'appliquer' })
    expect(decisionAcceptationRegistre(base, { ...base, graviteResiduelle: 4, statut: 'TRAITE' }, true, ap)).toEqual({ action: 'appliquer' })
    expect(decisionAcceptationRegistre(base, { ...base, graviteResiduelle: 4 }, false, ap)).toEqual({ action: 'appliquer' })
  })
  it('statutCreationRegistre : ACCEPTE sans cotation résiduelle → erreur', () => {
    expect(statutCreationRegistre({ statut: 'ACCEPTE', graviteResiduelle: null, vraisemblanceResiduelle: null, taxonomieCode: null }, true, ap).erreur).toBe('cotation_residuelle_requise')
  })
})

describe('abaissementCriticiteTic (SEC-2)', () => {
  it('contrat critique ou important rendu non critique → soumis à validation', () => {
    expect(abaissementCriticiteTic('CRITIQUE', 'NON_CRITIQUE')).toBe(true)
    expect(abaissementCriticiteTic('IMPORTANTE', 'NON_CRITIQUE')).toBe(true)
    expect(abaissementCriticiteTic('CRITIQUE', 'IMPORTANTE')).toBe(false)
    expect(abaissementCriticiteTic('NON_CRITIQUE', 'NON_CRITIQUE')).toBe(false)
    expect(abaissementCriticiteTic('NON_CRITIQUE', 'CRITIQUE')).toBe(false)
  })
})

describe('demandeVisible (SEC-5)', () => {
  const d = { demandeurId: 'alice', valideurId: null as string | null }
  it('visible du demandeur, du valideur, ou de qui peut trancher ; masquée sinon', () => {
    expect(demandeVisible(d, 'alice', false)).toBe(true)
    expect(demandeVisible({ ...d, valideurId: 'bob' }, 'bob', false)).toBe(true)
    expect(demandeVisible(d, 'carol', true)).toBe(true)
    expect(demandeVisible(d, 'carol', false)).toBe(false)
  })
})

// ─── Lot L1-bis : état approuvé = état demandé ; import sans demandeur identifié ───────────────────────────────────
import { instantaneRegistre, cibleRegistreModifiee, erreurImportRegistre } from '@/lib/double-validation'

describe('acceptation du registre : instantané de la cotation demandée', () => {
  const etat = { statut: 'EVALUE', graviteResiduelle: 3, vraisemblanceResiduelle: 4, taxonomieCode: 'FRAUDE' }
  it('l’instantané ne garde que la cotation résiduelle et la catégorie', () => {
    expect(instantaneRegistre(etat)).toEqual({ graviteResiduelle: 3, vraisemblanceResiduelle: 4, taxonomieCode: 'FRAUDE' })
  })
  it('cible modifiée si la cotation ou la catégorie a changé depuis la demande', () => {
    const payload = instantaneRegistre(etat)
    expect(cibleRegistreModifiee(payload, etat)).toBe(false)
    const traite = { ...etat, statut: 'TRAITE' }
    expect(cibleRegistreModifiee(payload, traite)).toBe(false) // le statut n'est pas la cotation
    expect(cibleRegistreModifiee(payload, { ...etat, graviteResiduelle: 5, vraisemblanceResiduelle: 5 })).toBe(true)
    expect(cibleRegistreModifiee(payload, { ...etat, taxonomieCode: null })).toBe(true)
  })
  it('demande sans instantané (antérieure) : considérée modifiée, jamais exécutée à l’aveugle', () => {
    expect(cibleRegistreModifiee({}, etat)).toBe(true)
    expect(cibleRegistreModifiee(null, etat)).toBe(true)
  })
})

describe('import API : acceptation hors appétit sans demandeur identifié', () => {
  const horsAppetit = { statut: 'ACCEPTE', graviteResiduelle: 3, vraisemblanceResiduelle: 3, taxonomieCode: null }
  it('refusée si la clé n’a pas de créateur (sinon n’importe qui, y compris son auteur, l’approuverait)', () => {
    expect(erreurImportRegistre(horsAppetit, true, appetit, false)).toBe('demandeur_requis')
    expect(erreurImportRegistre(horsAppetit, true, appetit, true)).toBeNull()
  })
  it('dans l’appétit, option inactive ou statut autre : pas d’erreur ; non coté : cotation requise', () => {
    expect(erreurImportRegistre({ ...horsAppetit, graviteResiduelle: 1, vraisemblanceResiduelle: 1 }, true, appetit, false)).toBeNull()
    expect(erreurImportRegistre(horsAppetit, false, appetit, false)).toBeNull()
    expect(erreurImportRegistre({ ...horsAppetit, statut: 'EVALUE' }, true, appetit, false)).toBeNull()
    expect(erreurImportRegistre({ ...horsAppetit, graviteResiduelle: null }, true, appetit, true)).toBe('cotation_residuelle_requise')
  })
})

// ─── Fusion des deux lignées : qualité (G2b) + durcissement (L1) ───────────────────────────────────────────────────
describe('fusion qualité + durcissement', () => {
  it('les types de demande des deux lignées coexistent', () => {
    for (const t of ['ABAISSEMENT_CRITICITE_TIC', 'VALIDATION_4_YEUX', 'REVUE_DONNEE', 'ACCEPTATION_RISQUE_REGISTRE']) expect(TYPES_DEMANDE).toContain(t)
  })
  it('cible_modifiee est un code exposable (sinon erreur_interne masquerait l’annulation de la demande obsolète)', () => {
    expect(codeErreurPublic('cible_modifiee')).toBe('cible_modifiee')
  })
})

// ─── Arbitrage 1.0.6 (LOT 4) : même personne aux deux niveaux seulement avec l'option ───
import { appliquerValidation } from '@/lib/qualite-donnee'
import { API_ERROR_CODES } from '@/lib/api-error'
describe('N1 ≠ N2 (option memeValideurDeuxNiveauxActive)', () => {
  const p = { statut: 'VALIDE' as const, auteurId: 'auteur', valideurId: 'bob', valideursPrecedents: ['bob'], quatreYeuxRequis: true }
  it('par défaut : valideur_deja_compte', () => {
    expect(appliquerValidation(p)).toEqual({ erreur: 'valideur_deja_compte' })
  })
  it('option : la même personne valide le 2ᵉ niveau ; l’auteur reste exclu', () => {
    expect(appliquerValidation({ ...p, memeValideurAutorise: true })).toEqual({ statut: 'VALIDE_4_YEUX' })
    expect(appliquerValidation({ ...p, valideurId: 'auteur', memeValideurAutorise: true })).toEqual({ erreur: 'auteur_exclu' })
  })
  it('code d’erreur stable, traduit côté interface', () => {
    expect(API_ERROR_CODES as readonly string[]).toContain('valideur_deja_compte')
  })
})
