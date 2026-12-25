'use client'

import type { HeatGrid } from '@/lib/carto-export'
import { useTranslation } from '@/lib/i18n/context'
import { readableTextColor } from '@/lib/contrast-color'

// Heatmap gravité × vraisemblance en HTML (cockpit /pilotage, #136). Pendant du
// composant PDF `pdf-heatmap.tsx` — même sémantique de couleur (vert/orange/rouge).
// Palier par défaut quand la matrice configurée ne fournit pas de couleur ; en `style` pour choisir l'encre lisible.
const COULEUR_PALIER: Record<string, string> = { eleve: '#dc2626', moyen: '#f59e0b', faible: '#16a34a' }

export default function HeatmapGridHtml({ grid, axisLabel }: { grid?: HeatGrid; axisLabel: string }) {
  const { t } = useTranslation()
  const { axisGravite, axisVraisemblance } = t.cartographie
  if (!grid?.gravites?.length) return null
  return (
    <div className="flex max-w-xl gap-1">
      <span className="rotate-180 self-center text-sm text-gray-600 [writing-mode:vertical-rl] dark:text-gray-300">{axisGravite}</span>
      <div className="min-w-0 flex-1">
        {grid.gravites.map(g => (
          <div key={g} className="flex">
            <div className="flex h-11 w-6 shrink-0 items-center justify-center text-sm text-gray-600 dark:text-gray-300">{g}</div>
            {grid.vraisemblances.map(v => {
              const n = grid.counts[g]?.[v] ?? 0
              // Couleur fidèle à la matrice configurée si fournie, sinon palier 3 couleurs.
              const couleur = grid.couleurs?.[g]?.[v] ?? COULEUR_PALIER[grid.buckets[g]?.[v] ?? '']
              return (
                <div key={v} title={`${axisGravite} ${g} × ${axisVraisemblance} ${v} : ${n}`}
                  style={couleur ? { backgroundColor: couleur, color: readableTextColor(couleur) } : undefined}
                  className={`flex h-11 min-w-0 flex-1 items-center justify-center border border-white text-base font-bold dark:border-gray-800 ${couleur ? '' : 'bg-gray-100'}`}>
                  {n > 0 ? n : ''}
                </div>
              )
            })}
          </div>
        ))}
        <div className="flex">
          <div className="w-6 shrink-0" />
          {grid.vraisemblances.map(v => (
            <div key={v} className="flex h-6 min-w-0 flex-1 items-center justify-center text-sm text-gray-600 dark:text-gray-300">{v}</div>
          ))}
        </div>
        <p className="ml-6 text-center text-sm text-gray-600 dark:text-gray-300">{axisVraisemblance}</p>
        <p className="ml-6 mt-1 text-center text-xs text-gray-600 dark:text-gray-300">{axisLabel}</p>
      </div>
    </div>
  )
}
