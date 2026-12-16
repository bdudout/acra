// ─── RiskMatrix : textes pour lecteur d'écran traduits (légende sr-only, cellules) ─
import { describe, it, expect, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import { fr } from '@/lib/i18n/fr'
import { en } from '@/lib/i18n/en'
import { de } from '@/lib/i18n/de'
import { es } from '@/lib/i18n/es'
import { it as itLocale } from '@/lib/i18n/it'

vi.mock('@/lib/i18n/context', async () => {
  const { en } = await import('@/lib/i18n/en')
  return { useTranslation: () => ({ t: en, locale: 'en' }) }
})

import RiskMatrix from '@/components/RiskMatrix'

describe('RiskMatrix — accessibilité traduite', () => {
  it('la légende sr-only (caption) suit la langue, sans texte français résiduel', () => {
    const { container } = render(<RiskMatrix risks={[]} />)
    const caption = container.querySelector('caption')
    expect(caption?.textContent?.trim()).toBe(en.matrix.caption)
    expect(caption?.textContent).not.toMatch(/Matrice des risques/)
  })

  it('les cellules ont un nom accessible traduit', () => {
    render(<RiskMatrix risks={[{ nom: 'Ransomware', vraisemblance: 4, gravite: 4 }]} />)
    expect(screen.getByLabelText(/^Likelihood .+, Severity .+ \(.+\) — 1 risk$/)).toBeInTheDocument()
    expect(screen.getAllByLabelText(/— no risk$/).length).toBeGreaterThan(0)
  })

  it('les clés existent dans les 5 langues', () => {
    for (const t of [fr, en, de, es, itLocale]) {
      for (const k of ['caption', 'cellAria', 'noRisk', 'oneRisk', 'manyRisks'] as const) {
        expect(typeof t.matrix[k]).toBe('string')
        expect(t.matrix[k].length).toBeGreaterThan(0)
      }
      expect(t.matrix.cellAria).toContain('{v}')
      expect(t.matrix.cellAria).toContain('{g}')
      expect(t.matrix.manyRisks).toContain('{n}')
    }
  })
})
