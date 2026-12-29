'use client'

// Sélection des patterns d'architecture de SI par cases à cocher (lot A1 de docs/specs/patterns-architecture-besoins.md).
// Vision technique, indépendante du secteur : requise à la création, regroupée par famille, plafonnée (configurable par l'organisation).

import { useId } from 'react'
import { useTranslation } from '@/lib/i18n/context'
import SectionRepliable from '@/components/ui/SectionRepliable'
import { familyLabel, normalizePatterns, patternHelp, patternLabel, patternsByFamily, PATTERNS_MAX_MAX } from '@/lib/patterns-archi'

interface Props { value: string[]; onChange: (v: string[]) => void; max: number; hiddenCodes?: string[]; disabled?: boolean; required?: boolean; error?: string; /** Un volet par thème, tous les choix restant montés (formulaire de création). */ repliable?: boolean; /** Remplace le texte du compteur ({n}, {max}). */ compteur?: string }

export default function PatternsArchiPicker({ value, onChange, max, hiddenCodes = [], disabled = false, required = false, error, repliable = false, compteur }: Props) {
  const { t, locale } = useTranslation()
  const p = t.patternsArchi
  const errorId = useId()
  const selected = normalizePatterns(value, { max: PATTERNS_MAX_MAX })
  const hidden = new Set(normalizePatterns(hiddenCodes, { max: PATTERNS_MAX_MAX }))
  const full = selected.length >= max
  // Première case proposée : c'est elle que le formulaire vise en cas d'erreur, son thème doit donc être ouvert.
  const codeErreur = patternsByFamily().flatMap(f => f.patterns).find(pt => !hidden.has(pt.code) || (required && pt.code === 'SI_STANDARD'))?.code

  function toggle(code: string) {
    onChange(selected.includes(code) ? selected.filter(c => c !== code) : [...selected, code])
  }

  return (
    <fieldset className="space-y-3" disabled={disabled} aria-describedby={error ? errorId : undefined}>
      <legend className="text-sm font-medium text-gray-800">{p.title}{required && <span className="ml-1 text-red-600">*</span>}</legend>
      <p className="text-sm text-gray-600">{p.intro}</p>
      {required && <p className="text-sm font-medium text-indigo-700">{p.requiredHelp}</p>}
      <p className="text-sm font-medium text-gray-700" aria-live="polite">{(compteur ?? p.counter).replace('{n}', String(selected.length)).replace('{max}', String(max))}</p>
      {error && <p id={errorId} role="alert" className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}
      {full && !disabled && <p className="text-sm text-amber-700">{p.limit}</p>}
      {patternsByFamily().map(({ family, patterns }, rang) => {
        const visible = patterns.filter(pattern => !hidden.has(pattern.code) || selected.includes(pattern.code) || (required && pattern.code === 'SI_STANDARD'))
        if (!visible.length) return null
        const choix = (
        <ul className="grid gap-1.5 sm:grid-cols-2">
          {visible.map(pt => {
            const checked = selected.includes(pt.code)
            return (
              <li key={pt.code}>
                <label className="flex h-full items-start gap-2 rounded-md border border-gray-200 px-3 py-2 text-sm has-disabled:opacity-60">
                  <input type="checkbox" data-pattern-code={pt.code} className="mt-1 shrink-0" checked={checked} disabled={disabled || (!checked && full)} onChange={() => toggle(pt.code)} />
                  <span>
                    <span className="font-medium text-gray-800">{patternLabel(pt.code, locale)}</span>
                    <span className="block text-sm text-gray-600">{patternHelp(pt.code, locale)}</span>
                  </span>
                </label>
              </li>
            )
          })}
        </ul>
        )
        if (repliable) {
          // Ouverts d'emblée : le premier thème et celui de « SI standard » (repli conseillé) ; un thème replié rappelle ses choix.
          const choisis = visible.filter(pt => selected.includes(pt.code)).map(pt => patternLabel(pt.code, locale))
          return (
            <SectionRepliable key={family.id} niveau={3} titre={familyLabel(family.id, locale)} resume={choisis.join(', ') || undefined}
              ouvertParDefaut={rang === 0 || (required && visible.some(pt => pt.code === 'SI_STANDARD'))} erreur={!!error && visible.some(pt => pt.code === codeErreur)}>
              {choix}
            </SectionRepliable>
          )
        }
        return (
          <div key={family.id}>
            <h4 className="mb-1 text-sm font-semibold text-gray-600">{familyLabel(family.id, locale)}</h4>
            {choix}
          </div>
        )
      })}
    </fieldset>
  )
}
