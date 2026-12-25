// Rejeu 13 : KO-R13-1 (aide du type d'incident à 2,6:1), KO-R13-2 (en-tête de /derogations déborde à 375 px).
import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
const lire = (p: string) => readFileSync(join(process.cwd(), p), 'utf8')

describe('rejeu 13', () => {
  it('IncidentTypePicker : aide lisible (pas de text-gray-400)', () => {
    expect(lire('src/components/IncidentTypePicker.tsx')).not.toMatch(/(?<![\w:-])text-gray-400/)
  })
  it('DerogationsRegistre : l\'en-tête passe à la ligne', () => {
    const s = lire('src/components/DerogationsRegistre.tsx')
    const i = s.indexOf('<div className="flex items-start justify-between gap-4 mb-1">')
    expect(i).toBe(-1)
    // Refonte : l'en-tête commun empile le titre et l'action sous 640 px.
    expect(s).toContain('<EnTetePage')
  })
})
