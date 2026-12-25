'use client'

// ─── Éléments communs aux ateliers ─────────────────────────────────────
// Ces éléments vivent dans une `ZoneEdition` : leurs bascules passent par `BoutonConsultation`, sinon le `<fieldset disabled>`
// de la lecture seule empêcherait d'ouvrir une fiche pour la lire (d'où un repli propre aux ateliers, distinct de SectionRepliable).

import { useId, useState, type ReactNode } from 'react'
import { ChevronDown, Trash2 } from 'lucide-react'
import { useTranslation } from '@/lib/i18n/context'
import { BoutonConsultation } from '@/components/workshops/ZoneEdition'

function Chevron({ ouvert }: { ouvert: boolean }) {
  return <ChevronDown size={18} aria-hidden="true" className={`shrink-0 transition-transform motion-reduce:transition-none ${ouvert ? '' : '-rotate-90'}`} />
}

/** Verbe visible d'une fiche dépliable (« Ouvrir » / « Fermer »), à placer dans son bouton. */
export function VerbeDepliage({ ouvert }: { ouvert: boolean }) {
  const { t } = useTranslation()
  return <span className="inline-flex shrink-0 items-center gap-1 text-sm font-medium text-ebios-700 dark:text-ebios-300">{ouvert ? t.close : t.open}<Chevron ouvert={ouvert} /></span>
}

/** Bloc d'aide à la saisie (exemples, référentiel…) : replié ou non au départ, contenu conservé au repli. */
export function BlocRepliable({ titre, resume, ouvertParDefaut = false, paresseux = false, niveau = 2, className = '', children }: {
  titre: ReactNode
  resume?: ReactNode
  /** État à l'affichage seulement : une saisie faite depuis le bloc ne le referme pas. */
  ouvertParDefaut?: boolean
  /** Ne monte le contenu qu'à la première ouverture (catalogue volumineux, sans saisie de l'analyse). */
  paresseux?: boolean
  niveau?: 2 | 3 | 4
  className?: string
  children: ReactNode
}) {
  const [ouvert, setOuvert] = useState(ouvertParDefaut)
  const [vu, setVu] = useState(ouvertParDefaut)
  const id = useId()
  const Titre = `h${niveau}` as 'h2' | 'h3' | 'h4'
  return (
    <div className={`${niveau === 2 ? 'card' : 'rounded-lg border border-gray-200 bg-white'} ${className}`}>
      <Titre>
        <BoutonConsultation onClick={() => { setOuvert(!ouvert); setVu(true) }} aria-expanded={ouvert} aria-controls={id}
          className={`flex min-h-11 w-full items-center gap-2 py-2.5 text-left font-semibold text-gray-900 ${niveau === 2 ? 'px-5 text-xl' : 'px-3 text-base'}`}>
          <Chevron ouvert={ouvert} />
          <span className="min-w-0 wrap-break-word">{titre}</span>
          {resume && <span className="ml-auto shrink-0 text-sm font-normal text-gray-600">{resume}</span>}
        </BoutonConsultation>
      </Titre>
      <div id={id} hidden={!ouvert} className={`border-t border-gray-200 ${niveau === 2 ? 'p-5' : 'p-3'}`}>{(vu || !paresseux) && children}</div>
    </div>
  )
}

/** Suppression : verbe visible (icône seule sur mobile), objet nommé pour les lecteurs d'écran. */
export function BoutonSupprimer({ objet, onClick }: { objet: string; onClick: () => void }) {
  const { t } = useTranslation()
  return (
    <button type="button" aria-label={`${t.delete} : ${objet}`} onClick={onClick}
      className="inline-flex min-h-9 min-w-9 shrink-0 items-center justify-center gap-1.5 rounded-lg px-2 text-sm text-gray-600 hover:bg-red-50 hover:text-red-700 pointer-coarse:min-h-11 pointer-coarse:min-w-11">
      <Trash2 size={16} aria-hidden="true" /><span className="hidden sm:inline">{t.delete}</span>
    </button>
  )
}

/** Champ d'une seule valeur affichée en entier sur plusieurs lignes : la donnée reste sans retour à la ligne. */
export function ChampLong({ id, value, onChange, placeholder }: { id: string; value: string; onChange: (v: string) => void; placeholder?: string }) {
  return (
    <textarea id={id} value={value} rows={2} placeholder={placeholder}
      onKeyDown={e => { if (e.key === 'Enter' && !e.nativeEvent.isComposing) e.preventDefault() }}
      onChange={e => onChange(e.target.value.replace(/\s*[\r\n]+\s*/g, ' '))}
      className="input field-sizing-content min-h-11 resize-y text-base" />
  )
}
