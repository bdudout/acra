// Audit UX 2026-12-15, B1 : état affiché d'une donnée (Brouillon / En validation / Validé), droit de demander la
// validation (quatre yeux couvrant l'objet, valideur éligible dans l'organisation) et étapes de /validations.
import { describe, expect, it } from 'vitest'
import {
  blocageDemandeValidation, couvertureValidationQualite, etapesValidationQualite, etatQualiteAffiche, membresEffectifs,
  roleValideurQualite, valideurEligibleExiste,
} from '@/lib/qualite-demande'

const ACTIF = { quatreYeuxNiveau: 'ACTIF', quatreYeuxActions: [] as string[] }
const DESACTIVE = { quatreYeuxNiveau: 'DESACTIVE', quatreYeuxActions: [] as string[] }
const LIMITE_INCIDENT = { quatreYeuxNiveau: 'LIMITE', quatreYeuxActions: ['INCIDENT'] }

describe('etatQualiteAffiche', () => {
  it('une demande en attente prime : « En validation »', () => {
    expect(etatQualiteAffiche('BROUILLON', true)).toBe('EN_VALIDATION')
    expect(etatQualiteAffiche('VALIDE', true)).toBe('EN_VALIDATION') // étape 2 ouverte
  })
  it('sinon le statut qualité ; inconnu ou absent → BROUILLON', () => {
    expect(etatQualiteAffiche('VALIDE', false)).toBe('VALIDE')
    expect(etatQualiteAffiche('VALIDE_4_YEUX', false)).toBe('VALIDE_4_YEUX')
    expect(etatQualiteAffiche('XX', false)).toBe('BROUILLON')
    expect(etatQualiteAffiche(null, undefined)).toBe('BROUILLON')
  })
})

describe('couvertureValidationQualite', () => {
  it('suit quatreYeuxCouvre (ACTIF, LIMITE coché, DESACTIVE)', () => {
    expect(couvertureValidationQualite(ACTIF, 'RISK_ITEM')).toBe(true)
    expect(couvertureValidationQualite(DESACTIVE, 'INCIDENT')).toBe(false)
    expect(couvertureValidationQualite(LIMITE_INCIDENT, 'INCIDENT')).toBe(true)
    expect(couvertureValidationQualite(LIMITE_INCIDENT, 'CONTRAT_TIC')).toBe(false)
  })
  it('analyse : couverte aussi par la validation RM/RSSI systématique', () => {
    expect(couvertureValidationQualite({ ...DESACTIVE, validationAnalyseSystematique: true }, 'ANALYSE')).toBe(true)
    expect(couvertureValidationQualite({ ...DESACTIVE, validationAnalyseSystematique: true }, 'INCIDENT')).toBe(false)
  })
})

describe('roleValideurQualite (miroir du droit de trancher, sans la matrice RBAC modifiée)', () => {
  it('registre et analyses : RM ou RSSI seulement (ADMIN exclu)', () => {
    expect(roleValideurQualite('RISK_ITEM', 'RSSI', false)).toBe(true)
    expect(roleValideurQualite('RISK_ITEM', 'RISK_MANAGER', false)).toBe(true)
    expect(roleValideurQualite('RISK_ITEM', 'ADMIN', false)).toBe(false)
    expect(roleValideurQualite('ANALYSE', 'ADMIN', false)).toBe(false)
  })
  it('processus : administrateur ; contrat TIC : gestionnaire du registre TIC', () => {
    expect(roleValideurQualite('PROCESSUS', 'ADMIN', false)).toBe(true)
    expect(roleValideurQualite('PROCESSUS', 'RSSI', false)).toBe(false)
    expect(roleValideurQualite('CONTRAT_TIC', 'DPO', false)).toBe(true)
    expect(roleValideurQualite('CONTRAT_TIC', 'ANALYSTE', false)).toBe(false)
  })
  it('incident : selon la seconde ligne', () => {
    expect(roleValideurQualite('INCIDENT', 'ANALYSTE', false)).toBe(true)
    expect(roleValideurQualite('INCIDENT', 'ANALYSTE', true)).toBe(false)
    expect(roleValideurQualite('INCIDENT', 'LECTEUR', false)).toBe(false)
  })
})

describe('membresEffectifs', () => {
  it('appartenance directe, sinon SUBTREE d’un ancêtre ; NODE d’un ancêtre ignorée ; directe prioritaire', () => {
    const m = membresEffectifs('/g/f/', [
      { userId: 'u1', role: 'RSSI', scope: 'NODE', path: '/g/f/' },
      { userId: 'u2', role: 'RISK_MANAGER', scope: 'SUBTREE', path: '/g/' },
      { userId: 'u3', role: 'RISK_MANAGER', scope: 'NODE', path: '/g/' },
      { userId: 'u4', role: 'ADMIN', scope: 'SUBTREE', path: '/g/' },
      { userId: 'u4', role: 'LECTEUR', scope: 'NODE', path: '/g/f/' },
      { userId: 'u5', role: 'RSSI', scope: 'SUBTREE', path: '/autre/' },
    ])
    expect(m).toEqual(expect.arrayContaining([{ userId: 'u1', role: 'RSSI' }, { userId: 'u2', role: 'RISK_MANAGER' }, { userId: 'u4', role: 'LECTEUR' }]))
    expect(m).toHaveLength(3)
  })
})

describe('valideurEligibleExiste', () => {
  const base = { secondeLigneActive: false }
  it('organisation avec un seul RSSI qui est le demandeur → aucun valideur (impasse PME)', () => {
    expect(valideurEligibleExiste({ ...base, cibleType: 'RISK_ITEM', demandeurId: 'rssi', membres: [{ userId: 'rssi', role: 'RSSI' }, { userId: 'adm', role: 'ADMIN' }] })).toBe(false)
  })
  it('un second RM/RSSI → éligible', () => {
    expect(valideurEligibleExiste({ ...base, cibleType: 'RISK_ITEM', demandeurId: 'rssi', membres: [{ userId: 'rssi', role: 'RSSI' }, { userId: 'rm', role: 'RISK_MANAGER' }] })).toBe(true)
  })
  it('auteur exclu (propriétaire d’une analyse, déclarant d’un incident)', () => {
    expect(valideurEligibleExiste({ ...base, cibleType: 'ANALYSE', demandeurId: 'u1', auteurId: 'rm', membres: [{ userId: 'rm', role: 'RISK_MANAGER' }] })).toBe(false)
    expect(valideurEligibleExiste({ ...base, cibleType: 'INCIDENT', demandeurId: 'u1', auteurId: 'u2', membres: [{ userId: 'u2', role: 'ANALYSTE' }, { userId: 'u3', role: 'ANALYSTE' }] })).toBe(true)
  })
})

describe('blocageDemandeValidation', () => {
  it('quatre yeux inactif prime ; puis aucun valideur ; sinon null', () => {
    expect(blocageDemandeValidation({ couvert: false, valideurEligible: false })).toBe('quatre_yeux_inactif')
    expect(blocageDemandeValidation({ couvert: true, valideurEligible: false })).toBe('aucun_valideur')
    expect(blocageDemandeValidation({ couvert: true, valideurEligible: true })).toBeNull()
  })
})

describe('etapesValidationQualite', () => {
  it('étape 2 → total 2 ; étape 1 → 2 si le quatre yeux couvre l’objet, 1 sinon', () => {
    expect(etapesValidationQualite({ etape: 2, couvert: false })).toBe(2)
    expect(etapesValidationQualite({ etape: 1, couvert: true })).toBe(2)
    expect(etapesValidationQualite({ etape: 1, couvert: false })).toBe(1)
  })
})
