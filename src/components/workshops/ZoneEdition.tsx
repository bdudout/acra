// ─── Zone d'édition d'un atelier : lecture seule réelle (BAL-KO-2, recette 2026-12-16) ───────────────
// Analyse SOUMISE ou APPROUVÉE, gelée, ou sans droit d'édition : tous les champs et boutons de la zone sont désactivés
// par le navigateur (`<fieldset disabled>`), au lieu de laisser saisir un texte qui ne sera jamais enregistré.
// Les onglets restent HORS de la zone pour permettre la consultation.
//
// FIN-KO-1 (rejeu final 2026-12-16) : les contrôles de NAVIGATION ou de CONSULTATION placés dans la zone (« Suite → »,
// choix du référentiel à lire à l'atelier 5) passent par `BoutonConsultation`. En lecture seule, il rend un
// `role="button"` focalisable (Entrée / Espace), que le `<fieldset disabled>` ne désactive pas (il ne touche que les
// contrôles de formulaire) ; en édition, il rend un `<button>` natif inchangé.
'use client'
import { createContext, useContext, type KeyboardEvent, type ReactNode } from 'react'

const ZoneEditionContext = createContext<{ editable: boolean }>({ editable: true })

export default function ZoneEdition({ editable, children }: { editable: boolean; children: ReactNode }) {
  return (
    <ZoneEditionContext.Provider value={{ editable }}>
      <fieldset disabled={!editable} aria-disabled={!editable || undefined} className="min-w-0 m-0 p-0 border-0 space-y-6">
        {children}
      </fieldset>
    </ZoneEditionContext.Provider>
  )
}

/** Bouton de navigation ou de consultation : reste utilisable dans une zone d'édition en lecture seule. */
export function BoutonConsultation({ onClick, className = '', children, title, ...aria }: {
  onClick: () => void
  className?: string
  children: ReactNode
  title?: string
  'aria-expanded'?: boolean
  'aria-controls'?: string
}) {
  const { editable } = useContext(ZoneEditionContext)
  if (editable) {
    return <button type="button" onClick={onClick} className={className} title={title} {...aria}>{children}</button>
  }
  const onKeyDown = (e: KeyboardEvent<HTMLSpanElement>) => {
    if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onClick() }
  }
  return (
    <span role="button" tabIndex={0} data-consultation="" onClick={onClick} onKeyDown={onKeyDown} title={title} {...aria}
      className={`${/\b(inline-)?(flex|block)\b/.test(className) ? '' : 'inline-block text-center '}cursor-pointer select-none ${className}`}>
      {children}
    </span>
  )
}
