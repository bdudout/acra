// FIN-KO-5 (rejeu final 2026-12-16) : des aria-labels restaient en français en EN/DE/ES/IT (« Recherche globale »,
// « Navigation administration »…). Aucun aria-label littéral (texte en dur) ne doit subsister dans src/components
// et src/app : ils passent tous par l'i18n (t.a11y.*, etc.).
import { describe, it, expect } from 'vitest'
import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join, relative } from 'node:path'
import { fr } from '@/lib/i18n/fr'
import { en } from '@/lib/i18n/en'
import { de } from '@/lib/i18n/de'
import { es } from '@/lib/i18n/es'
import { it as itLang } from '@/lib/i18n/it'

const racine = join(__dirname, '../../../..')
function fichiersTsx(dir: string): string[] {
  return readdirSync(dir).flatMap(n => {
    const p = join(dir, n)
    if (statSync(p).isDirectory()) return n === '__tests__' ? [] : fichiersTsx(p)
    return p.endsWith('.tsx') ? [p] : []
  })
}
/** aria-label="…" (littéral) contenant des lettres, hors commentaires JSX ou JS. */
function ariaLabelsLitteraux(source: string): string[] {
  const sansCommentaires = source.replace(/\{\/\*[\s\S]*?\*\/\}/g, '').replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '')
  return [...sansCommentaires.matchAll(/aria-label="([^"]*\p{L}[^"]*)"/gu)].map(m => m[1])
}

describe('aria-labels traduits (FIN-KO-5)', () => {
  it('aucun aria-label en dur dans src/components et src/app', () => {
    const trouves = ['src/components', 'src/app'].flatMap(d => fichiersTsx(join(racine, d)))
      .flatMap(f => ariaLabelsLitteraux(readFileSync(f, 'utf8')).map(l => `${relative(racine, f)} : ${l}`))
    expect(trouves).toEqual([])
  })
  // Couloir 1, point 3 (recette 2026-12-16) : /configuration en en/de/es/it.
  it('/configuration : aucun texte français ni code brut dans les aria-label en gabarit', () => {
    const src = readFileSync(join(racine, 'src/app/configuration/page.tsx'), 'utf8')
    const gabarits = [...src.matchAll(/aria-label=\{`([^`]*)`\}/g)].map(m => m[1])
    // Texte littéral restant une fois les interpolations retirées (« Supprimer ${e}» interdit).
    const litteraux = gabarits.filter(g => /\p{L}/u.test(g.replace(/\$\{[^}]*\}/g, '')))
    expect(litteraux).toEqual([])
    // Libellés d'échelle par défaut (« Limitée ») et codes de traitement (REDUIRE…) traduits.
    expect(gabarits.filter(g => /\$\{(n|v|g)\.label\b/.test(g) || /\$\{s\.value\}/.test(g))).toEqual([])
    // Code de traitement brut affiché en badge.
    expect(src).not.toMatch(/>\{s\.value\}</)
  })
  it('les nouveaux noms accessibles existent et diffèrent du français dans les 4 autres langues', () => {
    for (const k of ['globalSearch', 'adminNav', 'breadcrumb', 'clearSearch', 'colorHex', 'measurePriority'] as const) {
      for (const l of [en, de, es, itLang]) {
        expect(l.a11y[k]).toBeTruthy()
        expect(l.a11y[k]).not.toBe(fr.a11y[k])
      }
    }
  })
})
