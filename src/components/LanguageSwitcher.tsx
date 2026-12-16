'use client'

// ─── Sélecteur de langue ──────────────────────────────────────────────────────
// Menu déroulant des 5 locales (fr/en/de/es/it) ; le choix est persisté via le
// contexte i18n (useTranslation.setLocale). Variante `onDark` pour fond sombre.
// FIN-KO-3 (rejeu final 2026-12-16) : le menu ouvert passe au-dessus du bandeau cookies (z-50) et s'ouvre vers le
// haut quand la place manque sous le bouton ; sa hauteur est bornée (défilement) pour rester dans la fenêtre.

import { useState, useRef, useEffect } from 'react'
import { Globe, ChevronDown, Check } from 'lucide-react'
import { useTranslation } from '@/lib/i18n/context'
import { LOCALES, LOCALE_LABELS, LOCALE_SHORT } from '@/lib/i18n'

/** Hauteur utile du menu (5 langues) : en deçà, sous le bouton, il s'ouvre vers le haut. */
const HAUTEUR_MENU = 220

export default function LanguageSwitcher({ onDark = false }: { onDark?: boolean }) {
  const { locale, setLocale, t } = useTranslation()
  const [open, setOpen] = useState(false)
  const [versLeHaut, setVersLeHaut] = useState(false)
  const ref = useRef<HTMLDivElement>(null)

  function basculer(bouton: HTMLButtonElement) {
    if (!open) {
      const r = bouton.getBoundingClientRect()
      const dessous = window.innerHeight - r.bottom
      setVersLeHaut(dessous < HAUTEUR_MENU && r.top > dessous)
    }
    setOpen(o => !o)
  }

  useEffect(() => {
    function handleClick(e: MouseEvent) {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false)
    }
    document.addEventListener('mousedown', handleClick)
    return () => document.removeEventListener('mousedown', handleClick)
  }, [])

  // Fermeture sur Escape
  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (e.key === 'Escape' && open) setOpen(false)
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [open])

  return (
    <div ref={ref} className="relative">
      <button
        onClick={e => basculer(e.currentTarget)}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-label={t.a11y.languageSelected.replace('{lang}', LOCALE_LABELS[locale])}
        className={`flex items-center gap-1 px-2 py-1.5 text-sm font-medium rounded-lg transition-colors ${
          onDark
            ? 'text-white/80 hover:text-white hover:bg-white/10'
            : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100 dark:text-slate-300 dark:hover:text-white dark:hover:bg-white/10'
        }`}
      >
        <Globe size={16} aria-hidden="true" />
        <span className="text-xs" aria-hidden="true">{LOCALE_SHORT[locale]}</span>
        <ChevronDown size={14} className={onDark ? 'text-white/60' : 'text-slate-500 dark:text-slate-400'} aria-hidden="true" />
      </button>

      {open && (
        <ul
          role="listbox"
          aria-label={t.a11y.chooseLanguage}
          aria-activedescendant={`lang-${locale}`}
          className={`absolute right-0 ${versLeHaut ? 'bottom-full mb-1' : 'top-full mt-1'} bg-slate-50 border border-slate-200 dark:bg-slate-800 dark:border-slate-600 rounded-xl shadow-lg py-1 z-[60] max-h-[60vh] overflow-y-auto min-w-[160px] list-none p-0 m-0`}
        >
          {LOCALES.map(l => (
            <li key={l} role="option" aria-selected={l === locale} id={`lang-${l}`}>
              <button
                onClick={() => { setLocale(l); setOpen(false) }}
                className={`w-full text-left px-4 py-2 text-sm flex items-center gap-2 transition-colors ${
                  l === locale
                    ? 'bg-slate-100 text-ebios-700 font-medium dark:bg-slate-700 dark:text-white'
                    : 'text-slate-700 hover:bg-slate-100 dark:text-slate-200 dark:hover:bg-slate-700 dark:hover:text-white'
                }`}
              >
                <span>{LOCALE_LABELS[l]}</span>
                {l === locale && (
                  <Check size={14} className="ml-auto text-ebios-500 dark:text-ebios-300" aria-hidden="true" />
                )}
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
