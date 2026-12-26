'use client'

// ─── Volet de détail ──────────────────────────────────────────────────────────
// À monter seulement quand il est ouvert (comme FenetreModale). Panneau à droite sur grand écran, plein écran sur mobile.
// Focus piégé, Échap et retour du focus au déclencheur : useModalA11y. Pas de `transform` : il décalerait les menus `fixed`.
import { useId, type ReactNode } from 'react'
import { X } from 'lucide-react'
import { useModalA11y } from '@/lib/use-modal-a11y'
import { useTranslation } from '@/lib/i18n/context'

const LARGEUR = { normale: 'sm:max-w-md', large: 'sm:max-w-2xl' }

export default function VoletDetail({ titre, sousTitre, pied, largeur = 'normale', onClose, children }: {
  titre: ReactNode
  sousTitre?: ReactNode
  /** Actions du volet, toujours visibles en bas. */
  pied?: ReactNode
  largeur?: keyof typeof LARGEUR
  /** Même gestionnaire que le bouton Annuler s'il existe (Échap, voile et Fermer l'appellent). */
  onClose: () => void
  children: ReactNode
}) {
  const { t } = useTranslation()
  const { dialogProps } = useModalA11y({ onClose })
  const titreId = useId()
  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-black/40" onClick={onClose}>
      <div {...dialogProps} aria-labelledby={titreId} onClick={e => e.stopPropagation()}
        className={`flex h-dvh max-h-[100dvh] w-full flex-col bg-white shadow-xl ${LARGEUR[largeur]}`}>
        <div className="flex items-start gap-3 border-b border-gray-200 px-4 py-3 sm:px-6">
          <div className="min-w-0 grow">
            <h2 id={titreId} className="text-xl font-bold text-gray-900 wrap-break-word">{titre}</h2>
            {sousTitre && <div className="mt-0.5 text-sm text-gray-600">{sousTitre}</div>}
          </div>
          <button type="button" onClick={onClose} aria-label={t.close} className="inline-flex size-11 shrink-0 items-center justify-center rounded-lg text-gray-700 hover:bg-gray-100">
            <X size={20} aria-hidden="true" />
          </button>
        </div>
        <div className="min-h-0 grow overflow-y-auto px-4 py-4 sm:px-6">{children}</div>
        {pied && <div className="flex flex-wrap justify-end gap-2 border-t border-gray-200 px-4 py-3 sm:px-6">{pied}</div>}
      </div>
    </div>
  )
}
