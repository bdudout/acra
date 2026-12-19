import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, it, expect } from 'vitest'

// Rejeu 14 (KO-R14-1) : les liens d'export (CSV, PDF, PPTX) pointent vers une route qui exige le paramètre
// `referentiel` ; Next les préchargeait sans lui et provoquait un 400 dans la console.
describe('ConformiteHeatmap — liens d\'export', () => {
  it('ne précharge aucun lien d\'export', () => {
    const src = readFileSync(join(process.cwd(), 'src/components/ConformiteHeatmap.tsx'), 'utf8')
    const liens = src.match(/<Link [^>]*(hrefFor|pdfHrefFor|pptxHrefFor)\(/g) ?? []
    expect(liens.length).toBe(3)
    for (const l of liens) expect(l).toContain('prefetch={false}')
  })
})
