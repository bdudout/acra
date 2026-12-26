'use client'

// ─── Menu d'actions (« Exporter », « Plus d'actions », ⋯) ─────────────────────
// Le menu ne décide d'aucun droit : il rend exactement ce que l'appelant fournit, et rien s'il n'y a rien (une entrée
// conditionnelle s'écrit `droit && { … }`). `children` accueille des boutons ou liens existants (exports…) qui gardent leur
// logique ; ils deviennent des éléments de menu et restent montés à la fermeture, pour ne pas interrompre un export en cours.
// Une boîte de dialogue ne se place pas dans `children` (elle serait masquée avec le menu) : l'ouvrir depuis `onSelect`.

import { Children, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import Link from 'next/link'
import { ChevronDown, Ellipsis, type LucideIcon } from 'lucide-react'
import { useMenuFlottant } from '@/components/useMenuFlottant'
import type { AlignementMenu } from '@/lib/position-menu'

interface ActionCommune {
  /** Libellé entier, jamais tronqué. */
  libelle: string
  description?: string
  Icone?: LucideIcon
  /** Action destructrice : placée en bas, après un séparateur. */
  danger?: boolean
  disabled?: boolean
}
export type ActionMenu = ActionCommune & (
  | { onSelect: () => void; href?: undefined; download?: undefined }
  | { href: string; download?: boolean | string; onSelect?: undefined }
  | { disabled: true; href?: undefined; download?: undefined; onSelect?: undefined }
)

const BOUTON = {
  secondaire: 'btn-secondary inline-flex items-center justify-center gap-2 text-sm',
  primaire: 'btn-primary inline-flex items-center justify-center gap-2 text-sm',
  icone: 'inline-flex size-9 items-center justify-center rounded-lg text-gray-700 hover:bg-gray-100 pointer-coarse:size-11',
}

export default function MenuActions({ libelle, actions = [], children, variante = 'secondaire', Icone, alignement = 'fin', className = '' }: {
  /** Nom du menu : texte du bouton, ou aria-label avec la variante « icone » (nommer l'objet concerné). */
  libelle: string
  actions?: (ActionMenu | false | null | undefined)[]
  children?: ReactNode
  variante?: keyof typeof BOUTON
  Icone?: LucideIcon
  alignement?: AlignementMenu
  className?: string
}) {
  const { open, close, rootRef, menuRef, triggerProps, menuProps } = useMenuFlottant(alignement)
  const libresRef = useRef<HTMLDivElement>(null)
  // Contenu monté à la première ouverture, puis conservé (masqué) à la fermeture.
  const [dejaOuvert, setDejaOuvert] = useState(false)
  if (open && !dejaOuvert) setDejaOuvert(true)

  // Les boutons et liens fournis par l'appelant rejoignent la navigation au clavier du menu.
  useLayoutEffect(() => {
    if (!open) return
    libresRef.current?.querySelectorAll('a[href]:not([role]), button:not([role])').forEach(el => el.setAttribute('role', 'menuitem'))
  })

  const fournies = actions.filter((a): a is ActionMenu => !!a)
  const libres = Children.toArray(children)
  if (fournies.length === 0 && libres.length === 0) return null

  const element = (a: ActionMenu, i: number) => {
    const classe = `menu-element ${a.danger ? 'text-red-700' : 'text-gray-700'}`
    const contenu = <>
      {a.Icone && <a.Icone size={16} className="mt-0.5 shrink-0" aria-hidden="true" />}
      <span className="min-w-0"><span className="block">{a.libelle}</span>{a.description && <span className="block text-xs text-gray-600">{a.description}</span>}</span>
    </>
    const cle = `${i}:${a.libelle}`
    if (a.disabled) return <div key={cle} role="menuitem" aria-disabled="true" className={`${classe} opacity-70`}>{contenu}</div>
    if (a.href !== undefined) {
      const props = { role: 'menuitem', className: classe, onClick: () => close(true) }
      // Un téléchargement ou une route d'API ne passe pas par la navigation interne.
      return a.download || a.href.startsWith('/api/')
        ? <a key={cle} href={a.href} download={a.download} {...props}>{contenu}</a>
        : <Link key={cle} href={a.href} {...props}>{contenu}</Link>
    }
    // Focus rendu AVANT l'action : une boîte de dialogue ouverte par l'action le rendra au bouton à sa fermeture.
    return <button key={cle} type="button" role="menuitem" className={classe} onClick={() => { close(true); a.onSelect?.() }}>{contenu}</button>
  }
  const courantes = fournies.filter(a => !a.danger)
  const dangers = fournies.filter(a => a.danger)
  const Pictogramme = Icone ?? (variante === 'icone' ? Ellipsis : null)

  return (
    <div className={`relative inline-block ${className}`} ref={rootRef}>
      <button type="button" className={BOUTON[variante]} aria-label={variante === 'icone' ? libelle : undefined} title={variante === 'icone' ? libelle : undefined} {...triggerProps}>
        {Pictogramme && <Pictogramme size={variante === 'icone' ? 18 : 16} aria-hidden="true" />}
        {variante !== 'icone' && <>{libelle} <ChevronDown size={14} aria-hidden="true" /></>}
      </button>
      {(open || dejaOuvert) && (
        <div {...menuProps} ref={menuRef} hidden={!open} className="menu-flottant">
          {courantes.map(element)}
          {libres.length > 0 && (
            <div ref={libresRef} role="none" className="menu-libre"
              onClickCapture={e => { if (e.target instanceof Element && e.target.closest('[role="menuitem"]')) close(true) }}>
              {libres}
            </div>
          )}
          {dangers.length > 0 && (courantes.length > 0 || libres.length > 0) && <hr className="my-1 border-gray-200" />}
          {dangers.map(element)}
        </div>
      )}
    </div>
  )
}
