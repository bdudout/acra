// Lot G2c-3 : corps d'une demande de validation qualité et badge agrégé d'une analyse.
import { describe, expect, it } from 'vitest'
import { controlerAnalyseDemandable, statutQualiteAgrege, validerDemandeValidation } from '@/lib/qualite-demande'
import { peutDemanderValidationQualite } from '@/lib/permissions'

describe('validerDemandeValidation', () => {
  it('cible connue et id → ok', () => {
    expect(validerDemandeValidation({ cibleType: 'INCIDENT', cibleId: 'i1' })).toEqual({ ok: true, cibleType: 'INCIDENT', cibleId: 'i1' })
    expect(validerDemandeValidation({ cibleType: 'ANALYSE', cibleId: 'a1', autre: 1 })).toEqual({ ok: true, cibleType: 'ANALYSE', cibleId: 'a1' })
  })
  it('type inconnu → cible_type_invalide ; id manquant → cible_id_invalide', () => {
    expect(validerDemandeValidation({ cibleType: 'FOO', cibleId: 'x' })).toEqual({ ok: false, erreur: 'cible_type_invalide' })
    expect(validerDemandeValidation({ cibleType: 'INCIDENT', cibleId: ' ' })).toEqual({ ok: false, erreur: 'cible_id_invalide' })
    expect(validerDemandeValidation(null)).toEqual({ ok: false, erreur: 'cible_type_invalide' })
  })
  it('risque d’analyse isolé refusé (validation au global)', () => {
    expect(validerDemandeValidation({ cibleType: 'RISQUE', cibleId: 'r1' })).toEqual({ ok: false, erreur: 'risque_analyse_valide_au_global' })
  })
})

describe('statutQualiteAgrege', () => {
  it('aucun risque → BROUILLON, non contestée', () => {
    expect(statutQualiteAgrege([])).toEqual({ statut: 'BROUILLON', contestee: false })
  })
  it('un brouillon suffit à rendre l’analyse BROUILLON', () => {
    expect(statutQualiteAgrege([{ statutQualite: 'VALIDE_4_YEUX', contestee: false }, { statutQualite: 'BROUILLON', contestee: false }]).statut).toBe('BROUILLON')
  })
  it('statut inconnu lu comme BROUILLON', () => {
    expect(statutQualiteAgrege([{ statutQualite: 'XX', contestee: false }]).statut).toBe('BROUILLON')
  })
  it('au moins un VALIDE (sans brouillon) → VALIDE ; tous VALIDE_4_YEUX → VALIDE_4_YEUX', () => {
    expect(statutQualiteAgrege([{ statutQualite: 'VALIDE', contestee: false }, { statutQualite: 'VALIDE_4_YEUX', contestee: false }]).statut).toBe('VALIDE')
    expect(statutQualiteAgrege([{ statutQualite: 'VALIDE_4_YEUX', contestee: false }]).statut).toBe('VALIDE_4_YEUX')
  })
  it('contestée dès qu’un risque l’est', () => {
    expect(statutQualiteAgrege([{ statutQualite: 'VALIDE', contestee: true }, { statutQualite: 'VALIDE', contestee: false }]).contestee).toBe(true)
  })
})

describe('peutDemanderValidationQualite', () => {
  it('LECTEUR refusé, autres rôles admis', () => {
    expect(peutDemanderValidationQualite('LECTEUR')).toBe(false)
    expect(peutDemanderValidationQualite('ANALYSTE')).toBe(true)
    expect(peutDemanderValidationQualite('METIER')).toBe(true)
  })
  // KO-B1 (recette v2 2026-12-16) : la DIRECTION_METIER lit sans écrire (registre, analyses en lecture seule) ; elle ne
  // demande pas la validation qualité d'une donnée qu'elle ne produit pas. Mêmes règles que les rôles sans écriture.
  it('KO-B1 : DIRECTION_METIER, AUDITEUR et LECTEUR refusés ; les rôles qui produisent la donnée admis', () => {
    for (const r of ['DIRECTION_METIER', 'AUDITEUR', 'LECTEUR'] as const) expect(peutDemanderValidationQualite(r)).toBe(false)
    for (const r of ['ANALYSTE', 'METIER', 'RISK_MANAGER', 'RSSI', 'CONTROLEUR', 'CONFORMITE', 'DPO', 'ADMIN', 'SUPER_ADMIN'] as const) {
      expect(peutDemanderValidationQualite(r)).toBe(true)
    }
  })
})

describe('controlerAnalyseDemandable', () => {
  it('analyse non soumise → ANALYSE_NON_SOUMISE ; sans risque → analyse_sans_risque ; sinon null', () => {
    expect(controlerAnalyseDemandable('EN_COURS', 3)).toBe('ANALYSE_NON_SOUMISE')
    expect(controlerAnalyseDemandable('SOUMIS', 0)).toBe('analyse_sans_risque')
    expect(controlerAnalyseDemandable('APPROUVE', 2)).toBeNull()
    expect(controlerAnalyseDemandable('TERMINE', 1)).toBeNull()
  })
})

// O7 (rejeu v2-2, 2026-12-16) : badge « En validation » d'une analyse. La demande de validation globale de ses risques
// (VALIDATION_4_YEUX, créée à la soumission) n'est décidable que sur une analyse SOUMIS, APPROUVE ou TERMINE (D13) ;
// sur une analyse archivée ou rouverte (EN_COURS, REJETE), la demande restée EN_ATTENTE ne peut plus être tranchée :
// le badge ne l'affiche pas (aucune donnée supprimée).
import { validationAnalyseEnCours } from '@/lib/qualite-demande'
describe('validationAnalyseEnCours (O7)', () => {
  it('demande en attente sur une analyse soumise, approuvée ou terminée : en validation', () => {
    for (const s of ['SOUMIS', 'APPROUVE', 'TERMINE']) expect(validationAnalyseEnCours(s, true)).toBe(true)
  })
  it('demande en attente sur une analyse archivée, en cours ou rejetée : pas de badge', () => {
    for (const s of ['ARCHIVE', 'EN_COURS', 'REJETE']) expect(validationAnalyseEnCours(s, true)).toBe(false)
  })
  it('aucune demande en attente : jamais « En validation »', () => {
    for (const s of ['SOUMIS', 'APPROUVE', 'TERMINE', 'ARCHIVE']) expect(validationAnalyseEnCours(s, false)).toBe(false)
    expect(validationAnalyseEnCours('TERMINE', undefined)).toBe(false)
  })
})
