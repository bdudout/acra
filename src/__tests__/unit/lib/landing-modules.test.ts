/**
 * Catalogue public des modules : il reflète la configuration réelle (défauts d'organisation)
 * et ne présente pas les modules que le propriétaire ne propose pas aux clients.
 */
import { describe, it, expect } from 'vitest'
import { readdirSync, readFileSync } from 'node:fs'
import { SCENES } from '@/components/landing/scenes'
import { LANDING_BOUCLE, LANDING_FAMILLES, LANDING_GROUPES, LANDING_MODULES, LANDING_METHODES, LANDING_ORDRE_DEMO, LANDING_REFERENTIELS, LANDING_SCENES } from '@/lib/landing-modules'
import { DEFAULT_ORG_CONFIG } from '@/lib/org-config'
import { DEFAULT_METHOD, IMPLEMENTED_METHODS } from '@/lib/methodes'
import { getT, LOCALES } from '@/lib/i18n'
import { FRAMEWORK_IDS, FRAMEWORK_META } from '@/lib/frameworks-data'
import { grcBuiltinByCode } from '@/lib/referentiels-builtins-grc'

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
    for (const n of new Set(Object.values(LANDING_SCENES))) expect(SCENES[n]).toMatch(/^<svg /)
  })

  it('livre des illustrations sans contenu actif ni adresse externe, immobiles si demandé', () => {
    const fichiers = readdirSync('public/illustrations').map(f => readFileSync(`public/illustrations/${f}`, 'utf8'))
    expect(fichiers.length).toBeGreaterThan(50)
    for (const svg of [...fichiers, ...SCENES]) {
      expect(svg.replace('http://www.w3.org/2000/svg', '')).not.toMatch(/<script|<foreignObject|<image|\son\w+=|javascript:|https?:/i)
      if (svg.includes('animation:')) expect(svg).toContain('prefers-reduced-motion:no-preference')
    }
  })

  it('cite toutes les méthodes livrées autres que celle par défaut', () => {
    expect([DEFAULT_METHOD, ...LANDING_METHODES].sort()).toEqual([...IMPLEMENTED_METHODS].sort())
  })

  it('range chaque référentiel cyber livré, et le RGPD, dans une seule famille', () => {
    const codes = LANDING_FAMILLES.flatMap(f => [...f.referentiels])
    expect([...codes].sort()).toEqual([...FRAMEWORK_IDS.filter(c => c !== 'CUSTOM'), 'RGPD'].sort())
    expect(LANDING_FAMILLES[0].id).toBe('nis2')
  })

  it('cite les versions du catalogue du code', () => {
    const norme = (x: string) => x.replace(/[Rr]év\./g, m => (m[0] === 'R' ? 'Rev.' : 'rev.'))
    for (const [code, nom] of Object.entries(LANDING_REFERENTIELS)) expect(nom, code).toContain(norme(FRAMEWORK_META[code as keyof typeof LANDING_REFERENTIELS].version))
    for (const l of LOCALES) {
      const o = getT(l).landing.referentiels.officiels
      for (const [code, numero, version] of [
        ['DORA', '2022/2554', FRAMEWORK_META.DORA.version], ['EIDAS', '910/2014', FRAMEWORK_META.EIDAS.version],
        ['RECYF', 'v2.5', FRAMEWORK_META.RECYF.version], ['RGPD', '2016/679', grcBuiltinByCode('RGPD')!.version],
      ] as const) {
        expect(version).toContain(numero)
        expect(o[code], `${l} ${code}`).toContain(numero)
      }
    }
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
