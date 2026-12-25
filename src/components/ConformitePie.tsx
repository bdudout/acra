import { ShieldCheck } from 'lucide-react'
import type { ConformiteStats } from '@/lib/conformite'

interface Props {
  stats: ConformiteStats
  frameworkNom: string
  title: string
  rateLabel: string            // ex. « conforme »
  labels: { conforme: string; partiel: string; non_conforme: string; na: string; deroge?: string }
  /** Note optionnelle (ex. « hérité du socle X »). */
  note?: string | null
}

const R = 42
const STROKE = 16
const C = 2 * Math.PI * R

const SEGS: { key: keyof Pick<ConformiteStats, 'conforme' | 'partiel' | 'nonConforme' | 'deroge' | 'na'>; color: string; labelKey: keyof Props['labels'] }[] = [
  { key: 'conforme',    color: '#22c55e', labelKey: 'conforme' },
  { key: 'partiel',     color: '#fbbf24', labelKey: 'partiel' },
  { key: 'deroge',      color: '#06b6d4', labelKey: 'deroge' },
  { key: 'nonConforme', color: '#ef4444', labelKey: 'non_conforme' },
  { key: 'na',          color: '#d1d5db', labelKey: 'na' },
]

/**
 * Camembert (donut) de conformité au référentiel : répartition
 * conforme / partiel / non conforme / NA, taux de conformité au centre.
 * Présentational (pas de hooks) — labels fournis par l'appelant (i18n).
 */
export default function ConformitePie({ stats, frameworkNom, title, rateLabel, labels, note }: Props) {
  const total = stats.evalues || 0
  let acc = 0

  return (
    <div className="card p-5">
      <h2 className="mb-1 text-xl font-semibold text-gray-900"><ShieldCheck size={20} className="inline align-[-0.15em] mr-2" aria-hidden="true" /> {title}</h2>
      <p className="mb-3 text-sm text-gray-600">{frameworkNom}{note ? ` · ${note}` : ''}</p>
      <div className="flex items-center gap-5 flex-wrap">
        <div className="relative shrink-0" style={{ width: 120, height: 120 }}>
          <svg viewBox="0 0 120 120" width={120} height={120} role="img" aria-label={`${stats.tauxConformite}% ${rateLabel}`}>
            <circle cx={60} cy={60} r={R} fill="none" stroke="#f3f4f6" strokeWidth={STROKE} />
            {total > 0 && SEGS.map(seg => {
              const n = stats[seg.key] as number
              if (n <= 0) return null
              const len = (n / total) * C
              const el = (
                <circle
                  key={seg.key}
                  cx={60} cy={60} r={R}
                  fill="none"
                  stroke={seg.color}
                  strokeWidth={STROKE}
                  strokeDasharray={`${len} ${C - len}`}
                  strokeDashoffset={-acc}
                  transform="rotate(-90 60 60)"
                />
              )
              acc += len
              return el
            })}
            <text x={60} y={68} textAnchor="middle" className="fill-gray-800" style={{ fontSize: 22, fontWeight: 700 }}>{stats.tauxConformite}%</text>
          </svg>
        </div>
        <ul className="min-w-[140px] flex-1 space-y-1.5 text-sm">
          {SEGS.map(seg => {
            const label = labels[seg.labelKey]
            // Masque « Dérogé » quand il n'y en a pas (bruit inutile) ou si non traduit.
            if (!label || (seg.key === 'deroge' && (stats.deroge ?? 0) === 0)) return null
            return (
              <li key={seg.key} className="flex items-center gap-2">
                <span className="h-2.5 w-2.5 rounded-xs shrink-0" style={{ backgroundColor: seg.color }} />
                <span className="text-gray-600 flex-1">{label}</span>
                <span className="font-semibold text-gray-800">{stats[seg.key] as number}</span>
              </li>
            )
          })}
          <li className="flex items-center gap-2 pt-1 border-t border-gray-100 text-gray-500">
            <span className="flex-1">{stats.evalues}/{stats.total}</span>
          </li>
        </ul>
      </div>
      {/* Hors du dessin : dans l'anneau, le libellé débordait. Le chiffre est déjà lu avec lui (aria-label). */}
      <p aria-hidden="true" className="mt-2 text-sm text-gray-600">{rateLabel}</p>
    </div>
  )
}
