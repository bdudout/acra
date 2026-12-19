// Rejeu 14 : ~30 éléments de /admin/instance sous 4,5:1 (aides, « … », listes vides, « jamais »,
// « inactif » / « actif » des webhooks). En clair, text-gray-400 vaut 2,6:1 sur blanc et 2,49:1 sur gray-50 ;
// text-green-600 3,2:1. Les icônes d'action en text-gray-400 n'atteignent pas non plus 3:1 (WCAG 1.4.11).
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { contrastRatio } from '@/lib/contrast-color'

const lire = (p: string) => readFileSync(join(process.cwd(), p), 'utf8')

const FICHIERS = [
  'src/app/admin/instance/page.tsx',
  'src/components/ApiKeysManager.tsx',
  'src/components/WebhooksManager.tsx',
  'src/components/TachesPlanifiees.tsx',
]

// Classe pleine (hors variantes dark:, hover:… et opacités) trop pâle sur fond clair.
const PALE = /(?<![\w:/-])text-(?:gray-(?:300|400)|green-600|amber-600|orange-(?:500|600))(?![\w/-])/g

describe('rejeu 14 : /admin/instance lisible', () => {
  it.each(FICHIERS)('%s : aucune classe de texte pâle', (f) => {
    const fautifs: string[] = []
    lire(f).split('\n').forEach((ligne, i) => {
      for (const m of ligne.matchAll(PALE)) fautifs.push(`${i + 1} ${m[0]}`)
    })
    expect(fautifs).toEqual([])
  })

  it('les remplaçantes atteignent 4,5:1 en clair et en sombre', () => {
    const blanc = '#ffffff', gris50 = '#f9fafb', carteSombre = '#1f2937', fondSombre = '#111827'
    expect(contrastRatio('#99a1af', blanc)).toBeLessThan(4.5) // gray-400
    expect(contrastRatio('#99a1af', gris50)).toBeLessThan(4.5)
    for (const fond of [blanc, gris50]) {
      expect(contrastRatio('#4a5565', fond)).toBeGreaterThanOrEqual(4.5) // gray-600
      expect(contrastRatio('#008236', fond)).toBeGreaterThanOrEqual(4.5) // green-700
    }
    expect(contrastRatio('#6a7282', blanc)).toBeGreaterThanOrEqual(3) // gray-500 : icônes (non-texte)
    // Sombre : globals.css remappe text-gray-600 → #d1d5db et text-green-700 → #bbf7d0.
    for (const fond of [carteSombre, fondSombre]) {
      expect(contrastRatio('#d1d5db', fond)).toBeGreaterThanOrEqual(4.5)
      expect(contrastRatio('#bbf7d0', fond)).toBeGreaterThanOrEqual(4.5)
    }
  })
})

// Rejeu 16 : lien « OpenAPI » dans une phrase de /admin/instance, distingué par la seule couleur (axe link-in-text-block,
// WCAG 1.4.1) → souligné en permanence, pas seulement au survol.
describe('rejeu 16 : lien OpenAPI souligné', () => {
  it('ApiKeysManager : le lien vers openapi.json porte « underline »', () => {
    const ligne = lire('src/components/ApiKeysManager.tsx').split('\n').find(l => l.includes('/api/v1/openapi.json'))
    expect(ligne).toBeDefined()
    const cls = ligne!.match(/href="\/api\/v1\/openapi\.json"[^>]*className="([^"]*)"/)?.[1] ?? ''
    expect(cls.split(/\s+/)).toContain('underline')
  })
})
