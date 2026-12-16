'use client'

// ─── Lien d'évitement (RGAA 12.6, WCAG 2.4.1) ────────────────────────────────
// Posé une fois dans le layout racine. Cible `#main-content` ; si une page n'a pas
// (encore) cet id, repli sur le premier <main>, puis sur le premier <h1>. La cible
// reçoit tabIndex=-1 pour pouvoir prendre le focus clavier (recette 2026-12-16, E-K8).

import type { MouseEvent } from 'react'
import { useTranslation } from '@/lib/i18n/context'

export function cibleContenuPrincipal(doc: Document = document): HTMLElement | null {
  return doc.getElementById('main-content') ?? doc.querySelector('main') ?? doc.querySelector('h1')
}

export default function SkipLink() {
  const { t } = useTranslation()

  function onClick(e: MouseEvent<HTMLAnchorElement>) {
    const cible = cibleContenuPrincipal()
    if (!cible) return
    e.preventDefault()
    if (!cible.hasAttribute('tabindex')) cible.setAttribute('tabindex', '-1')
    cible.focus()
    cible.scrollIntoView?.({ block: 'start' })
  }

  return (
    <a href="#main-content" className="skip-link" onClick={onClick}>
      {t.a11y.skipLink}
    </a>
  )
}
