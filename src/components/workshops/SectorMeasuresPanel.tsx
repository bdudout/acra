'use client'
// ─── Atelier 5 : mesures proposées pour le secteur / sous-secteur de l'analyse ─
// Suggestions issues des packs sectoriels (exemples-sectoriels*.ts, catégorie `mesures`) :
// chaque mesure s'ajoute au plan de traitement en un clic (pré-remplie, modifiable),
// jamais automatiquement. Les références citent un texte et sa version.

import { Check } from 'lucide-react'
import SectionRepliable from '@/components/ui/SectionRepliable'
import { useTranslation } from '@/lib/i18n/context'
import PertinenceBadge from '@/components/workshops/PertinenceBadge'

export interface SectorMeasure {
  nom?: unknown
  description?: unknown
  type?: unknown
  categorieEbios?: unknown
  prioriteDefaut?: unknown
  references?: unknown
  pertinence?: unknown
  patternsPertinents?: unknown
}

const norm = (s: unknown) => String(s ?? '').trim().toLowerCase()

export default function SectorMeasuresPanel({ items, existingNames, onAdd, ouvertParDefaut = true }: {
  items: SectorMeasure[]
  /** Intitulés des mesures déjà au plan (pour marquer « ajoutée »). */
  existingNames: string[]
  onAdd: (m: SectorMeasure) => void
  /** Replié quand le plan contient déjà des mesures (le contenu reste monté). */
  ouvertParDefaut?: boolean
}) {
  const { t } = useTranslation()
  if (!items.length) return null
  const a5 = t.workshop.a5
  const present = new Set(existingNames.map(norm))
  const cats = a5.measureCategories as Record<string, string>
  const types = a5.measureTypes as Record<string, string>
  return (
    <SectionRepliable titre={`${a5.sectorMeasTitle} (${items.length})`} ouvertParDefaut={ouvertParDefaut}>
      <p className="mb-3 text-sm text-gray-600">{a5.sectorMeasIntro}</p>
      <ul className="divide-y divide-gray-200">
        {items.map((m, i) => {
          const done = present.has(norm(m.nom))
          const refs = Array.isArray(m.references) ? (m.references as string[]) : []
          return (
            <li key={`${norm(m.nom)}-${i}`} className="flex flex-wrap items-start justify-between gap-x-3 gap-y-1 py-2.5">
              <div className="min-w-48 flex-1 text-sm text-gray-700">
                {!done && <PertinenceBadge ex={m} className="text-[11px] mb-0.5" />}
                <span className="font-semibold text-gray-600 mr-1.5">P{Number(m.prioriteDefaut) || 2}</span>
                <span className="text-base font-medium text-gray-900">{String(m.nom ?? '')}</span>
                <span className="ml-1.5 text-gray-600">
                  {cats[String(m.categorieEbios)] ?? String(m.categorieEbios ?? '')} · {types[String(m.type)] ?? String(m.type ?? '')}
                </span>
                {m.description ? <p className="text-gray-600">{String(m.description)}</p> : null}
                {refs.length > 0 && <p className="text-gray-600">{a5.sectorMeasRefs} : {refs.join(' ; ')}</p>}
              </div>
              {done ? (
                <span className="inline-flex shrink-0 items-center gap-1 text-sm text-gray-700"><Check size={16} className="text-green-700" aria-hidden="true" />{a5.sectorMeasAdded}</span>
              ) : (
                <button type="button" onClick={() => onAdd(m)} aria-label={`${a5.sectorMeasAdd} — ${String(m.nom ?? '')}`} className="inline-flex min-h-8 shrink-0 items-center text-sm font-medium text-ebios-700 hover:underline pointer-coarse:min-h-11">
                  + {a5.sectorMeasAdd}
                </button>
              )}
            </li>
          )
        })}
      </ul>
    </SectionRepliable>
  )
}
