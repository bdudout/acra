'use client'

// ─── Tableau qui devient une pile de cartes sous 1024 px ──────────────────────
// Un seul balisage (<table>), donc un seul état par ligne : sous 1024 px, chaque ligne s'affiche en carte sur deux colonnes et
// chaque cellule porte son libellé (`data-libelle`). L'en-tête (tris et filtres de colonnes) s'y déplie avec BoutonTris.
// Utilisé par RegistreRisques, RisquesClient et ProcessusManager.
import { ArrowUpDown } from 'lucide-react'
import { useTranslation } from '@/lib/i18n/context'

export const CARTES = {
  table: 'w-full text-sm max-lg:block',
  /** `ouvert` : tris dépliés sur petit écran. */
  thead: (ouvert: boolean) => `border-b border-gray-200 text-left text-sm text-gray-600 dark:text-gray-300 ${ouvert ? 'max-lg:block' : 'max-lg:hidden'}`,
  trEntete: 'max-lg:grid max-lg:p-2',
  th: 'text-left font-semibold max-lg:block',
  tbody: 'divide-y divide-gray-200 max-lg:block',
  tr: 'max-lg:grid max-lg:grid-cols-2 max-lg:gap-x-4 max-lg:gap-y-3 max-lg:p-4',
  td: 'px-3 py-3 align-top max-lg:block max-lg:min-w-0 max-lg:p-0',
  /** Libellé de la cellule, visible seulement en carte. */
  libelle: 'max-lg:before:mb-0.5 max-lg:before:block max-lg:before:text-sm max-lg:before:font-normal max-lg:before:text-gray-600 dark:max-lg:before:text-gray-300 max-lg:before:content-[attr(data-libelle)]',
  large: 'max-lg:col-span-2',
}

export function BoutonTris({ ouvert, onBascule, controle }: { ouvert: boolean; onBascule: () => void; controle: string }) {
  const { t } = useTranslation()
  return (
    <button type="button" aria-expanded={ouvert} aria-controls={controle} onClick={onBascule} className="btn-secondary inline-flex min-h-11 items-center gap-2 text-sm lg:hidden">
      <ArrowUpDown size={16} aria-hidden="true" /> {t.table.menu}
    </button>
  )
}
