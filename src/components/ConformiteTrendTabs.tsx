'use client'

// Historique & tendance de la conformité : un onglet « Global » (agrégat de tous
// les référentiels, une seule courbe) + un onglet par référentiel (graphe dédié)
// — pour ne pas empiler plusieurs courbes sur le même graphique. Réutilise la
// visualisation détaillée (ConformiteTrendChart : axe repliable, % aux points,
// infobulle). Sans onglets si un seul référentiel.

import { useState } from 'react'
import { TrendingUp } from 'lucide-react'
import type { Locale } from '@/lib/i18n'
import type { TrendPoint } from '@/lib/conformite-trend'
import ConformiteTrendChart from '@/components/ConformiteTrendChart'

export interface TrendSeries { key: string; label: string; points: TrendPoint[] }

export default function ConformiteTrendTabs({ series, locale, title, granLabels }: {
  series: TrendSeries[]
  locale: Locale
  title: string
  granLabels: { month: string; quarter: string; semester: string; hint: string }
}) {
  const usable = series.filter(s => s.points.length >= 2)
  const [active, setActive] = useState(0)
  if (usable.length === 0) return null
  const idx = Math.min(active, usable.length - 1)
  const cur = usable[idx]
  const first = cur.points[0].taux
  const last = cur.points[cur.points.length - 1].taux
  const delta = last - first

  return (
    <div className="mt-8 border-t border-gray-200 pt-6">
      <div className="flex items-center justify-between gap-3 mb-2 flex-wrap">
        <h2 className="flex items-center gap-2 text-xl font-semibold text-gray-900">
          <TrendingUp size={20} aria-hidden="true" /> {title}
        </h2>
        <span className="text-base text-gray-600 tabular-nums">
          {first}% → <span className="font-semibold text-gray-800 dark:text-gray-100">{last}%</span>
          <span className={delta > 0 ? 'text-green-700 ml-1.5' : delta < 0 ? 'text-red-700 ml-1.5' : 'text-gray-600 ml-1.5'}>
            {delta > 0 ? '▲' : delta < 0 ? '▼' : '='} {delta > 0 ? '+' : ''}{delta}
          </span>
        </span>
      </div>

      {usable.length > 1 && (
        <div className="mb-3 flex flex-wrap gap-1 border-b border-gray-200">
          {usable.map((s, i) => (
            <button key={s.key} type="button" aria-pressed={i === idx} onClick={() => setActive(i)}
              className={`min-h-9 px-3 py-1.5 text-sm font-medium -mb-px border-b-2 pointer-coarse:min-h-11 ${i === idx
                ? 'border-ebios-600 text-ebios-700 dark:text-ebios-300'
                : 'border-transparent text-gray-600 hover:text-gray-900'}`}>
              {s.label}
            </button>
          ))}
        </div>
      )}

      <ConformiteTrendChart
        key={cur.key}
        points={cur.points.map((p, i) => ({ id: `${p.date}-${i}`, label: null, createdAt: p.date, taux: p.taux }))}
        locale={locale}
        granLabels={granLabels}
      />
    </div>
  )
}
