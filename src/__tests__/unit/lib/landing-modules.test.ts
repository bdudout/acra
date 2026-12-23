/**
 * Catalogue public des modules : il reflète la configuration réelle (défauts d'organisation)
 * et ne présente pas les modules que le propriétaire ne propose pas aux clients.
 */
import { describe, it, expect } from 'vitest'
import { LANDING_GROUPES, LANDING_MODULES, LANDING_METHODES } from '@/lib/landing-modules'
import { DEFAULT_ORG_CONFIG } from '@/lib/org-config'
import { DEFAULT_METHOD, IMPLEMENTED_METHODS } from '@/lib/methodes'
import { getT, LOCALES } from '@/lib/i18n'

/** Audit, contrôle permanent, RCSA, questionnaires et mentions non vérifiées (certification, SaaS, conformité garantie, PCA/PRA). */
const INTERDITS = /audit|revision|rcsa|questionn|cuestionari|frageb|\bcontr[oôó]l(e|es|s|li|lo|los)?\b|kontroll|saas|certifi|zertifi|compliant|konform mit|\bpca\b|\bpra\b/i

describe('landing-modules', () => {
  it('« à activer » correspond exactement aux drapeaux inactifs par défaut', () => {
    for (const m of LANDING_MODULES) {
      const defaut = m.config ? DEFAULT_ORG_CONFIG[m.config] : true
      expect(typeof defaut, m.id).toBe('boolean')
      expect(m.aActiver, m.id).toBe(defaut === false)
    }
  })

  it('n’a ni doublon, ni groupe vide, ni module non proposé aux clients', () => {
    const ids = LANDING_MODULES.map(m => m.id)
    expect(new Set(ids).size).toBe(ids.length)
    for (const g of LANDING_GROUPES) expect(LANDING_MODULES.some(m => m.groupe === g), g).toBe(true)
    const drapeaux = LANDING_MODULES.map(m => m.config)
    for (const exclu of ['auditInterneActive', 'controlePermanentActive', 'campagnesRcsaActive', 'recertificationActive'] as const) {
      expect(drapeaux).not.toContain(exclu)
    }
  })

  it('cite toutes les méthodes livrées autres que celle par défaut', () => {
    expect([DEFAULT_METHOD, ...LANDING_METHODES].sort()).toEqual([...IMPLEMENTED_METHODS].sort())
  })

  it.each(LOCALES)('textes complets, distincts du français et sans mention interdite (%s)', locale => {
    const l = getT(locale).landing
    for (const m of LANDING_MODULES) {
      expect(l.modules.items[m.id].nom, m.id).toBeTruthy()
      expect(l.modules.items[m.id].desc, m.id).toBeTruthy()
      if (locale !== 'fr') expect(l.modules.items[m.id].desc).not.toBe(getT('fr').landing.modules.items[m.id].desc)
    }
    expect(JSON.stringify(l).match(INTERDITS)).toBeNull()
  })
})
