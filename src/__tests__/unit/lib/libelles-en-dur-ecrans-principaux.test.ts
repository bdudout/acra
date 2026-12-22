// Limites connues 1.0.6 (« RisquesClient.tsx : Aucun risque correspondant à… en dur ») et balayage des
// écrans principaux (analyses, registre des risques, configuration) : aucun texte français en dur ne doit
// rester dans le JSX ou les attributs title/placeholder de ces écrans ; ils passent par l'i18n (5 langues).
import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { fr } from '@/lib/i18n/fr'
import { en } from '@/lib/i18n/en'
import { de } from '@/lib/i18n/de'
import { es } from '@/lib/i18n/es'
import { it as itLang } from '@/lib/i18n/it'

const racine = join(__dirname, '../../../..')
const lire = (f: string) => readFileSync(join(racine, f), 'utf8')
const autres = [en, de, es, itLang]

describe('écrans principaux : aucun libellé français en dur', () => {
  it('RisquesClient : « Aucun risque correspondant à… » vient de t.risques.noMatch ({q})', () => {
    expect(lire('src/components/RisquesClient.tsx')).not.toContain('Aucun risque correspondant')
    for (const l of [fr, ...autres]) expect(l.risques.noMatch).toContain('{q}')
    for (const l of autres) expect(l.risques.noMatch).not.toBe(fr.risques.noMatch)
  })

  it('liste des analyses et conformité : infobulles « Supprimer » et « Analyse socle » traduites', () => {
    expect(lire('src/components/AnalysesClient.tsx')).not.toContain('title="Supprimer"')
    expect(lire('src/components/AnalysesChart.tsx')).not.toContain('title="Analyse socle"')
    expect(lire('src/components/ConformiteTrackingCard.tsx')).not.toContain('title="Analyse socle"')
  })

  // v2-rejeu-9 (KO-R9-1) : infobulle de ligne du graphique d'analyses.
  it('graphique d’analyses : infobulle « Ouvrir l’analyse : {nom} » traduite', () => {
    expect(lire('src/components/AnalysesChart.tsx')).not.toContain("Ouvrir l'analyse")
    for (const l of [fr, ...autres]) expect(l.dashboard.chart.openAnalysis).toContain('{nom}')
    for (const l of autres) expect(l.dashboard.chart.openAnalysis).not.toBe(fr.dashboard.chart.openAnalysis)
  })

  it('nouvelle analyse et page d’analyse : héritage du socle traduit', () => {
    const nouvelle = lire('src/app/analyses/new/page.tsx')
    for (const s of ["Hériter d'une analyse socle", 'Aucun socle', 'seront copiés', '(optionnel)']) expect(nouvelle).not.toContain(s)
    const page = lire('src/app/analyses/[id]/page.tsx')
    expect(page).not.toContain('Hérite de :')
    expect(page).not.toMatch(/\/> Analyse socle/)
    const cles = ['inheritLabel', 'optional', 'none', 'inheritHint', 'inheritSelected', 'inheritsFrom'] as const
    for (const k of cles) {
      expect(fr.socleHeritage[k]).toBeTruthy()
      for (const l of autres) {
        expect(l.socleHeritage[k]).toBeTruthy()
        expect(l.socleHeritage[k]).not.toBe(fr.socleHeritage[k])
      }
    }
  })

  it('/configuration : libellés des valeurs d’exemples (sources, parties prenantes, mesures) issus de l’i18n', () => {
    const src = lire('src/app/configuration/page.tsx')
    for (const s of ["'Employé malveillant'", "'Mouvement latéral'", "'Organisme de régulation'", "'Disponibilité (D)'"]) expect(src).not.toContain(s)
  })
})
