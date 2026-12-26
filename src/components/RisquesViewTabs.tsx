'use client'

// ─── Onglets Liste / Cartographie : deux vues du même registre des risques ───────────────────────────────────────────
// La cartographie n'a pas d'entrée de menu propre ; on bascule entre la liste (édition) et la carte (lecture croisée).
import Link from 'next/link'
import { useTranslation } from '@/lib/i18n/context'

export default function RisquesViewTabs({ current }: { current: 'liste' | 'carte' }) {
  const { t } = useTranslation()
  const tab = (href: string, label: string, on: boolean) => (
    <Link href={href} aria-current={on ? 'page' : undefined}
      className={`inline-flex items-center px-3 py-1.5 text-sm rounded-md pointer-coarse:min-h-11 ${on ? 'bg-ebios-100 text-ebios-800 font-semibold ring-1 ring-inset ring-ebios-600 dark:ring-ebios-300' : 'text-gray-700 hover:text-gray-900'}`}>{label}</Link>
  )
  return (
    <div className="inline-flex gap-1 bg-gray-100 rounded-lg p-0.5 mb-3" role="navigation" aria-label={t.nav.registre}>
      {tab('/registre', t.nav.vueListe, current === 'liste')}
      {tab('/cartographie', t.nav.cartographie, current === 'carte')}
    </div>
  )
}
