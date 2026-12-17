// Rejeu 10 (2026-12-17) : KO-R10-1 (point du radar activable au clavier) et KO-R10-2 (compteurs des filtres de /tiers).
import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

const lire = (p: string) => readFileSync(join(process.cwd(), p), 'utf8')

describe('KO-R10-1 — point du radar d\'écosystème', () => {
  it('un point role="button" focusable réagit à Entrée et à Espace', () => {
    const src = lire('src/components/EcosystemRadar.tsx')
    const i = src.indexOf('tabIndex={0}')
    const bloc = src.slice(i, i + 1200)
    expect(bloc).toMatch(/onKeyDown=/)
    expect(src).toMatch(/e\.key === 'Enter'/)
    expect(src).toMatch(/e\.key === ' '/)
  })
})

describe('KO-R10-2 — compteurs des filtres de /tiers', () => {
  it('n\'utilise plus opacity-70 (contraste 3,58:1) sur les compteurs', () => {
    const src = lire('src/components/TiersClient.tsx')
    expect(src).not.toMatch(/className="opacity-70"/)
  })

  it('n\'utilise plus text-gray-400 (2,6:1 en clair) dans la liste des tiers (rejeu 11)', () => {
    const src = lire('src/components/TiersClient.tsx')
    expect(src).not.toMatch(/text-gray-400/)
  })
})
