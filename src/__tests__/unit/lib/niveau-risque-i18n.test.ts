// v2-rejeu-6 (KO-R6-1) : « Élevé / Modéré / Faible » restaient en français sur /analyses/[id] en en/de/es/it.
// Le palier (clé stockée) est inchangé ; seul le libellé affiché passe par l'i18n (t.niveauxRisque).
import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { niveauxDeRisque, traduirePalier } from '@/lib/risk-scale'
import { fr } from '@/lib/i18n/fr'
import { en } from '@/lib/i18n/en'
import { de } from '@/lib/i18n/de'
import { es } from '@/lib/i18n/es'
import { it as itLocale } from '@/lib/i18n/it'

describe('paliers livrés — libellés traduits (KO-R6-1, échelle unique)', () => {
  const paliers = (t: { niveauxRisque: Record<string, string> }) => niveauxDeRisque().map(n => traduirePalier(n.label, t.niveauxRisque))
  it.each([
    ['fr', fr, ['Mineur', 'Modéré', 'Majeur', 'Critique']],
    ['en', en, ['Minor', 'Moderate', 'Major', 'Critical']],
    ['de', de, ['Gering', 'Mäßig', 'Schwerwiegend', 'Kritisch']],
    ['es', es, ['Menor', 'Moderado', 'Mayor', 'Crítico']],
    ['it', itLocale, ['Minore', 'Moderato', 'Maggiore', 'Critico']],
  ] as const)('%s', (_l, t, attendu) => { expect(paliers(t)).toEqual(attendu) })
  it('un libellé personnalisé reste tel quel', () => { expect(traduirePalier('Rouge', en.niveauxRisque)).toBe('Rouge') })
})

function fichiers(dir: string, sortie: string[] = []): string[] {
  for (const nom of readdirSync(dir)) {
    const p = join(dir, nom)
    if (statSync(p).isDirectory()) { if (nom !== '__tests__') fichiers(p, sortie) } else if (/\.tsx?$/.test(p)) sortie.push(p)
  }
  return sortie
}

describe('une seule échelle dans le code', () => {
  it('aucun seuil de score ni libellé de palier en dur dans les écrans, les exports et les routes', () => {
    const fautifs: string[] = []
    for (const f of fichiers(join(process.cwd(), 'src'))) {
      readFileSync(f, 'utf8').split('\n').forEach((ligne, i) => {
        if (/(niveau\w*|score|risk\w*)\s*>=\s*(4|6|8|12)\b/i.test(ligne) || /scoreMin:\s*[1-9]/.test(ligne)) fautifs.push(`${f.replace(process.cwd() + '/', '')}:${i + 1}`)
      })
    }
    expect(fautifs.filter(f => !/configuration-defaults\.ts/.test(f))).toEqual([])
  })
})
