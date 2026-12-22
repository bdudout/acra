'use client'
// ─── Liste des analyses : message après une nouvelle version rendue à son auteur (A1, rejeu v2 2026-12-16) ───
// POST /revisions renvoie `visibleApres: false` quand qui a créé la version ne la voit plus (version EN_COURS non
// publiée, sans partage) : il arrive ici avec ?nouvelleVersion=x.y. Seule une version « x.y » est affichée.
import { useSearchParams } from 'next/navigation'
import { useTranslation } from '@/lib/i18n/context'
import { PARAM_NOUVELLE_VERSION, VERSION_AFFICHABLE } from '@/lib/version-analyse'

export default function NouvelleVersionRendue() {
  const { t } = useTranslation()
  const version = useSearchParams()?.get(PARAM_NOUVELLE_VERSION) ?? ''
  if (!VERSION_AFFICHABLE.test(version)) return null
  return (
    <div role="status" className="mb-4 rounded-lg border border-blue-200 bg-blue-50 px-3 py-2 text-sm text-blue-800 dark:border-blue-500/30 dark:bg-blue-500/10 dark:text-blue-200">
      {t.analyses.nouvelleVersionRendue.replace('{version}', version)}
    </div>
  )
}
