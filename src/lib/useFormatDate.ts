// ─── Dates dans un composant client rendu côté serveur (KO-13, recette 2026-12-16) ──────────────────────
// Le serveur ne connaît pas le fuseau du navigateur : une date formatée au rendu serveur (UTC) et à l'hydratation
// (Europe/Paris…) peut différer autour de minuit → erreur React #418. Le rendu serveur et le premier rendu
// d'hydratation formatent en UTC (identiques) ; React refait ensuite le rendu dans le fuseau du navigateur.
import { useCallback, useSyncExternalStore } from 'react'
import { formatDate } from '@/lib/format'

const aucunAbonnement = () => () => {}

/** Vrai une fois l'hydratation terminée (faux au rendu serveur et au premier rendu d'hydratation). */
export function useApresHydratation(): boolean {
  return useSyncExternalStore(aucunAbonnement, () => true, () => false)
}

/** Formateur de date courte sans écart d'hydratation : UTC avant hydratation, fuseau du navigateur ensuite. */
export function useFormatDate(locale?: string): (date: Date | string | number) => string {
  const hydrate = useApresHydratation()
  return useCallback((date: Date | string | number) => formatDate(date, locale, hydrate ? undefined : 'UTC'), [locale, hydrate])
}
