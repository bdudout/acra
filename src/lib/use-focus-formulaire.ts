// ─── Focus d'un formulaire affiché dans la page ───────────────────────────────
// Registres longs : « Modifier » en bas de liste ouvre un formulaire placé plus haut. Le focus va à son premier champ (qui
// défile à l'écran), puis revient au bouton d'origine à la fermeture. `cle` : objet en cours d'édition, null si fermé.
import { useEffect, useRef } from 'react'

export function useFocusFormulaire<T extends HTMLElement>(cle: string | null) {
  const ref = useRef<T>(null)
  const origine = useRef<HTMLElement | null>(null)
  useEffect(() => {
    if (cle !== null) {
      const actif = document.activeElement
      if (actif instanceof HTMLElement && actif !== document.body && !ref.current?.contains(actif)) origine.current = actif
      ref.current?.querySelector<HTMLElement>('input, select, textarea')?.focus()
      return
    }
    if (origine.current?.isConnected) origine.current.focus()
    origine.current = null
  }, [cle])
  return ref
}
