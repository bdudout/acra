'use client'

// ─── Navigation verticale de page ───────────────────────────────────────────
// Affiche, sur les pages réellement longues, deux actions pour aller au début ou à la fin. Elles ne flottent que si la
// marge du cadre les accueille (≥ 1280 px) ; en dessous, elles sont dans le flux et ne recouvrent rien : « bas » en début
// de page (emplacement « debut »), « haut » en fin de page. Le calcul est client-only car il dépend de la hauteur rendue.

import { ArrowDown, ArrowUp } from 'lucide-react'
import { useEffect, useState } from 'react'

interface Props {
  group: string
  top: string
  bottom: string
  /** « debut » : lien vers le bas, dans le flux, sous 1280 px seulement. « fin » (défaut) : lien vers le haut, puis les deux boutons flottants. */
  emplacement?: 'debut' | 'fin'
}

/** Boutons haut/bas, masqués si la page fait moins d'1,5 écran. */
export default function PageScrollNavigation({ group, top, bottom, emplacement = 'fin' }: Props) {
  const [isLongPage, setIsLongPage] = useState(false)

  useEffect(() => {
    const update = () => {
      const height = Math.max(document.documentElement.scrollHeight, document.body.scrollHeight)
      setIsLongPage(height > window.innerHeight * 1.5)
    }
    update()
    window.addEventListener('resize', update)
    const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(update)
    observer?.observe(document.body)
    return () => {
      window.removeEventListener('resize', update)
      observer?.disconnect()
    }
  }, [])

  if (!isLongPage) return null

  const scrollTo = (position: 'top' | 'bottom') => {
    const behavior: ScrollBehavior = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth'
    const pageBottom = Math.max(document.documentElement.scrollHeight, document.body.scrollHeight)
    window.scrollTo({ top: position === 'top' ? 0 : pageBottom, behavior })
  }

  const bouton = 'inline-flex min-h-11 items-center justify-center gap-2 rounded-lg border border-gray-300 bg-white px-4 text-sm font-medium text-gray-700 transition-colors hover:bg-ebios-50 hover:text-ebios-700 focus-visible:ring-2 focus-visible:ring-ebios-500'
  const flottant = 'xl:size-10 xl:min-h-0 xl:rounded-full xl:px-0 xl:shadow-lg'

  if (emplacement === 'debut') {
    return (
      <div role="group" aria-label={group} className="mb-4 flex justify-end xl:hidden">
        <button type="button" onClick={() => scrollTo('bottom')} className={bouton}>
          <ArrowDown size={18} aria-hidden="true" />{bottom}
        </button>
      </div>
    )
  }

  return (
    <div role="group" aria-label={group} className="cadre flex justify-center pb-6 xl:fixed xl:bottom-5 xl:right-1 xl:z-40 xl:m-0 xl:w-auto xl:flex-col xl:gap-2 xl:pb-0">
      <button type="button" onClick={() => scrollTo('top')} aria-label={top} title={top} className={`${bouton} ${flottant}`}>
        <ArrowUp size={18} aria-hidden="true" /><span className="xl:hidden">{top}</span>
      </button>
      <button type="button" onClick={() => scrollTo('bottom')} aria-label={bottom} title={bottom} className={`${bouton} ${flottant} max-xl:hidden`}>
        <ArrowDown size={18} aria-hidden="true" />
      </button>
    </div>
  )
}
