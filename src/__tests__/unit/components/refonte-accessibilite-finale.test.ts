import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

const src = (f: string) => readFileSync(f, 'utf8')

describe('refonte : défauts trouvés au test complet', () => {
  it('le bandeau cookies passe sous les volets et boîtes de dialogue (z-50)', () => {
    expect(src('src/components/CookieBanner.tsx')).toMatch(/className="fixed bottom-0 inset-x-0 z-40 /)
    expect(src('src/components/ui/VoletDetail.tsx')).toContain('fixed inset-0 z-50')
  })

  it.each([
    'src/components/PilotageGrc.tsx', 'src/components/AppetenceHistorique.tsx', 'src/components/RiskMatrix.tsx',
    'src/components/ConformiteTrendChart.tsx',
  ])('%s : chaque zone à défilement horizontal est atteignable au clavier', f => {
    for (const balise of src(f).match(/<(?:div|section)\b[^>]*className="[^"]*\boverflow-x-auto\b[^>]*>/g) ?? ['absente']) expect(balise).toContain('tabIndex={0}')
  })

  it.each(['src/components/SuiviRegulateurManager.tsx', 'src/app/admin/journalisation/page.tsx'])('%s : pas de texte utile en gris pâle', f => {
    expect(src(f)).not.toMatch(/p-10 text-center text-gray-400|text-xs text-gray-400 mt-1/)
  })

  it('fournisseurs et entités : tableau à partir de 1280 px, cartes en dessous (débordait à 768 et 1024 px)', () => {
    expect(src('src/components/TierIdentityPanel.tsx')).toContain('xl:table"')
    expect(src('src/components/TierIdentityPanel.tsx')).not.toMatch(/\bmd:/)
  })
})
