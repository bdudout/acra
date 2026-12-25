'use client'

// ─── Onglets, choix et fiches communs aux écrans d'atelier ────────────────────
// Les onglets se placent HORS de ZoneEdition (consultation permise en lecture seule) ; les fiches, dedans : leur dépliage
// passe par BoutonConsultation. Blocs d'exemples et suppression : ElementsAtelier.

import { useId, type ReactNode } from 'react'
import { ChevronDown, type LucideIcon } from 'lucide-react'
import { BoutonConsultation } from '@/components/workshops/ZoneEdition'
import { BoutonSupprimer } from '@/components/workshops/ElementsAtelier'

/** Style unique d'un choix (profil, référentiel, association, catégorie) : contour + fond, lisible en clair et en sombre. */
export const CHOIX_ACTIF = 'border-ebios-600 bg-ebios-50 ring-1 ring-ebios-600 text-ebios-800 dark:border-ebios-300 dark:ring-ebios-300'
export const CHOIX_INACTIF = 'border-gray-300 bg-white text-gray-800 hover:border-ebios-500'

/** Retire le pictogramme ou les tirets qui encadrent certains textes traduits (affichage seulement). */
export const sansPictogramme = (texte: string) => texte.replace(/^[^\p{L}\p{N}¡¿«"“(]+/u, '').replace(/\s*—\s*$/, '')

/** Onglets locaux : passent à la ligne au lieu de défiler ; l'onglet courant est marqué par un contour, un fond et la graisse. */
export function OngletsAtelier<Id extends string>({ onglets, actif, onChange }: {
  onglets: { id: Id; label: ReactNode; Icon?: LucideIcon }[]
  actif: Id
  onChange: (id: Id) => void
}) {
  return (
    <div className="flex flex-wrap gap-1 border-b border-gray-200 pb-2">
      {onglets.map(({ id, label, Icon }) => (
        <button key={id} type="button" onClick={() => onChange(id)} aria-current={actif === id ? 'true' : undefined}
          className={`inline-flex min-h-10 items-center gap-2 rounded-lg border px-2.5 py-2 text-left text-sm transition-colors pointer-coarse:min-h-11 ${
            actif === id
              ? 'border-ebios-600 bg-ebios-50 font-bold text-ebios-800 dark:border-ebios-300'
              : 'border-transparent font-medium text-gray-700 hover:bg-gray-100'
          }`}>
          {Icon && <Icon size={16} className="shrink-0" aria-hidden="true" />}
          <span>{label}</span>
        </button>
      ))}
    </div>
  )
}

/** Fiche d'une liste : résumé toujours lisible, champs montés même repliés (les saisies ne se perdent pas). */
export function FicheRepliable({ titre, resume, ouverte, onBascule, objet, onRetirer, children }: {
  titre: ReactNode
  resume?: ReactNode
  ouverte: boolean
  onBascule: () => void
  /** Nom de l'objet, repris par le bouton de suppression. */
  objet: string
  onRetirer: () => void
  children: ReactNode
}) {
  const id = useId()
  return (
    <div className="rounded-lg border border-gray-200 bg-white">
      <div className="flex items-start gap-1 pr-2">
        <BoutonConsultation onClick={onBascule} aria-expanded={ouverte} aria-controls={id}
          className="flex min-h-11 min-w-0 flex-1 items-start gap-2 px-3 py-3 text-left">
          <ChevronDown size={18} aria-hidden="true" className={`mt-0.5 shrink-0 text-gray-600 ${ouverte ? '' : '-rotate-90'}`} />
          <span className="min-w-0 flex-1">
            <span className="block font-medium text-gray-900 wrap-break-word">{titre}</span>
            {resume && <span className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-gray-600">{resume}</span>}
          </span>
        </BoutonConsultation>
        <div className="pt-1"><BoutonSupprimer objet={objet} onClick={onRetirer} /></div>
      </div>
      <div id={id} hidden={!ouverte} className="border-t border-gray-200 p-4"><div className="space-y-4">{children}</div></div>
    </div>
  )
}

/** Apparence d'un exemple à ajouter d'un clic (déjà ajouté : contour plein et mention, jamais une simple transparence). */
export const classeExemple = (ajoute: boolean) => `text-left p-3 border rounded-lg transition-colors ${
  ajoute ? 'border-gray-300 bg-gray-50 cursor-default' : 'border-dashed border-gray-300 bg-white hover:border-ebios-500 hover:bg-ebios-50'}`
