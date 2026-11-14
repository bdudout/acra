'use client'

// ─── Édition réglementaire bloquée par la qualité (lot G3b) ──────────────────
// Liste les données à valider (ou contestées) renvoyées par l'API (409 `edition_bloquee_qualite`), chacune avec un
// lien vers sa fiche. Composant de présentation, sans état.
import Link from 'next/link'
import { useTranslation } from '@/lib/i18n/context'
import type { ObjetBloquantLien } from '@/lib/rapport-arretes'

export default function RapportBloquants({ bloquants }: { bloquants: ObjetBloquantLien[] }) {
  const { t } = useTranslation()
  const q = t.rapports.qualiteArr
  if (!bloquants.length) return null
  return (
    <div className="text-xs text-amber-800 dark:text-amber-200">
      <p className="font-medium">{q.bloquants}</p>
      <ul className="list-disc pl-5 mt-1 space-y-0.5">
        {bloquants.map(b => (
          <li key={`${b.type}-${b.id}`}>
            <Link href={b.href} className="text-ebios-700 dark:text-ebios-300 hover:underline">{b.libelle ?? b.id}</Link>
            {' — '}{(q.raisons as Record<string, string>)[b.raison] ?? b.raison}
          </li>
        ))}
      </ul>
    </div>
  )
}
