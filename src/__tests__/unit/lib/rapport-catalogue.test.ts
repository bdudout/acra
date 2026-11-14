import { describe, expect, it } from 'vitest'
import { existsSync } from 'node:fs'
import { join } from 'node:path'
import { CATALOGUE, AXES, FREQUENCES, catalogueParAxe, sanitizeFrequences, frequenceEffective, prochaineEcheance } from '@/lib/rapport-catalogue'
import { RAPPORT_CODES } from '@/lib/rapport-model'
import { sanitizeRapportsConfig } from '@/lib/rapport-masquage'
import { fr } from '@/lib/i18n/fr'
import { en } from '@/lib/i18n/en'
import { de } from '@/lib/i18n/de'
import { es } from '@/lib/i18n/es'
import { it as itLang } from '@/lib/i18n/it'

const tous = { rapportsGrcActive: true, incidentsActive: true, registreRisquesActive: true, controlePermanentActive: true, auditInterneActive: true, kriActive: true, reglementaireActive: true, profilsOperationnelsActive: true }

describe('registre du catalogue de rapports', () => {
  it('codes uniques, fréquences et axes valides', () => {
    const codes = CATALOGUE.map(e => e.code)
    expect(new Set(codes).size).toBe(codes.length)
    for (const e of CATALOGUE) {
      expect(AXES).toContain(e.axe)
      expect(FREQUENCES).toContain(e.frequenceDefaut)
      expect(e.formats.length).toBeGreaterThan(0)
      expect(e.destinataires.length).toBeGreaterThan(0)
    }
  })
  it('contient les R-* avec editionCode et « Mes actions » hebdomadaire', () => {
    for (const c of RAPPORT_CODES) expect(CATALOGUE.find(e => e.editionCode === c)).toBeTruthy()
    const m = CATALOGUE.find(e => e.code === 'MES-ACTIONS')!
    expect(m).toMatchObject({ axe: 'OPERATIONNEL', frequenceDefaut: 'HEBDOMADAIRE', route: '/plans-actions', nature: 'RAPPORT' })
  })
  it('fréquences par défaut du §6.3', () => {
    const f = (c: string) => CATALOGUE.find(e => e.code === c)!.frequenceDefaut
    expect(f('APPETENCE-EXPORT')).toBe('MENSUEL')
    expect(f('APPETIT-RAS')).toBe('MENSUEL')
    expect(f('COMITE-PACK')).toBe('TRIMESTRIEL')
    expect(f('REGISTRE-TIC')).toBe('ANNUEL')
    expect(f('CONTROLE-INTERNE-ANNUEL')).toBe('ANNUEL')
    expect(f('DECLARATION-INCIDENT')).toBe('EVENEMENT')
    expect(f('TESTS-RESILIENCE-RAPPORT')).toBe('PROGRAMME')
    expect(f('EXP-AUDIT-LOG')).toBe('A_LA_DEMANDE')
    expect(f('EXP-ORG')).toBe('A_LA_DEMANDE')
    expect(f('EXP-ANALYSE')).toBe('A_LA_DEMANDE')
  })
  it('chaque route pointe vers un route.ts existant (ou une page)', () => {
    for (const e of CATALOGUE.filter(x => x.route.startsWith('/api/'))) {
      const p = join(process.cwd(), 'src/app', e.route.replace(/\[[^\]]+\]/g, m => m), 'route.ts')
      expect(existsSync(p), e.route).toBe(true)
    }
  })
  it('le réglementaire cite une référence', () => {
    for (const c of ['REGISTRE-TIC', 'DECLARATION-INCIDENT', 'SOA']) expect(CATALOGUE.find(e => e.code === c)!.reference).toBeTruthy()
  })
  it('libellés i18n dans les 5 langues pour codes, axes, fréquences, destinataires', () => {
    for (const t of [fr, en, de, es, itLang]) {
      const rc = t.rapportCatalogue as unknown as Record<string, Record<string, string>>
      for (const e of CATALOGUE) {
        expect(rc.libelles[e.code], e.code).toBeTruthy()
        for (const d of e.destinataires) expect(rc.destinataires[d], d).toBeTruthy()
      }
      for (const a of AXES) expect(rc.axes[a]).toBeTruthy()
      for (const f of FREQUENCES) expect(rc.frequences[f]).toBeTruthy()
    }
  })
})

describe('catalogueParAxe', () => {
  it('groupe par axe, ordre stable, tous modules actifs', () => {
    const g = catalogueParAxe(tous)
    expect(Object.keys(g)).toEqual([...AXES])
    expect(g.OPERATIONNEL.some(e => e.code === 'MES-ACTIONS')).toBe(true)
    expect(Object.values(g).flat().length).toBe(CATALOGUE.length)
  })
  it('filtre par module actif', () => {
    const g = catalogueParAxe({ rapportsGrcActive: true })
    const codes = Object.values(g).flat().map(e => e.code)
    expect(codes).not.toContain('EXP-INCIDENTS')
    expect(codes).not.toContain('R-INC-1')
    expect(codes).toContain('MES-ACTIONS')
    // Entrées propres aux éditions R-* masquées ; un export relié à une édition arrêtée (COMITE-PACK) reste proposé.
    expect(catalogueParAxe({}).STRATEGIQUE.some(e => e.editionCode && e.code === e.editionCode)).toBe(false)
    expect(catalogueParAxe({}).STRATEGIQUE.some(e => e.code === 'COMITE-PACK')).toBe(true)
  })
})

describe('fréquences', () => {
  it('sanitizeFrequences ignore codes et valeurs inconnus', () => {
    expect(sanitizeFrequences({ 'COMITE-PACK': 'MENSUEL', INCONNU: 'MENSUEL', 'REGISTRE-TIC': 'JAMAIS' })).toEqual({ 'COMITE-PACK': 'MENSUEL' })
    expect(sanitizeFrequences(null)).toEqual({})
    expect(sanitizeFrequences([1])).toEqual({})
  })
  it('frequenceEffective : org > défaut', () => {
    expect(frequenceEffective('COMITE-PACK', {})).toBe('TRIMESTRIEL')
    expect(frequenceEffective('COMITE-PACK', { 'COMITE-PACK': 'ANNUEL' })).toBe('ANNUEL')
    expect(frequenceEffective('INCONNU', {})).toBeNull()
  })
  it('prochaineEcheance', () => {
    const now = new Date('2026-11-14T10:00:00Z')
    expect(prochaineEcheance('MENSUEL', null, now)).toEqual(now)
    expect(prochaineEcheance('EVENEMENT', null, now)).toBeNull()
    expect(prochaineEcheance('PROGRAMME', new Date('2026-01-01'), now)).toBeNull()
    expect(prochaineEcheance('A_LA_DEMANDE', null, now)).toBeNull()
    expect(prochaineEcheance('HEBDOMADAIRE', new Date('2026-11-10T00:00:00Z'), now)?.toISOString()).toBe('2026-11-17T00:00:00.000Z')
    expect(prochaineEcheance('MENSUEL', new Date('2026-01-31T00:00:00Z'), now)?.toISOString()).toBe('2026-02-28T00:00:00.000Z')
    expect(prochaineEcheance('TRIMESTRIEL', new Date('2026-08-15T00:00:00Z'), now)?.toISOString()).toBe('2026-11-15T00:00:00.000Z')
    expect(prochaineEcheance('ANNUEL', new Date('2025-11-14T00:00:00Z'), now)?.toISOString()).toBe('2026-11-14T00:00:00.000Z')
  })
})

describe('RapportsConfig.frequences', () => {
  it('est assaini et conservé', () => {
    const c = sanitizeRapportsConfig({ frequences: { 'COMITE-PACK': 'ANNUEL', X: 'MENSUEL' } })
    expect(c.frequences).toEqual({ 'COMITE-PACK': 'ANNUEL' })
    expect(sanitizeRapportsConfig({}).frequences).toEqual({})
  })
})

import { lignesCatalogue, presetPourFrequence, PAGE_EXPORT } from '@/lib/rapport-catalogue'

describe('lignesCatalogue (G3c)', () => {
  const modules = { rapportsGrcActive: true, incidentsActive: true, registreRisquesActive: true }
  const now = new Date('2026-11-14T10:00:00Z')
  const editions = [
    { id: 'a', code: 'R-INC-1', statut: 'VALIDE', periodeFin: '2026-09-30T00:00:00Z', createdAt: '2026-10-01T09:00:00Z' },
    { id: 'b', code: 'R-INC-1', statut: 'BROUILLON', periodeFin: '2026-10-31T00:00:00Z', createdAt: '2026-11-02T09:00:00Z' },
    { id: 'c', code: 'R-COM', statut: 'DIFFUSE', periodeFin: '2026-09-30T00:00:00Z', createdAt: '2026-10-05T09:00:00Z' },
  ]
  const flat = (r: ReturnType<typeof lignesCatalogue>) => Object.values(r).flat()

  it('groupe par axe et ne garde que les entrées proposées', () => {
    const l = lignesCatalogue(modules, {}, editions, now)
    expect(Object.keys(l)).toEqual([...AXES])
    expect(flat(l).some(x => x.code === 'R-CTL-1')).toBe(false)
    expect(l.STRATEGIQUE.some(x => x.code === 'R-INC-1')).toBe(true)
  })
  it('dernière édition = la plus récente du même editionCode (même via une entrée d’export rattachée)', () => {
    const l = flat(lignesCatalogue(modules, {}, editions, now))
    expect(l.find(x => x.code === 'R-INC-1')!.derniereEdition).toEqual({ id: 'b', statut: 'BROUILLON', createdAt: '2026-11-02T09:00:00Z' })
    expect(l.find(x => x.code === 'COMITE-PACK')!.derniereEdition?.id).toBe('c')
    expect(l.find(x => x.code === 'ROPA')!.derniereEdition).toBeNull()
  })
  it('fréquence effective (org > défaut), prochaine échéance et arrêtable', () => {
    const l = flat(lignesCatalogue(modules, { 'R-INC-1': 'ANNUEL' }, editions, now))
    const r = l.find(x => x.code === 'R-INC-1')!
    expect(r.frequence).toBe('ANNUEL')
    expect(r.prochaineEcheance?.toISOString().slice(0, 10)).toBe('2027-11-02')
    expect(r.arretable).toBe(true)
    expect(l.find(x => x.code === 'ROPA')!.arretable).toBe(false)
    expect(l.find(x => x.code === 'ROPA')!.prochaineEcheance).toBeNull()
  })
  it('non arrêtable si l’édition n’est pas disponible (module coupé)', () => {
    const l = flat(lignesCatalogue({ rapportsGrcActive: false, registreRisquesActive: true }, {}, [], now))
    expect(l.find(x => x.code === 'COMITE-PACK')?.arretable ?? false).toBe(false)
  })
  it('chaque entrée non arrêtable a une page d’export existante', () => {
    for (const x of flat(lignesCatalogue({ rapportsGrcActive: true, incidentsActive: true, registreRisquesActive: true, controlePermanentActive: true, auditInterneActive: true, reglementaireActive: true }, {}, [], now)))
      if (!x.arretable) expect(PAGE_EXPORT[x.code], x.code).toMatch(/^\//)
  })
  it('préréglage de période cohérent avec la fréquence', () => {
    expect(presetPourFrequence('MENSUEL')).toBe('MOIS_PRECEDENT')
    expect(presetPourFrequence('TRIMESTRIEL')).toBe('TRIMESTRE_PRECEDENT')
    expect(presetPourFrequence('ANNUEL')).toBe('ANNEE_PRECEDENTE')
    expect(presetPourFrequence('HEBDOMADAIRE')).toBe('MOIS_PRECEDENT')
  })
})
