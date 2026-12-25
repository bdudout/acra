'use client'

// ─── Menu déroulant flottant ──────────────────────────────────────────────────
// useDropdownMenu (clavier, focus, clic extérieur) + placement `fixed` dans l'écran (lib/position-menu). Le menu se ferme au
// défilement de la page et au redimensionnement plutôt que de suivre son déclencheur. Partagé par MenuActions et la Navbar.

import { useEffect, useLayoutEffect, useRef } from 'react'
import { useDropdownMenu } from '@/components/useDropdownMenu'
import { positionMenu, type AlignementMenu } from '@/lib/position-menu'

export function useMenuFlottant(alignement: AlignementMenu = 'fin') {
  const menu = useDropdownMenu()
  const { open, close, rootRef } = menu
  const menuRef = useRef<HTMLDivElement>(null)

  useLayoutEffect(() => {
    const boite = menuRef.current, racine = rootRef.current
    if (!open || !boite || !racine) return
    boite.style.maxHeight = ''
    const { width, height } = boite.getBoundingClientRect()
    const p = positionMenu(racine.getBoundingClientRect(), { width, height }, { width: document.documentElement.clientWidth, height: window.innerHeight }, alignement)
    boite.style.top = `${Math.round(p.top)}px`
    boite.style.left = `${Math.round(p.left)}px`
    if (p.maxHeight > 0) boite.style.maxHeight = `${Math.round(p.maxHeight)}px`
  }, [open, alignement, rootRef])

  useEffect(() => {
    if (!open) return
    const auDefilement = (e: Event) => { if (!(e.target instanceof Node && menuRef.current?.contains(e.target))) close(false) }
    const auRedimensionnement = () => close(false)
    window.addEventListener('scroll', auDefilement, true)
    window.addEventListener('resize', auRedimensionnement)
    return () => { window.removeEventListener('scroll', auDefilement, true); window.removeEventListener('resize', auRedimensionnement) }
  }, [open, close])

  return { ...menu, menuRef }
}
