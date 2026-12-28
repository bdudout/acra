// Retour utilisateur du 2026-12-28 : au survol en mode sombre, le fil d'Ariane des ateliers devenait noir sur fond sombre.
// Le thème sombre éclaircit les classes text-* ; leurs variantes au survol doivent suivre, et les fonds clairs s'assombrir.
import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'

const css = readFileSync('src/app/globals.css', 'utf8')
const fichiers = (d: string): string[] => readdirSync(d).flatMap(f => { const p = join(d, f); return p.includes('__tests__') ? [] : statSync(p).isDirectory() ? fichiers(p) : p.endsWith('.tsx') ? [p] : [] })
/** Attributs de classe : une classe suivie de sa variante `dark:hover:` gère elle-même le thème sombre. */
const chaines = fichiers('src').flatMap(p => readFileSync(p, 'utf8').match(/(['"`])(?:(?!\1)[^\n])*\1/g) ?? [])
const utilisees = (motif: RegExp, propre: string) => [...new Set(chaines.filter(c => !c.includes(propre)).flatMap(c => [...c.matchAll(motif)].map(m => m[1])))].sort()

describe('survol en mode sombre', () => {
  it('chaque texte foncé au survol a sa version claire', () => {
    const classes = utilisees(/(?<![:\w-])hover:text-([a-z]+-(?:[5-9]00|950))\b/g, 'dark:hover:text-')
    expect(classes).toContain('gray-900')
    expect(classes.filter(c => !css.includes(`.dark .hover\\:text-${c}:hover`))).toEqual([])
  })
  it('de même quand c’est le parent qui est survolé', () => {
    const classes = utilisees(/(?<![:\w-])group-hover:text-([a-z]+-(?:[5-9]00|950))\b/g, 'dark:group-hover:text-')
    expect(classes.filter(c => !css.includes(`.dark .group:hover .group-hover\\:text-${c}`))).toEqual([])
  })
  it('chaque fond clair au survol a sa version sombre', () => {
    const classes = utilisees(/(?<![:\w-])hover:bg-([a-z]+-(?:50|[1-3]00))\b/g, 'dark:hover:bg-')
    expect(classes.filter(c => !css.includes(`.dark .hover\\:bg-${c}:hover`))).toEqual([])
  })
})
