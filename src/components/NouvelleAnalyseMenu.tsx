'use client'

// ─── Bouton « Nouvelle analyse » : menu déroulant ────────────────────────────
// Un seul point d'entrée (tableau de bord cyber, tableau de bord GRC, liste des analyses) : nouvelle analyse, nouveau projet 360
// (module actif) ou import d'une analyse, chacun avec une explication. Visible à toute largeur ; accessible au clavier et au
// lecteur d'écran (le nom de l'entrée reste son libellé, l'explication est sa description).
// `onImport` : sur la page Analyses, l'import s'ouvre sur place (bouton) au lieu d'un lien vers `/analyses?import=1`.

import { useId } from 'react'
import Link from 'next/link'
import { ChevronDown, FolderKanban, Plus, Upload, type LucideIcon } from 'lucide-react'
import { useDropdownMenu } from '@/components/useDropdownMenu'
import { useTranslation } from '@/lib/i18n/context'

export interface NouvelleAnalyseLabels { trigger: string; analyse: string; projet360: string; importer: string }

export default function NouvelleAnalyseMenu({ labels, projet360, onImport }: { labels: NouvelleAnalyseLabels; projet360: boolean; onImport?: () => void }) {
  const { t } = useTranslation()
  const { open, close, rootRef, triggerProps, menuProps } = useDropdownMenu()
  const uid = useId()
  const entree = (cle: string, Icone: LucideIcon, libelle: string, description: string) => ({
    props: { role: 'menuitem', className: 'menu-element text-gray-800 py-3', 'aria-labelledby': `${uid}-${cle}`, 'aria-describedby': `${uid}-${cle}-desc` },
    contenu: <>
      <Icone size={18} className="mt-0.5 shrink-0 text-ebios-700" aria-hidden="true" />
      <span className="min-w-0">
        <span id={`${uid}-${cle}`} className="block font-semibold">{libelle}</span>
        <span id={`${uid}-${cle}-desc`} className="block text-sm text-gray-600">{description}</span>
      </span>
    </>,
  })
  const analyse = entree('analyse', Plus, labels.analyse, t.nav.descAnalyse)
  const projet = entree('projet', FolderKanban, labels.projet360, t.nav.descProjet360)
  const importer = entree('import', Upload, labels.importer, t.nav.descImporter)
  return (
    <div className="relative" ref={rootRef}>
      <button type="button" className="btn-primary inline-flex w-full items-center justify-center gap-2 sm:w-auto" {...triggerProps}>
        <Plus size={16} aria-hidden="true" /> {labels.trigger} <ChevronDown size={14} aria-hidden="true" />
      </button>
      {open && (
        <div {...menuProps} className="absolute right-0 z-20 mt-2 w-96 max-w-[calc(100vw-2rem)] rounded-xl border border-gray-200 bg-white p-1 shadow-lg">
          <Link href="/analyses/new" {...analyse.props} onClick={() => close(false)}>{analyse.contenu}</Link>
          {projet360 && <Link href="/projets/nouveau" {...projet.props} onClick={() => close(false)}>{projet.contenu}</Link>}
          {onImport
            ? <button type="button" {...importer.props} onClick={() => { close(false); onImport() }}>{importer.contenu}</button>
            : <Link href="/analyses?import=1" {...importer.props} onClick={() => close(false)}>{importer.contenu}</Link>}
        </div>
      )}
    </div>
  )
}
