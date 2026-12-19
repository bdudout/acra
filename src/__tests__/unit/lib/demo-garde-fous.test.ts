// Garde-fous sortants du site de démonstration (lot P1, docs/specs/site-test-organisation-peuplee.md § 6-7) :
// logique pure — fonctions bloquées, plafond d'invitations, plafond de sous-organisations.
import { describe, expect, it } from 'vitest'
import {
  DEMO_FONCTIONS_BLOQUEES, DEMO_MAX_INVITATIONS_PAR_ORG, DEMO_MAX_SOUS_ORGS,
  demoBloque, refusFonctionDemo, refusInvitationDemo, refusSousOrgsDemo, racineOrg,
} from '@/lib/demo-garde-fous'
import { API_ERROR_CODES, apiErrorMessage } from '@/lib/api-error'
import { fr } from '@/lib/i18n/fr'
import { en } from '@/lib/i18n/en'
import { de } from '@/lib/i18n/de'
import { es } from '@/lib/i18n/es'
import { it as itLocale } from '@/lib/i18n/it'

describe('demoBloque — fonctions à sortie réelle', () => {
  it('webhooks, connecteur d’entités et clés d’API sont bloqués en démo', () => {
    expect([...DEMO_FONCTIONS_BLOQUEES].sort()).toEqual(['CLES_API', 'CONNECTEUR_ENTITES', 'WEBHOOKS'])
    for (const f of DEMO_FONCTIONS_BLOQUEES) expect(demoBloque(f, true)).toBe(true)
  })
  it('hors démo, rien n’est bloqué', () => {
    for (const f of DEMO_FONCTIONS_BLOQUEES) expect(demoBloque(f, false)).toBe(false)
  })
  it('refus : code stable DEMO_FONCTION_DESACTIVEE, 403 ; null hors démo', () => {
    expect(refusFonctionDemo('WEBHOOKS', true)).toEqual({ code: 'DEMO_FONCTION_DESACTIVEE', status: 403 })
    expect(refusFonctionDemo('WEBHOOKS', false)).toBeNull()
  })
})

describe('refusInvitationDemo — 3 invitations par organisation de démo', () => {
  it('plafond de 3', () => { expect(DEMO_MAX_INVITATIONS_PAR_ORG).toBe(3) })
  it('accepte tant que moins de 3 invitations ont été émises', () => {
    expect(refusInvitationDemo(true, 0)).toBeNull()
    expect(refusInvitationDemo(true, 2)).toBeNull()
  })
  it('refuse à partir de 3 (DEMO_LIMITE_INVITATIONS, 403)', () => {
    expect(refusInvitationDemo(true, 3)).toEqual({ code: 'DEMO_LIMITE_INVITATIONS', status: 403 })
    expect(refusInvitationDemo(true, 12)).toEqual({ code: 'DEMO_LIMITE_INVITATIONS', status: 403 })
  })
  it('hors démo : aucune limite', () => { expect(refusInvitationDemo(false, 500)).toBeNull() })
})

describe('refusSousOrgsDemo — 5 sous-organisations par organisation de démo', () => {
  it('plafond de 5', () => { expect(DEMO_MAX_SOUS_ORGS).toBe(5) })
  it('accepte jusqu’à 5 sous-organisations au total', () => {
    expect(refusSousOrgsDemo(true, 0)).toBeNull()
    expect(refusSousOrgsDemo(true, 4)).toBeNull()
    expect(refusSousOrgsDemo(true, 2, 3)).toBeNull()
  })
  it('refuse au-delà de 5 (DEMO_LIMITE_SOUS_ORGS, 403), y compris pour un lot qui dépasserait', () => {
    expect(refusSousOrgsDemo(true, 5)).toEqual({ code: 'DEMO_LIMITE_SOUS_ORGS', status: 403 })
    expect(refusSousOrgsDemo(true, 3, 3)).toEqual({ code: 'DEMO_LIMITE_SOUS_ORGS', status: 403 })
  })
  it('hors démo : aucune limite', () => { expect(refusSousOrgsDemo(false, 900, 50)).toBeNull() })
})

describe('racineOrg — racine d’un chemin matérialisé', () => {
  it('premier segment du chemin', () => {
    expect(racineOrg('/r1/')).toBe('r1')
    expect(racineOrg('/r1/f1/f2/')).toBe('r1')
  })
  it('chemin vide ou invalide → null', () => {
    expect(racineOrg('/')).toBeNull()
    expect(racineOrg('')).toBeNull()
  })
})

describe('codes d’erreur traduits', () => {
  it('les trois codes démo sont des codes d’API connus (traduits par apiErrorMessage)', () => {
    for (const c of ['DEMO_FONCTION_DESACTIVEE', 'DEMO_LIMITE_INVITATIONS', 'DEMO_LIMITE_SOUS_ORGS']) {
      expect(API_ERROR_CODES as readonly string[]).toContain(c)
    }
  })
  it('messages ×5 : traduits (pas de code brut), plafonds cohérents avec les constantes', () => {
    for (const t of [fr, en, de, es, itLocale]) {
      expect(apiErrorMessage('DEMO_FONCTION_DESACTIVEE', t, 'x')).not.toBe('DEMO_FONCTION_DESACTIVEE')
      expect(apiErrorMessage('DEMO_LIMITE_INVITATIONS', t, 'x')).toContain(String(DEMO_MAX_INVITATIONS_PAR_ORG))
      expect(apiErrorMessage('DEMO_LIMITE_SOUS_ORGS', t, 'x')).toContain(String(DEMO_MAX_SOUS_ORGS))
      for (const v of Object.values(t.demoGardes)) expect(v).toMatch(/\S/)
      expect(t.demoGardes.limitesEntites).toContain('{sousOrgs}')
      expect(t.demoGardes.limitesEntites).toContain('{invitations}')
    }
  })
})
