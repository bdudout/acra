'use client'

// ─── Fenêtre modale commune (voile + panneau) ────────────────────────────────
// À monter seulement quand la fenêtre est ouverte. Focus piégé, Échap, focus rendu au déclencheur : hook
// useModalA11y. Clic sur le voile = fermeture. Hauteur bornée à l'écran, contenu défilant.
import type { ReactNode } from 'react'
import { useModalA11y } from '@/lib/use-modal-a11y'

export default function FenetreModale({ titre, onClose, className = '', children }: {
  /** Nom accessible de la boîte. */
  titre: string
  onClose: () => void
  /** Largeur, marges et disposition du panneau. */
  className?: string
  children: ReactNode
}) {
  const { dialogProps } = useModalA11y({ onClose })
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4" onClick={onClose}>
      <div {...dialogProps} aria-label={titre} onClick={e => e.stopPropagation()}
        className={`bg-white dark:bg-gray-800 rounded-xl shadow-xl w-full max-h-[calc(100dvh-2rem)] overflow-y-auto ${className}`}>
        {children}
      </div>
    </div>
  )
}
