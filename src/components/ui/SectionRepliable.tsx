'use client'

// ─── Section repliable qui ne perd rien ───────────────────────────────────────
// Le contenu reste MONTÉ au repli (saisies conservées, champs envoyés avec le formulaire). La section s'ouvre d'elle-même
// quand une erreur y apparaît (validation native, aria-invalid, alerte, prop `erreur`) ou quand l'ancre visée est dedans.
// La personne peut ensuite la replier : seule une NOUVELLE erreur la rouvre.

import { useCallback, useEffect, useId, useRef, useState, type ReactNode } from 'react'
import { flushSync } from 'react-dom'
import { ChevronDown } from 'lucide-react'

const ERREUR = '[aria-invalid="true"], [role="alert"]:not(:empty)'

export default function SectionRepliable({ titre, resume, id, erreur = false, ouvertParDefaut = false, niveau = 2, onBascule, className = '', children }: {
  titre: ReactNode
  /** Résumé affiché à côté du titre, replié ou non (« 3 réglages », « Aucun »). */
  resume?: ReactNode
  /** Ancre de la section : `#id` l'ouvre. */
  id?: string
  erreur?: boolean
  ouvertParDefaut?: boolean
  niveau?: 2 | 3 | 4
  onBascule?: (ouvert: boolean) => void
  className?: string
  children: ReactNode
}) {
  const [ouvert, setOuvert] = useState(ouvertParDefaut || erreur)
  const [erreurVue, setErreurVue] = useState(erreur)
  if (erreur !== erreurVue) { setErreurVue(erreur); if (erreur) setOuvert(true) }
  const uid = useId()
  const racineRef = useRef<HTMLElement>(null)
  const contenuRef = useRef<HTMLDivElement>(null)

  // Ouvre si l'ancre désigne la section ou un élément de son contenu, puis amène la cible à l'écran.
  const ouvrirPourAncre = useCallback((hash: string) => {
    let ancre = hash.replace(/^#/, '')
    try { ancre = decodeURIComponent(ancre) } catch { /* ancre mal encodée : prise telle quelle */ }
    const cible = ancre ? document.getElementById(ancre) : null
    if (!cible || !racineRef.current?.contains(cible)) return
    setOuvert(true)
    requestAnimationFrame(() => cible.scrollIntoView?.({ block: 'start' }))
  }, [])

  useEffect(() => {
    ouvrirPourAncre(window.location.hash)
    const surHash = () => ouvrirPourAncre(window.location.hash)
    // Un lien interne de Next (pushState) ou un second clic sur la même ancre n'émet pas « hashchange ».
    const surClic = (e: MouseEvent) => {
      const lien = e.target instanceof Element ? e.target.closest<HTMLAnchorElement>('a[href*="#"]') : null
      if (lien && lien.pathname === window.location.pathname) ouvrirPourAncre(lien.hash)
    }
    window.addEventListener('hashchange', surHash)
    document.addEventListener('click', surClic)
    return () => { window.removeEventListener('hashchange', surHash); document.removeEventListener('click', surClic) }
  }, [ouvrirPourAncre])

  useEffect(() => {
    const contenu = contenuRef.current
    if (!contenu) return
    // Synchrone : le navigateur ne peut placer le focus sur le champ refusé que s'il est déjà visible.
    const surInvalide = () => flushSync(() => setOuvert(true))
    contenu.addEventListener('invalid', surInvalide, true)
    let enErreur = false
    const verifier = () => {
      const present = contenu.querySelector(ERREUR) !== null
      if (present && !enErreur) setOuvert(true)
      enErreur = present
    }
    verifier()
    const observateur = new MutationObserver(verifier)
    observateur.observe(contenu, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ['aria-invalid', 'role'] })
    return () => { contenu.removeEventListener('invalid', surInvalide, true); observateur.disconnect() }
  }, [])

  const Titre = `h${niveau}` as 'h2' | 'h3' | 'h4'
  return (
    <section ref={racineRef} id={id} className={`card scroll-mt-28 ${className}`}>
      <div className="flex flex-wrap items-center gap-x-3 pr-4 sm:flex-nowrap">
        <Titre className="min-w-0 grow">
          <button type="button" aria-expanded={ouvert} aria-controls={`${uid}-contenu`}
            onClick={() => { setOuvert(!ouvert); onBascule?.(!ouvert) }}
            className={`flex min-h-11 w-full items-center gap-2 px-4 py-2.5 text-left font-semibold text-gray-900 ${niveau === 2 ? 'text-xl' : 'text-base'}`}>
            <ChevronDown size={18} aria-hidden="true" className={`shrink-0 text-gray-600 transition-transform motion-reduce:transition-none ${ouvert ? '' : '-rotate-90'}`} />
            <span className="min-w-0 wrap-break-word">{titre}</span>
          </button>
        </Titre>
        {resume && <div className="pb-2.5 pl-10 text-sm text-gray-600 sm:max-w-[50%] sm:shrink-0 sm:pb-0 sm:pl-0 sm:text-right">{resume}</div>}
      </div>
      <div id={`${uid}-contenu`} ref={contenuRef} hidden={!ouvert} className="border-t border-gray-200 p-4">{children}</div>
    </section>
  )
}
