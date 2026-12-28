'use client'

// ─── Illustration du site public, chargée à son entrée à l'écran ────────────────
// L'animation du SVG démarre à l'affichage : l'image n'est donc montée que lorsqu'elle devient visible.
// Sans JavaScript, l'image s'affiche directement.
/* eslint-disable @next/next/no-img-element -- SVG statiques : next/image n'apporte rien */

import { useEffect, useRef, useState } from 'react'

export default function IllustrationAuDefilement({ nom, largeur, hauteur, delai = 0, deuxThemes = false, className = '' }: {
  nom: string
  /** Taille fixe en pixels ; sans elle, `className` donne la largeur et les proportions. */
  largeur?: number; hauteur?: number
  /** Suit le thème : `{nom}.svg` en clair, `{nom}-sombre.svg` en sombre. */
  deuxThemes?: boolean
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
  // Une version masquée n'est pas téléchargée (lazy).
  const img = (fichier: string, affichage: string) => <img src={`/illustrations/${fichier}.svg`} alt="" loading={deuxThemes ? 'lazy' : undefined} width={largeur} height={hauteur} className={`size-full ${affichage}`} />
  const image = deuxThemes ? <>{img(nom, 'block dark:hidden')}{img(`${nom}-sombre`, 'hidden dark:block')}</> : img(nom, 'block')
  return (
    <span ref={ref} aria-hidden="true" data-illustration={nom} className={`block shrink-0 ${className}`} style={largeur && hauteur ? { width: largeur, aspectRatio: `${largeur} / ${hauteur}` } : undefined}>
      {visible ? image : <noscript>{image}</noscript>}
    </span>
  )
}
