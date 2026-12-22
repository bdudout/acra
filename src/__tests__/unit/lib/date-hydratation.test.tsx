// @vitest-environment jsdom
// Recette 2026-12-16 (KO-13) : erreur d'hydratation React #418 sur la fiche d'une analyse approuvée — la date était
// formatée dans le fuseau du serveur (UTC) puis dans celui du navigateur (Europe/Paris), différente autour de minuit.
import { describe, expect, it } from 'vitest'
import { renderToString } from 'react-dom/server'
import { formatDate } from '@/lib/format'
import { useFormatDate } from '@/lib/useFormatDate'

describe('formatDate — fuseau explicite', () => {
  it('même instant, fuseaux différents autour de minuit', () => {
    expect(formatDate('2026-12-15T23:30:00.000Z', 'fr', 'UTC')).toBe('15/12/2026')
    expect(formatDate('2026-12-15T23:30:00.000Z', 'fr', 'Europe/Paris')).toBe('16/12/2026')
  })
})

describe('useFormatDate — rendu serveur déterministe', () => {
  function Date_({ v }: { v: string }) { const f = useFormatDate('fr'); return <span>{f(v)}</span> }
  it('le rendu serveur (et donc le premier rendu d\'hydratation) formate en UTC', () => {
    expect(renderToString(<Date_ v="2026-12-15T23:30:00.000Z" />)).toContain('15/12/2026')
  })
})
