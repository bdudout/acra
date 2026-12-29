'use client'

// ─── Champ de recherche des listes ────────────────────────────────────────────
// Un seul format dans toutes les vues : loupe, 320 px, 40 px de haut (44 px au doigt), pleine largeur sur téléphone.
import { Search, X } from 'lucide-react'
import { useTranslation } from '@/lib/i18n/context'

export default function Recherche({ valeur, onChange, label, exemple }: {
  valeur: string; onChange: (valeur: string) => void; label: string; exemple?: string
}) {
  const { t } = useTranslation()
  return (
    <div className="relative w-full sm:w-80">
      <Search size={16} aria-hidden="true" className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-gray-500" />
      <input type="search" value={valeur} onChange={e => onChange(e.target.value)} placeholder={exemple ?? label} aria-label={label}
        className="champ-filtre w-full pl-9 pr-10 [&::-webkit-search-cancel-button]:hidden" />
      {valeur && (
        <button type="button" onClick={() => onChange('')} aria-label={t.a11y.clearSearch}
          className="absolute right-1 top-1/2 inline-flex size-8 -translate-y-1/2 items-center justify-center text-gray-600 hover:text-gray-900 dark:text-gray-300 dark:hover:text-white">
          <X size={16} aria-hidden="true" />
        </button>
      )}
    </div>
  )
}
