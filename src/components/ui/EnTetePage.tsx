// ─── En-tête de page ──────────────────────────────────────────────────────────
// Titre (32 à 38 px), sous-titre et actions alignées à droite du cadre ; elles passent dessous dès que la place manque.
// Sans état : utilisable dans un composant serveur comme client. À placer dans un conteneur `cadre`.
import type { ReactNode } from 'react'
import Illustration, { type IllustrationId } from '@/components/ui/Illustration'

export default function EnTetePage({ titre, sousTitre, actions, avant, illustration, className = '' }: {
  titre: ReactNode
  sousTitre?: ReactNode
  /** Boutons et menus ; l'appelant n'y met que ce que le rôle permet. */
  actions?: ReactNode
  /** Au-dessus du titre : lien de retour, fil d'Ariane. */
  avant?: ReactNode
  /** Petite illustration décorative, à partir de 1 024 px. */
  illustration?: IllustrationId
  className?: string
}) {
  return (
    <header className={`mb-6 flex flex-col gap-4 sm:flex-row sm:flex-wrap sm:items-start sm:justify-between lg:flex-nowrap ${className}`}>
      <div className="min-w-0">
        {avant && <div className="mb-2 text-sm text-gray-600">{avant}</div>}
        <h1 className="text-[clamp(2rem,1.5rem+1.4vw,2.375rem)] font-bold leading-tight tracking-tight text-gray-900 wrap-break-word">{titre}</h1>
        {sousTitre && <div className="mt-1 text-base text-gray-600">{sousTitre}</div>}
      </div>
      {illustration && <Illustration id={illustration} className="h-[84px] w-28 shrink-0 max-lg:hidden!" />}
      {actions && <div data-actions="" className="flex flex-wrap items-center gap-2 lg:shrink-0 lg:justify-end">{actions}</div>}
    </header>
  )
}
