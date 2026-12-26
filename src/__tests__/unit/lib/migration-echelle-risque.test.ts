// Migration « échelle de risque unique » : elle écrit exactement l'échelle livrée et ne vise que les anciens jeux livrés.
import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { DEFAULT_SEUILS_MATRICE } from '@/lib/configuration-defaults'

const sql = readFileSync('prisma/migrations/20261226200000_echelle_risque_unique/migration.sql', 'utf8')
const jeux = [...sql.matchAll(/'(\[\s*\{[\s\S]*?\])'::jsonb/g)].map(m => JSON.parse(m[1]) as typeof DEFAULT_SEUILS_MATRICE)

describe('migration échelle de risque unique', () => {
  it('écrit l’échelle livrée, sans autre copie divergente', () => {
    expect(jeux[0]).toEqual(DEFAULT_SEUILS_MATRICE)
  })
  it('ne reprend que les trois anciens jeux livrés', () => {
    expect(jeux.slice(1).map(j => j.map(s => `${s.label} ${s.scoreMin}-${s.scoreMax}`).join(' · '))).toEqual([
      'Faible 1-3 · Modéré 4-7 · Élevé 8-11 · Critique 12-25',
      'Faible 1-4 · Modéré 5-8 · Élevé 9-12 · Critique 13-25',
      'Faible 1-4 · Modéré 5-9 · Élevé 10-16 · Critique 17-25',
    ])
  })
})
