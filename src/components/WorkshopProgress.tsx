'use client'

// ─── Progression des ateliers EBIOS RM ────────────────────────────────────────
// Barre des 5 ateliers d'une analyse : atelier courant vs dernier atelier
// complété (sauvegardé en base), chacun cliquable. Métadonnées : ATELIERS_META.
// L'étape active garde son titre complet ; les autres se resserrent (titre tronqué,
// ou numéro seul sur petit écran) pour que la barre tienne sans défilement horizontal.

import Link from 'next/link'
import { ATELIER_ICONS } from '@/lib/atelier-icons'
import { ATELIERS_META } from '@/lib/ebios-data'
import { useTranslation } from '@/lib/i18n/context'

interface Props {
  analyseId: string
  current: number
  completed: number  // atelier courant sauvegardé en base
}

export default function WorkshopProgress({ analyseId, current, completed }: Props) {
  const { t } = useTranslation()

  return (
    <nav
      aria-label={t.workshop.progressAriaLabel}
      className="bg-white border-b border-gray-200 px-6 py-4"
    >
      <div className="max-w-6xl mx-auto">
        <ol className="flex items-center gap-1 sm:gap-2 list-none p-0 m-0"
            role="list"
        >
          {ATELIERS_META.map((a, i) => {
            const done       = completed > a.num
            const active     = current === a.num
            const accessible = completed >= a.num

            const meta = t.ateliersMeta[a.num - 1]
            const titre = meta?.titre ?? a.titre

            const statusLabel = active
              ? t.workshop.statusInProgress
              : done
              ? t.workshop.statusDone
              : accessible
              ? t.workshop.statusAccessible
              : t.workshop.statusLocked

            return (
              <li key={a.num} className={`flex items-center gap-2 ${active ? 'shrink-0' : 'min-w-0'}`}>
                {i > 0 && (
                  <div
                    aria-hidden="true"
                    className={`hidden sm:block h-0.5 w-3 shrink-0 ${done ? 'bg-ebios-500' : 'bg-gray-200'}`}
                  />
                )}
                <Link
                  href={accessible ? `/analyses/${analyseId}/atelier/${a.num}` : '#'}
                  aria-current={active ? 'step' : undefined}
                  aria-disabled={!accessible ? true : undefined}
                  aria-label={`${statusLabel} — ${t.workshop.breadcrumbAtelier} ${a.num} : ${titre}`}
                  tabIndex={!accessible ? -1 : undefined}
                  title={active ? undefined : titre}
                  className={`flex min-w-0 items-center gap-2 px-3 py-1.5 rounded-lg text-sm font-medium transition-all ${
                    active
                      ? 'bg-ebios-600 text-white shadow-xs'
                      : done
                      ? 'bg-ebios-100 text-ebios-700 hover:bg-ebios-200'
                      : accessible
                      ? 'bg-gray-100 text-gray-600 hover:bg-gray-200'
                      : 'bg-gray-50 text-gray-500 cursor-not-allowed'
                  }`}
                >
                  <span aria-hidden="true" className="shrink-0">{(() => { const AtIcon = ATELIER_ICONS[i]; return AtIcon ? <AtIcon size={16} aria-hidden="true" /> : null })()}</span>
                  <span className={`hidden truncate ${active ? 'sm:inline' : 'lg:inline'}`}>
                    {done && <span aria-hidden="true">✓ </span>}{a.num}. {titre}
                  </span>
                  <span className={active ? 'sm:hidden' : 'lg:hidden'} aria-hidden="true">{a.num}</span>
                </Link>
              </li>
            )
          })}
        </ol>
      </div>
    </nav>
  )
}
