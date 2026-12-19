// ─── Recette 2026-12-16 : ADMIN valideur du registre (option à 3 niveaux), quatre yeux désactivé, AUDITEUR, FORCE_OFF ───
import { describe, it, expect } from 'vitest'
import { peutValiderQualiteRisques, peutDemanderValidationQualite } from '@/lib/permissions'
import { couvertureValidationQualite, roleValideurQualite, valideurEligibleExiste, blocageDemandeValidation } from '@/lib/qualite-demande'
import { DEFAULT_ORG_CONFIG, resolveOrgConfig, BOOL_KEYS, type RawOrgConfig } from '@/lib/org-config'
import { GOVERNABLE_MODULES, sanitizeModulesPolicy, resolveModuleActivation, ecritureRefuseeParPolitique } from '@/lib/module-policy'
import type { CibleQualite } from '@/lib/double-validation'

describe('Option « L’administrateur peut valider les risques du registre » (adminValideurRisquesActive)', () => {
  it('défaut : désactivée (rétrocompatible)', () => {
    expect(DEFAULT_ORG_CONFIG.adminValideurRisquesActive).toBe(false)
    expect(resolveOrgConfig([]).adminValideurRisquesActive).toBe(false)
  })
  it('toggle booléen hérité de l’organisation parente', () => {
    expect(BOOL_KEYS).toContain('adminValideurRisquesActive')
    const parent = { adminValideurRisquesActive: true } as unknown as RawOrgConfig
    expect(resolveOrgConfig([null, parent]).adminValideurRisquesActive).toBe(true)
    const filiale = { adminValideurRisquesActive: false } as unknown as RawOrgConfig
    expect(resolveOrgConfig([filiale, parent]).adminValideurRisquesActive).toBe(false)
  })
  it('gouvernable par la politique d’instance (PER_ORG / FORCE_ON / FORCE_OFF)', () => {
    expect(GOVERNABLE_MODULES).toContain('adminValideurRisques')
    expect(sanitizeModulesPolicy({ adminValideurRisques: 'FORCE_ON' })).toEqual({ adminValideurRisques: 'FORCE_ON' })
  })
})

describe('peutValiderQualiteRisques avec l’option', () => {
  it('sans option : RM et RSSI seulement', () => {
    expect(peutValiderQualiteRisques('ADMIN')).toBe(false)
    expect(peutValiderQualiteRisques('ADMIN', { adminValideur: false })).toBe(false)
  })
  it('avec option : l’ADMIN devient valideur, pas les autres rôles', () => {
    expect(peutValiderQualiteRisques('ADMIN', { adminValideur: true })).toBe(true)
    expect(peutValiderQualiteRisques('RSSI', { adminValideur: true })).toBe(true)
    expect(peutValiderQualiteRisques('ANALYSTE', { adminValideur: true })).toBe(false)
    expect(peutValiderQualiteRisques('AUDITEUR', { adminValideur: true })).toBe(false)
  })
})

describe('roleValideurQualite / valideurEligibleExiste avec l’option', () => {
  it('risques (registre, analyse) : ADMIN éligible seulement avec l’option', () => {
    for (const c of ['RISK_ITEM', 'RISQUE', 'ANALYSE'] as const) {
      expect(roleValideurQualite(c, 'ADMIN', false)).toBe(false)
      expect(roleValideurQualite(c, 'ADMIN', false, true)).toBe(true)
    }
  })
  it('n’élargit pas les autres objets (incident, contrat TIC)', () => {
    expect(roleValideurQualite('INCIDENT', 'LECTEUR', false, true)).toBe(false)
    expect(roleValideurQualite('CONTRAT_TIC', 'ANALYSTE', false, true)).toBe(false)
  })
  it('organisation « un RSSI + un ADMIN, sans RM » : un valideur existe dès que l’option est active', () => {
    const base = { cibleType: 'RISK_ITEM' as const, demandeurId: 'rssi', secondeLigneActive: true, membres: [{ userId: 'rssi', role: 'RSSI' }, { userId: 'adm', role: 'ADMIN' }] }
    expect(valideurEligibleExiste(base)).toBe(false)
    expect(valideurEligibleExiste({ ...base, adminValideur: true })).toBe(true)
  })
})

describe('Quatre yeux désactivé : toute demande d’étape 1 refusée (sans régression B-K7)', () => {
  const desactive = { quatreYeuxNiveau: 'DESACTIVE', quatreYeuxActions: [] as string[] }
  it('aucun type d’objet n’est couvert', () => {
    for (const c of ['INCIDENT', 'CONTRAT_TIC', 'PROCESSUS', 'RISQUE', 'RISK_ITEM', 'ANALYSE'] as CibleQualite[]) {
      expect(couvertureValidationQualite(desactive, c)).toBe(false)
    }
  })
  it('motif quatre_yeux_inactif prioritaire, puis aucun_valideur inchangé', () => {
    expect(blocageDemandeValidation({ couvert: false, valideurEligible: true })).toBe('quatre_yeux_inactif')
    expect(blocageDemandeValidation({ couvert: true, valideurEligible: false })).toBe('aucun_valideur')
  })
})

describe('POST /api/qualite/validations : AUDITEUR exclu (3ᵉ ligne)', () => {
  it('l’AUDITEUR et le LECTEUR ne peuvent pas demander la validation ; l’ANALYSTE le peut', () => {
    expect(peutDemanderValidationQualite('AUDITEUR')).toBe(false)
    expect(peutDemanderValidationQualite('LECTEUR')).toBe(false)
    expect(peutDemanderValidationQualite('ANALYSTE')).toBe(true)
  })
})

describe('ecritureRefuseeParPolitique : toggle verrouillé par la politique d’instance', () => {
  it('FORCE_OFF : écrire true est refusé (resolveModuleActivation le forcerait à false)', () => {
    expect(resolveModuleActivation('FORCE_OFF', true)).toBe(false)
    expect(ecritureRefuseeParPolitique({ incidents: 'FORCE_OFF' }, { incidentsActive: true })).toBe('incidents')
  })
  it('FORCE_ON : écrire false est refusé', () => {
    expect(ecritureRefuseeParPolitique({ kri: 'FORCE_ON' }, { kriActive: false })).toBe('kri')
  })
  it('valeur conforme à la politique, PER_ORG ou champ absent : accepté', () => {
    expect(ecritureRefuseeParPolitique({ incidents: 'FORCE_OFF' }, { incidentsActive: false })).toBeNull()
    expect(ecritureRefuseeParPolitique({ incidents: 'PER_ORG' }, { incidentsActive: true })).toBeNull()
    expect(ecritureRefuseeParPolitique({ incidents: 'FORCE_OFF' }, { kriActive: true })).toBeNull()
  })
  it('nouvelle option adminValideurRisques couverte', () => {
    expect(ecritureRefuseeParPolitique({ adminValideurRisques: 'FORCE_OFF' }, { adminValideurRisquesActive: true })).toBe('adminValideurRisques')
  })
  it('quatre yeux : FORCE_OFF refuse un niveau autre que DESACTIVE, FORCE_ON un niveau autre que ACTIF', () => {
    expect(ecritureRefuseeParPolitique({ quatreYeux: 'FORCE_OFF' }, { quatreYeuxNiveau: 'LIMITE' })).toBe('quatreYeux')
    expect(ecritureRefuseeParPolitique({ quatreYeux: 'FORCE_OFF' }, { quatreYeuxNiveau: 'DESACTIVE' })).toBeNull()
    expect(ecritureRefuseeParPolitique({ quatreYeux: 'FORCE_ON' }, { quatreYeuxNiveau: 'DESACTIVE' })).toBe('quatreYeux')
  })
})
