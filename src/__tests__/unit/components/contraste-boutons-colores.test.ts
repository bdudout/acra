// Garde de contraste (recette 2026-12-16, K3) : un texte blanc posé sur un fond vert, ambre, jaune ou orange
// clair (niveaux 400 à 600) n'atteint pas 4,5:1 (WCAG 2.1 AA). Fonds autorisés avec text-white : 700 et plus.
// v2-rejeu-5 (KO-R5-1, KO-R5-5) : même règle pour cyan 400-600 et gris 400-500 ; `btn-primary` porte text-white.
import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { contrastRatio } from '@/lib/contrast-color'

function fichiers(dir: string, sortie: string[] = []): string[] {
  for (const nom of readdirSync(dir)) {
    const p = join(dir, nom)
    if (statSync(p).isDirectory()) { if (nom !== '__tests__') fichiers(p, sortie) } else if (p.endsWith('.tsx')) sortie.push(p)
  }
  return sortie
}

describe('contraste des boutons colorés (texte blanc)', () => {
  it('aucun fond vert/ambre/jaune/orange 400-600 avec text-white dans le même attribut', () => {
    const fautifs: string[] = []
    for (const f of fichiers(join(process.cwd(), 'src'))) {
      readFileSync(f, 'utf8').split('\n').forEach((ligne, i) => {
        for (const m of ligne.matchAll(/(["'`{])[^"'`]*\btext-white\b[^"'`]*\1|(["'`])[^"'`]*\bbg-(?:green|amber|yellow|orange)-(?:400|500|600)\b[^"'`]*\btext-white\b[^"'`]*\2/g)) {
          const s = m[0]
          if (/\bbg-(?:green|amber|yellow|orange)-(?:400|500|600)\b/.test(s) && /\btext-white\b/.test(s)) fautifs.push(`${f.replace(process.cwd() + '/', '')}:${i + 1}`)
        }
      })
    }
    expect([...new Set(fautifs)]).toEqual([])
  })
})

// Fonds base (sans variante hover:/dark:…) qui n'atteignent pas 4,5:1 sous un texte blanc.
const FOND_INSUFFISANT = /(?<![\w:/-])bg-(?:(?:green|amber|yellow|orange|cyan)-(?:400|500|600)|gray-(?:400|500))(?![\w/-])/
const TEXTE_BLANC = /(?<![\w:/-])(?:text-white|btn-primary)(?![\w/-])/

describe('contraste des boutons colorés — cyan, gris, ambre (v2-rejeu-5)', () => {
  it('Tailwind v4 : blanc sur cyan-600, gray-400, amber-600 < 4,5:1 ; gray-500 sans marge (< 5:1, texte de 12 px) ; 700 et gray-600 ≥ 4,5:1', () => {
    for (const c of ['#0092b8', '#99a1af', '#e17100']) expect(contrastRatio('#ffffff', c), c).toBeLessThan(4.5)
    expect(contrastRatio('#ffffff', '#6a7282')).toBeLessThan(5)
    for (const c of ['#007595', '#4a5565', '#bb4d00']) expect(contrastRatio('#ffffff', c), c).toBeGreaterThanOrEqual(4.5)
  })
  it('aucun attribut ne combine text-white (ou btn-primary) avec un fond insuffisant', () => {
    const fautifs: string[] = []
    for (const f of fichiers(join(process.cwd(), 'src'))) {
      readFileSync(f, 'utf8').split('\n').forEach((ligne, i) => {
        for (const m of ligne.matchAll(/(["'`])((?:(?!\1).)*)\1/g)) {
          if (FOND_INSUFFISANT.test(m[2]) && TEXTE_BLANC.test(m[2])) fautifs.push(`${f.replace(process.cwd() + '/', '')}:${i + 1}`)
        }
      })
    }
    expect([...new Set(fautifs)]).toEqual([])
  })
})
