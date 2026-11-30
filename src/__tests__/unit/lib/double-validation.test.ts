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
