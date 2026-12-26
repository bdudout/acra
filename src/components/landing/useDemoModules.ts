'use client'

// ─── État de la démonstration des modules ─────────────────────────────────────
// La boucle démarre seule, sauf si le visiteur a demandé moins d'animations. Un choix l'arrête jusqu'à la relance.

import { useCallback, useEffect, useRef, useState } from 'react'
import { LANDING_BOUCLE, LANDING_ORDRE_DEMO, LANDING_SECONDES_PAR_SCENE, type LandingModuleId } from '@/lib/landing-modules'

export function useDemoModules() {
  const [actif, setActif] = useState<LandingModuleId>(LANDING_ORDRE_DEMO[0])
  const [lecture, setLecture] = useState(false)
  const sceneRef = useRef<HTMLDivElement>(null)

  const figer = useCallback(() => setLecture(false), [])
  const choisir = useCallback((id: LandingModuleId) => { setLecture(false); setActif(id) }, [])
  const decaler = useCallback((pas: 1 | -1) => {
    setLecture(false)
    setActif(id => {
      const n = LANDING_ORDRE_DEMO.length
      return LANDING_ORDRE_DEMO[(LANDING_ORDRE_DEMO.indexOf(id) + pas + n) % n]
    })
  }, [])
  const relancer = useCallback(() => {
    const scene = Math.max(0, (LANDING_BOUCLE as readonly LandingModuleId[]).indexOf(actif))
    setActif(LANDING_BOUCLE[scene])
    setLecture(true)
  }, [actif])

  // Démarrage automatique et respect du réglage système, même modifié en cours de visite.
  useEffect(() => {
    const reduit = window.matchMedia?.('(prefers-reduced-motion: reduce)')
    if (!reduit?.matches) setLecture(true)
    const surChangement = (e: { matches: boolean }) => { if (e.matches) figer() }
    reduit?.addEventListener('change', surChangement)
    return () => reduit?.removeEventListener('change', surChangement)
  }, [figer])

  // Scène suivante, avec suspension hors écran ou onglet masqué (sans toucher au choix du visiteur).
  useEffect(() => {
    if (!lecture) return
    let visible = true
    let minuterie: ReturnType<typeof setTimeout> | undefined
    const programmer = () => {
      clearTimeout(minuterie)
      if (!visible || document.hidden) return
      minuterie = setTimeout(() => {
        setActif(id => LANDING_BOUCLE[((LANDING_BOUCLE as readonly LandingModuleId[]).indexOf(id) + 1) % LANDING_BOUCLE.length])
      }, LANDING_SECONDES_PAR_SCENE * 1000)
    }
    programmer()
    const observateur = 'IntersectionObserver' in window
      ? new IntersectionObserver(e => { visible = e[e.length - 1].isIntersecting; programmer() })
      : null
    if (sceneRef.current) observateur?.observe(sceneRef.current)
    document.addEventListener('visibilitychange', programmer)
    return () => {
      clearTimeout(minuterie)
      observateur?.disconnect()
      document.removeEventListener('visibilitychange', programmer)
    }
  }, [lecture, actif])

  return { actif, lecture, sceneRef, choisir, decaler, relancer, figer }
}

export type DemoModulesEtat = ReturnType<typeof useDemoModules>
