// ─── Zone d'édition d'un atelier : lecture seule réelle (BAL-KO-2, recette 2026-12-16) ───────────────
// Analyse SOUMISE ou APPROUVÉE, gelée, ou sans droit d'édition : tous les champs et boutons de la zone sont désactivés
// par le navigateur (`<fieldset disabled>`), au lieu de laisser saisir un texte qui ne sera jamais enregistré.
// Les onglets restent HORS de la zone pour permettre la consultation.
import type { ReactNode } from 'react'

export default function ZoneEdition({ editable, children }: { editable: boolean; children: ReactNode }) {
  return (
    <fieldset disabled={!editable} aria-disabled={!editable || undefined} className="min-w-0 m-0 p-0 border-0 space-y-6">
      {children}
    </fieldset>
  )
}
