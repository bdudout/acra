'use client'

// ─── Illustration de l'accueil, chargée à son entrée à l'écran ────────────────
// L'animation du SVG démarre à l'affichage : l'image n'est donc montée que lorsqu'elle devient visible.
// Sans JavaScript, l'image s'affiche directement.
/* eslint-disable @next/next/no-img-element -- SVG statiques : next/image n'apporte rien */

import { useEffect, useRef, useState } from 'react'

export default function IllustrationAuDefilement({ nom, largeur, hauteur, delai = 0, className = '' }: {
  nom: string; largeur: number; hauteur: number
  /** Millisecondes : les dessins d'une même rangée se suivent. */
  delai?: number
  className?: string
}) {
  const ref = useRef<HTMLSpanElement>(null)
  const [visible, setVisible] = useState(false)
  useEffect(() => {
    if (!ref.current || !('IntersectionObserver' in window)) { setVisible(true); return }
    let minuterie: ReturnType<typeof setTimeout> | undefined
    const o = new IntersectionObserver(e => {
      if (!e.some(x => x.isIntersecting)) return
      o.disconnect()
      minuterie = setTimeout(() => setVisible(true), delai)
    }, { threshold: 0.35 })
    o.observe(ref.current)
    return () => { o.disconnect(); clearTimeout(minuterie) }
  }, [delai])
  const image = <img src={`/illustrations/${nom}.svg`} alt="" width={largeur} height={hauteur} className="block size-full" />
  return (
    <span ref={ref} aria-hidden="true" data-illustration={nom} className={`block shrink-0 ${className}`} style={{ width: largeur, aspectRatio: `${largeur} / ${hauteur}` }}>
      {visible ? image : <noscript>{image}</noscript>}
    </span>
  )
}
