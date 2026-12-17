// CodeQL js/polynomial-redos : slugify (demo-server) et neutraliser (import-niveau-risque) ne doivent pas
// avoir de comportement quadratique sur des entrées longues et répétitives.
import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

const lire = (p: string) => readFileSync(join(process.cwd(), p), 'utf8')

describe('ReDoS — expressions régulières à quantificateurs imbriqués', () => {
  it('demo-server n\'utilise plus /^-+|-+$/g (alerte CodeQL polynomial-redos)', () => {
    expect(lire('src/lib/demo-server.ts')).not.toMatch(/\/\^-\+\|-\+\$\/g/)
  })
  it('import-niveau-risque n\'utilise plus /\\s*:\\s*/g', () => {
    expect(lire('src/lib/import-niveau-risque.ts')).not.toMatch(/\\s\*:\\s\*/)
  })
})
