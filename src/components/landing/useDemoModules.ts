'use client'

// ─── État de la démonstration des modules ─────────────────────────────────────
// La boucle vidéo démarre seule, sauf animations réduites ou économie de données : rien d'autre que
// l'image de la première scène n'est alors chargé. Un choix du visiteur arrête la boucle jusqu'à la relance.

import { useCallback, useEffect, useRef, useState } from 'react'
import { LANDING_BOUCLE, LANDING_ORDRE_DEMO, LANDING_SECONDES_PAR_SCENE, type LandingModuleId } from '@/lib/landing-modules'

export function useDemoModules() {
  const [actif, setActif] = useState<LandingModuleId>(LANDING_ORDRE_DEMO[0])
  const [lecture, setLecture] = useState(false)
  const videoRef = useRef<HTMLVideoElement>(null)
  const depart = useRef(0)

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
    depart.current = scene * LANDING_SECONDES_PAR_SCENE
    setActif(LANDING_BOUCLE[scene])
    setLecture(true)
  }, [actif])

  // Démarrage automatique et respect du réglage système, même modifié en cours de visite.
  useEffect(() => {
    const reduit = window.matchMedia?.('(prefers-reduced-motion: reduce)')
    const economie = (navigator as Navigator & { connection?: { saveData?: boolean } }).connection?.saveData
    if (!reduit?.matches && !economie) setLecture(true)
    const surChangement = (e: { matches: boolean }) => { if (e.matches) figer() }
    reduit?.addEventListener('change', surChangement)
    return () => reduit?.removeEventListener('change', surChangement)
  }, [figer])

  // Lecture, avec suspension hors écran ou onglet masqué (sans toucher au choix du visiteur).
  useEffect(() => {
    const v = videoRef.current
    if (!lecture || !v) return
    let visible = true
    let monte = true
    const lancer = () => {
      v.play()?.catch((e: unknown) => { if (monte && (e as Error)?.name !== 'AbortError') figer() })
    }
    const synchroniser = () => { if (!monte) return; if (document.hidden || !visible) v.pause(); else lancer() }
    v.currentTime = depart.current
    lancer()
    const observateur = 'IntersectionObserver' in window
      ? new IntersectionObserver(e => { visible = e[e.length - 1].isIntersecting; synchroniser() })
      : null
    observateur?.observe(v)
    document.addEventListener('visibilitychange', synchroniser)
    return () => {
      monte = false
      observateur?.disconnect()
      document.removeEventListener('visibilitychange', synchroniser)
      v.pause()
    }
  }, [lecture, figer])

  const surTemps = useCallback(() => {
    const scene = Math.floor((videoRef.current?.currentTime ?? 0) / LANDING_SECONDES_PAR_SCENE)
    setActif(LANDING_BOUCLE[Math.min(scene, LANDING_BOUCLE.length - 1)])
  }, [])

  return { actif, lecture, videoRef, choisir, decaler, relancer, figer, surTemps }
}

export type DemoModulesEtat = ReturnType<typeof useDemoModules>
