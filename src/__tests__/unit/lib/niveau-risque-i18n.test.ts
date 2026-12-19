// v2-rejeu-6 (KO-R6-1) : « Élevé / Modéré / Faible » restaient en français sur /analyses/[id] en en/de/es/it.
// Le palier (clé stockée) est inchangé ; seul le libellé affiché passe par l'i18n (t.dashboard.chart.label*).
import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { getNiveauRisqueLabel, riskTierLabels } from '@/lib/ebios-data'
import { fr } from '@/lib/i18n/fr'
import { en } from '@/lib/i18n/en'
import { de } from '@/lib/i18n/de'
import { es } from '@/lib/i18n/es'
import { it as itLocale } from '@/lib/i18n/it'

const FRANCAIS = /Élevé|Modéré|Faible|Critique/

describe('getNiveauRisqueLabel — libellé traduit (KO-R6-1)', () => {
  it('fr : libellés historiques conservés', () => {
    const l = riskTierLabels(fr)
    expect([16, 9, 6, 2].map(s => getNiveauRisqueLabel(s, l).label)).toEqual(['Critique', 'Élevé', 'Modéré', 'Faible'])
  })

  it('en : Critical / High / Medium / Low', () => {
    const l = riskTierLabels(en)
    expect([16, 9, 6, 2].map(s => getNiveauRisqueLabel(s, l).label)).toEqual(['Critical', 'High', 'Medium', 'Low'])
  })

  it.each([['en', en], ['de', de], ['es', es], ['it', itLocale]] as const)('%s : aucun libellé français', (_loc, t) => {
    const l = riskTierLabels(t)
    for (const s of [1, 3, 4, 7, 8, 11, 12, 16]) expect(getNiveauRisqueLabel(s, l).label).not.toMatch(FRANCAIS)
  })

  it('les styles ne dépendent pas de la langue', () => {
    expect(getNiveauRisqueLabel(9, riskTierLabels(en)).bg).toBe(getNiveauRisqueLabel(9).bg)
    expect(getNiveauRisqueLabel(9, riskTierLabels(en)).color).toBe(getNiveauRisqueLabel(9).color)
  })
})

function fichiers(dir: string, sortie: string[] = []): string[] {
  for (const nom of readdirSync(dir)) {
    const p = join(dir, nom)
    if (statSync(p).isDirectory()) { if (nom !== '__tests__') fichiers(p, sortie) } else if (p.endsWith('.tsx')) sortie.push(p)
  }
  return sortie
}

describe('composants : niveau de risque toujours traduit', () => {
  it('chaque appel de getNiveauRisqueLabel dans un composant passe les libellés traduits', () => {
    const fautifs: string[] = []
    for (const f of fichiers(join(process.cwd(), 'src'))) {
      readFileSync(f, 'utf8').split('\n').forEach((ligne, i) => {
        for (const m of ligne.matchAll(/getNiveauRisqueLabel\(([^()]*(?:\([^()]*\))?[^()]*)\)/g)) {
          if (!m[1].includes(',')) fautifs.push(`${f.replace(process.cwd() + '/', '')}:${i + 1}`)
        }
      })
    }
    expect(fautifs).toEqual([])
  })

  it('aucun libellé de palier en dur dans les composants de recherche et de risques', () => {
    for (const f of ['src/components/GlobalSearch.tsx']) {
      expect(readFileSync(join(process.cwd(), f), 'utf8')).not.toMatch(/label:\s*'(?:Élevé|Modéré|Faible|Critique)'/)
    }
  })
})
