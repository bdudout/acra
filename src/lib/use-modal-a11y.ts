'use client'

// ─── Comportement accessible commun des boîtes de dialogue (audit UX 2026-12-15, B2) ─────────────────
// Extrait de ConfirmDialog (référence) pour toutes les boîtes `role="dialog"` :
// - modale : aria-modal, focus initial dans la boîte, Tab / Maj+Tab bouclent (WCAG 2.1.2, 2.4.3),
//   Échap ferme la boîte du DESSUS seulement (pile), focus rendu au déclencheur à la fermeture ;
// - non modale (panneau en ligne, sans voile) : pas d'aria-modal ni de piège (le reste de la page reste
//   utilisable), focus initial dans le panneau, Échap le ferme quand le focus y est, focus rendu au déclencheur.
// `onClose` doit être le MÊME gestionnaire que le bouton Annuler / Fermer de la boîte : Échap ne contourne
// donc aucune protection de saisie existante. Le clic sur le voile reste géré par le composant.

import { useEffect, useRef, type RefObject } from 'react'

const FOCUSABLE = [
  'a[href]', 'area[href]', 'button:not([disabled])', 'input:not([disabled]):not([type="hidden"])',
  'select:not([disabled])', 'textarea:not([disabled])', 'iframe', 'summary',
  '[contenteditable="true"]', '[tabindex]:not([tabindex="-1"])',
].join(',')

/** Éléments atteignables au clavier dans `root`, dans l'ordre du document. */
export function focusablesIn(root: HTMLElement): HTMLElement[] {
  return [...root.querySelectorAll<HTMLElement>(FOCUSABLE)]
    .filter(el => el.tabIndex !== -1 && !el.closest('[hidden], [inert]'))
}

/** Pile des boîtes modales ouvertes : seule celle du dessus réagit à Échap et à Tab. */
const pile: object[] = []

export interface ModalA11yOptions {
  /** Fermeture : même gestionnaire que le bouton Annuler / Fermer. */
  onClose: () => void
  /** Faux = boîte rendue mais inactive (rare) ; par défaut vrai. */
  active?: boolean
  /** Vrai (défaut) = boîte modale avec voile ; faux = panneau en ligne. */
  modal?: boolean
  /** Élément qui reçoit le focus à l'ouverture ; par défaut le premier élément actif. */
  initialFocus?: RefObject<HTMLElement | null>
}

export function useModalA11y<T extends HTMLElement = HTMLDivElement>({ onClose, active = true, modal = true, initialFocus }: ModalA11yOptions) {
  const ref = useRef<T>(null)
  const onCloseRef = useRef(onClose)
  const initialRef = useRef(initialFocus)
  useEffect(() => { onCloseRef.current = onClose; initialRef.current = initialFocus })

  useEffect(() => {
    const root = ref.current
    if (!active || !root) return
    const declencheur = document.activeElement instanceof HTMLElement && document.activeElement !== document.body ? document.activeElement : null
    const jeton = {}
    if (modal) pile.push(jeton)

    // Focus initial (sauf si un élément de la boîte l'a déjà, ex. autoFocus).
    if (!root.contains(document.activeElement)) {
      const cible = initialRef.current?.current ?? focusablesIn(root)[0]
      if (cible) cible.focus()
      else { if (!root.hasAttribute('tabindex')) root.setAttribute('tabindex', '-1'); root.focus() }
    }

    function onDocKey(e: KeyboardEvent) {
      if (!root || pile[pile.length - 1] !== jeton) return
      if (e.key === 'Escape') {
        if (e.defaultPrevented) return
        e.preventDefault(); onCloseRef.current()
        return
      }
      if (e.key !== 'Tab') return
      const els = focusablesIn(root)
      const actif = document.activeElement
      if (els.length === 0) { e.preventDefault(); root.focus(); return }
      const premier = els[0], dernier = els[els.length - 1]
      if (!root.contains(actif)) { e.preventDefault(); (e.shiftKey ? dernier : premier).focus(); return }
      if (e.shiftKey && (actif === premier || actif === root)) { e.preventDefault(); dernier.focus() }
      else if (!e.shiftKey && actif === dernier) { e.preventDefault(); premier.focus() }
    }
    function onPanelKey(e: KeyboardEvent) {
      if (e.key !== 'Escape' || e.defaultPrevented) return
      // Une boîte imbriquée dans le panneau gère sa propre touche Échap.
      if (e.target instanceof Element && e.target.closest('[role="dialog"]') !== root) return
      e.preventDefault(); onCloseRef.current()
    }

    if (modal) document.addEventListener('keydown', onDocKey)
    else root.addEventListener('keydown', onPanelKey)
    return () => {
      if (modal) {
        document.removeEventListener('keydown', onDocKey)
        const i = pile.indexOf(jeton)
        if (i >= 0) pile.splice(i, 1)
      } else root.removeEventListener('keydown', onPanelKey)
      // Focus rendu au déclencheur s'il était dans la boîte (ou perdu avec elle), jamais volé ailleurs.
      const actif = document.activeElement
      if (declencheur?.isConnected && (!actif || actif === document.body || root.contains(actif))) declencheur.focus()
    }
  }, [active, modal])

  const dialogProps = {
    ref,
    role: 'dialog' as const,
    ...(modal ? { 'aria-modal': 'true' as const } : {}),
  }
  return { ref, dialogProps }
}
