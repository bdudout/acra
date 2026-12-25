/**
 * Catalogue public des modules : il reflète la configuration réelle (défauts d'organisation)
 * et ne présente pas les modules que le propriétaire ne propose pas aux clients.
 */
import { describe, it, expect } from 'vitest'
import { existsSync } from 'node:fs'
import { LANDING_BOUCLE, LANDING_GROUPES, LANDING_MODULES, LANDING_METHODES, LANDING_ORDRE_DEMO, LANDING_SCENES } from '@/lib/landing-modules'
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

  it('forme trois groupes de six et couvre chaque module dans la démonstration', () => {
    for (const g of LANDING_GROUPES) expect(LANDING_MODULES.filter(m => m.groupe === g), g).toHaveLength(6)
    expect([...LANDING_ORDRE_DEMO].sort()).toEqual(LANDING_MODULES.map(m => m.id).sort())
    LANDING_BOUCLE.forEach((id, i) => expect(LANDING_SCENES[id]).toBe(i))
    for (const n of new Set(Object.values(LANDING_SCENES))) expect(existsSync(`public/vitrine/${n}.svg`)).toBe(true)
    expect(existsSync('public/vitrine/demo.mp4')).toBe(true)
  })

  it('sert le film sans connexion', async () => {
    const { readFileSync } = await import('node:fs')
    expect(readFileSync('src/proxy.ts', 'utf8')).toMatch(/matcher: .*\|mp4/)
  })

  it('cite toutes les méthodes livrées autres que celle par défaut', () => {
    expect([DEFAULT_METHOD, ...LANDING_METHODES].sort()).toEqual([...IMPLEMENTED_METHODS].sort())
  })

  it.each(LOCALES)('textes complets, distincts du français et sans mention interdite (%s)', locale => {
    const l = getT(locale).landing
    for (const m of LANDING_MODULES) {
      expect(l.modules.items[m.id].nom, m.id).toBeTruthy()
      expect(l.modules.items[m.id].desc, m.id).toBeTruthy()
      expect(l.modules.items[m.id].exemple, m.id).toBeTruthy()
      expect(l.modules.items[m.id].detail, m.id).toBeTruthy()
      if (locale !== 'fr') expect(l.modules.items[m.id].desc).not.toBe(getT('fr').landing.modules.items[m.id].desc)
    }
    expect(JSON.stringify(l).match(INTERDITS)).toBeNull()
  })
})
