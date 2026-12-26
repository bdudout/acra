'use client'

// ─── Origines d'une action dans la liste (R3) ────────────────────────────────
// Origine principale, puis « +n » : un bouton déplie la liste de toutes les origines. Une origine que la personne ne
// peut pas ouvrir n'a pas de lien ; une origine qu'elle ne peut pas lire n'est pas renvoyée par le serveur.
import { useId, useState } from 'react'
import Link from 'next/link'
import { useTranslation } from '@/lib/i18n/context'
import type { ActionOrigine, OrigineAction } from '@/lib/action-items'

export default function OriginesAction({ origine, origines = [] }: { origine: ActionOrigine; origines?: OrigineAction[] }) {
  const { t } = useTranslation()
  const [ouvert, setOuvert] = useState(false)
  const id = useId()
  const autres = origines.length - 1
  return (
    <div className="min-w-0 md:max-w-56 text-sm text-gray-700">
      <span className="inline-flex flex-wrap items-center gap-x-2">
        <span>{origine === 'orpheline' && <span aria-hidden="true">⚠ </span>}{t.plansActions.origines[origine]}</span>
        {autres > 0 && (
          <button type="button" aria-expanded={ouvert} aria-controls={id} onClick={() => setOuvert(o => !o)}
            className="inline-flex min-h-6 min-w-6 items-center justify-center rounded-sm border border-gray-300 px-1.5 font-medium text-gray-900 hover:bg-gray-50 pointer-coarse:min-h-11 pointer-coarse:min-w-11">
            {`+${autres} `}<span className="sr-only">{t.plansActions.liste.autresOrigines}</span>
          </button>
        )}
      </span>
      {autres > 0 && (
        <ul id={id} hidden={!ouvert} className="mt-1 space-y-1">
          {ouvert && origines.map((o, i) => (
            <li key={i} className="wrap-break-word">
              <span className="text-gray-600">{t.plansActions.origines[o.origine]}{o.libelle && ' — '}</span>
              {o.libelle && o.lien ? <Link href={o.lien} className="font-medium text-ebios-700 hover:underline">{o.libelle}</Link> : <span>{o.libelle}</span>}
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
