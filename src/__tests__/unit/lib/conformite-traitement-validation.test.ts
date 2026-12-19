/**
 * Recette 2026-12-16, C-5 : un traitement d'écart « Dérogation » ou « Acceptation » n'est plus actif d'office.
 *  • Dérogation : vraie demande de dérogation (workflow configuré), échéance obligatoire sous le plafond ; le statut du
 *    traitement est DÉRIVÉ de la dérogation liée (en attente → actif à l'approbation → expiré / rejeté / clos).
 *  • Acceptation : en attente de validation quand le quatre yeux couvre l'action.
 *  • Compatibilité : un traitement antérieur (sans dérogation liée) garde son statut stocké.
 */
import { describe, expect, it } from 'vitest'
import {
  controlerEcheanceDerogation, statutCreationTraitement, statutEffectifTraitement, statutPatchAutorise,
} from '@/lib/conformite-traitement'

const now = new Date('2026-12-16T10:00:00Z')
const j = (n: number) => new Date(now.getTime() + n * 86_400_000)

describe('statutCreationTraitement', () => {
  it('plan d’action : en cours', () => {
    expect(statutCreationTraitement('PLAN_ACTION', { quatreYeuxAcceptation: true, statutDerogation: null })).toBe('EN_COURS')
  })
  it('dérogation : suit le statut initial de la dérogation créée (DEMANDEE → en attente ; AUTONOME → active)', () => {
    expect(statutCreationTraitement('DEROGATION', { quatreYeuxAcceptation: false, statutDerogation: 'DEMANDEE' })).toBe('EN_ATTENTE_VALIDATION')
    expect(statutCreationTraitement('DEROGATION', { quatreYeuxAcceptation: false, statutDerogation: 'ACTIVE' })).toBe('ACTIVE')
  })
  it('acceptation : en attente de validation si le quatre yeux la couvre, sinon active', () => {
    expect(statutCreationTraitement('ACCEPTATION_RISQUE', { quatreYeuxAcceptation: true, statutDerogation: null })).toBe('EN_ATTENTE_VALIDATION')
    expect(statutCreationTraitement('ACCEPTATION_RISQUE', { quatreYeuxAcceptation: false, statutDerogation: null })).toBe('ACTIVE')
  })
})

describe('statutEffectifTraitement — dérivé de la dérogation liée', () => {
  const t = (statut: string, derogation: { statut: string; dateFin: Date | null } | null) => ({ type: 'DEROGATION', statut, derogation })
  it('revue → en attente ; active → active ; expirée → expirée ; rejet/retrait → rejeté ; clôture/révocation → clos', () => {
    expect(statutEffectifTraitement(t('EN_ATTENTE_VALIDATION', { statut: 'DEMANDEE', dateFin: j(90) }), now)).toBe('EN_ATTENTE_VALIDATION')
    expect(statutEffectifTraitement(t('EN_ATTENTE_VALIDATION', { statut: 'VALIDATION_METIER', dateFin: null }), now)).toBe('EN_ATTENTE_VALIDATION')
    expect(statutEffectifTraitement(t('EN_ATTENTE_VALIDATION', { statut: 'ACTIVE', dateFin: j(90) }), now)).toBe('ACTIVE')
    expect(statutEffectifTraitement(t('EN_ATTENTE_VALIDATION', { statut: 'ACTIVE', dateFin: j(-1) }), now)).toBe('EXPIRE')
    expect(statutEffectifTraitement(t('EN_ATTENTE_VALIDATION', { statut: 'REJETEE', dateFin: null }), now)).toBe('REJETE')
    expect(statutEffectifTraitement(t('EN_ATTENTE_VALIDATION', { statut: 'RETIREE', dateFin: null }), now)).toBe('REJETE')
    expect(statutEffectifTraitement(t('ACTIVE', { statut: 'CLOTUREE', dateFin: j(10) }), now)).toBe('CLOTURE')
    expect(statutEffectifTraitement(t('ACTIVE', { statut: 'REVOQUEE', dateFin: j(10) }), now)).toBe('CLOTURE')
  })
  it('compatibilité : sans dérogation liée (traitement antérieur), le statut stocké est conservé', () => {
    expect(statutEffectifTraitement(t('ACTIVE', null), now)).toBe('ACTIVE')
    expect(statutEffectifTraitement({ type: 'ACCEPTATION_RISQUE', statut: 'ACTIVE', derogation: null }, now)).toBe('ACTIVE')
    expect(statutEffectifTraitement({ type: 'PLAN_ACTION', statut: 'FAIT' }, now)).toBe('FAIT')
  })
})

describe('controlerEcheanceDerogation — échéance obligatoire, future, sous le plafond', () => {
  it('erreurs', () => {
    expect(controlerEcheanceDerogation(null, now, 365)).toBe('echeance_requise')
    expect(controlerEcheanceDerogation(new Date('x'), now, 365)).toBe('echeance_requise')
    expect(controlerEcheanceDerogation(j(-1), now, 365)).toBe('echeance_passee')
    expect(controlerEcheanceDerogation(j(400), now, 365)).toBe('echeance_hors_plafond')
  })
  it('valide', () => {
    expect(controlerEcheanceDerogation(j(30), now, 365)).toBeNull()
    expect(controlerEcheanceDerogation(j(365), now, 365)).toBeNull()
  })
})

describe('statutPatchAutorise — pas de contournement de la validation par PATCH', () => {
  it('une dérogation liée ne change de statut que par son workflow', () => {
    expect(statutPatchAutorise({ type: 'DEROGATION', statut: 'EN_ATTENTE_VALIDATION', derogationId: 'd1' }, 'ACTIVE')).toBe(false)
    expect(statutPatchAutorise({ type: 'DEROGATION', statut: 'ACTIVE', derogationId: 'd1' }, 'CLOTURE')).toBe(false)
  })
  it('dérogation ou acceptation : jamais ACTIVE par PATCH si elle ne l’est pas déjà ; clôture permise', () => {
    expect(statutPatchAutorise({ type: 'ACCEPTATION_RISQUE', statut: 'EN_ATTENTE_VALIDATION', derogationId: null }, 'ACTIVE')).toBe(false)
    expect(statutPatchAutorise({ type: 'ACCEPTATION_RISQUE', statut: 'REJETE', derogationId: null }, 'ACTIVE')).toBe(false)
    expect(statutPatchAutorise({ type: 'ACCEPTATION_RISQUE', statut: 'ACTIVE', derogationId: null }, 'CLOTURE')).toBe(true)
    expect(statutPatchAutorise({ type: 'DEROGATION', statut: 'ACTIVE', derogationId: null }, 'CLOTURE')).toBe(true)
  })
  it('plan d’action : statuts du plan libres ; statut inconnu refusé', () => {
    expect(statutPatchAutorise({ type: 'PLAN_ACTION', statut: 'EN_COURS', derogationId: null }, 'FAIT')).toBe(true)
    expect(statutPatchAutorise({ type: 'PLAN_ACTION', statut: 'EN_COURS', derogationId: null }, 'EN_ATTENTE_VALIDATION')).toBe(false)
    expect(statutPatchAutorise({ type: 'PLAN_ACTION', statut: 'EN_COURS', derogationId: null }, 'bidon')).toBe(false)
  })
})
