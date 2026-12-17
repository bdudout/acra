// Garde de contraste (recette 2026-12-16, K3) : un texte blanc posé sur un fond vert, ambre, jaune ou orange
// clair (niveaux 400 à 600) n'atteint pas 4,5:1 (WCAG 2.1 AA). Fonds autorisés avec text-white : 700 et plus.
import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'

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
