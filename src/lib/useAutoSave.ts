/**
 * useAutoSave — Hook d'auto-sauvegarde avec debounce
 *
 * Usage :
 *   const { status, lastSaved, saveNow } = useAutoSave(data, saveFn, { delay: 1500 })
 *
 * - Déclenche saveFn() après `delay` ms d'inactivité (debounce)
 * - Expose un statut : 'idle' | 'pending' | 'saving' | 'saved' | 'error'
 * - saveNow() force la sauvegarde immédiate (ex: avant navigation)
 * - Ne sauvegarde pas si data === null (initialisation)
 */

import { useCallback, useEffect, useRef, useState } from 'react'

/** Statut de la sauvegarde automatique : au repos, en attente, en cours, sauvegardé ou en erreur. */
export type AutoSaveStatus = 'idle' | 'pending' | 'saving' | 'saved' | 'error'

/** Options de useAutoSave (délai de debounce, activation…). */
export interface AutoSaveOptions<T = unknown> {
  /** Délai en ms avant déclenchement de la sauvegarde (default: 1500) */
  delay?: number
  /** Ne pas sauvegarder automatiquement — utile quand la donnée est en cours de chargement */
  disabled?: boolean
  /**
   * État initial « non saisi » (ex. pré-remplissage automatique d'une analyse neuve) : tant que l'utilisateur n'a
   * rien modifié, une donnée de même contenu devient la référence SANS être envoyée (recette 2026-12-16, §2.1).
   */
  reference?: T
}

/** Même contenu (comparaison structurelle sérialisée) ; à défaut de sérialisation, même référence. */
function memeContenu(a: unknown, b: unknown): boolean {
  if (Object.is(a, b)) return true
  try { return JSON.stringify(a) === JSON.stringify(b) } catch { return false }
}

/** Valeur retournée par useAutoSave : statut courant + éventuels contrôles (sauvegarde forcée…). */
export interface AutoSaveResult {
  status: AutoSaveStatus
  lastSaved: Date | null
  error: string | null
  /** Force la sauvegarde immédiate, retourne une promesse */
  saveNow: () => Promise<void>
}

/** Délais des nouvelles tentatives après un échec réessayable (puis toutes les 60 s). */
export const DELAIS_REPRISE_MS = [2_000, 5_000, 15_000, 30_000, 60_000]

/** Hook de sauvegarde automatique : appelle `saveFn` (débattue) quand `data` change ; expose l'état (idle/saving/saved/error). */
export function useAutoSave<T>(
  data: T,
  saveFn: (data: T, contexte?: { depart: true }) => Promise<void>,
  options: AutoSaveOptions<T> = {}
): AutoSaveResult {
  const { delay = 1500, disabled = false, reference } = options

  const [status, setStatus] = useState<AutoSaveStatus>('idle')
  const [lastSaved, setLastSaved] = useState<Date | null>(null)
  const [error, setError] = useState<string | null>(null)

  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const saveFnRef = useRef(saveFn)
  const dataRef = useRef(data)
  const isFirstRender = useRef(true)
  // Vrai tant qu'une modification est en attente de sauvegarde (debounce en cours).
  const pendingRef = useRef(false)
  // Dernière donnée connue (chargée, ou déjà planifiée) : un simple changement d'option (`disabled`, `delay`)
  // ne doit pas envoyer une donnée que l'utilisateur n'a pas modifiée (FIN-KO-2 : PUT après « Retirer la soumission »).
  const baseRef = useRef(data)
  // Vrai dès la première modification de l'utilisateur : la `reference` (état initial) ne s'applique plus.
  const dejaModifieRef = useRef(false)

  // Toujours garder la référence à jour pour éviter les stale closures
  saveFnRef.current = saveFn
  dataRef.current = data

  // Reprise automatique (intégrité, 16/10/2026) : un échec RÉESSAYABLE (réseau, serveur) est retenté
  // avec un délai croissant tant que la page est ouverte ; un conflit d'édition ne l'est jamais.
  const retryRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const tentativesRef = useRef(0)
  // Vrai tant que la dernière saisie n'est pas enregistrée (échec en cours de reprise).
  const nonEnregistreRef = useRef(false)

  const save = useCallback(async (valueToSave: T): Promise<void> => {
    pendingRef.current = false
    if (retryRef.current) { clearTimeout(retryRef.current); retryRef.current = null }
    setStatus('saving')
    setError(null)
    try {
      await saveFnRef.current(valueToSave)
      tentativesRef.current = 0
      nonEnregistreRef.current = false
      setStatus('saved')
      setLastSaved(new Date())
      // Revenir à idle après 3s pour ne pas afficher "sauvegardé" indéfiniment
      setTimeout(() => setStatus('idle'), 3000)
    } catch (err) {
      nonEnregistreRef.current = true
      setStatus('error')
      setError(err instanceof Error ? err.message : 'Erreur de sauvegarde')
      if ((err as { reessayable?: unknown })?.reessayable === true) {
        const d = DELAIS_REPRISE_MS[Math.min(tentativesRef.current, DELAIS_REPRISE_MS.length - 1)]
        tentativesRef.current++
        retryRef.current = setTimeout(() => { void save(dataRef.current) }, d)
      }
    }
  }, [])

  // Debounce automatique à chaque changement de data
  useEffect(() => {
    // Ne pas sauvegarder au premier rendu (données initiales chargées depuis la DB)
    if (isFirstRender.current) {
      isFirstRender.current = false
      return
    }
    // En lecture seule, la donnée affichée n'est pas une saisie : elle devient la référence.
    if (disabled) { if (!pendingRef.current) baseRef.current = data; return }
    // Donnée inchangée (même contenu) et rien en attente : rien à envoyer.
    if (!pendingRef.current && memeContenu(data, baseRef.current)) { baseRef.current = data; return }
    // État initial non saisi (pré-remplissage automatique) : nouvelle référence, aucun envoi.
    if (!pendingRef.current && !dejaModifieRef.current && reference !== undefined && memeContenu(data, reference)) { baseRef.current = data; return }
    baseRef.current = data
    dejaModifieRef.current = true

    if (timerRef.current) clearTimeout(timerRef.current)
    setStatus('pending')
    pendingRef.current = true

    timerRef.current = setTimeout(() => {
      save(dataRef.current)
    }, delay)

    return () => {
      if (timerRef.current) clearTimeout(timerRef.current)
    }
    // On veut se re-déclencher à chaque changement de `data`
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data, delay, disabled, save, reference])

  // Flush du dernier edit si une sauvegarde est en attente au moment où l'on quitte :
  // démontage (navigation SPA, clic Navbar) ou fermeture d'onglet (beforeunload/pagehide).
  // Évite la perte silencieuse de la dernière saisie pendant la fenêtre de debounce.
  useEffect(() => {
    // Saisie non enregistrée (échec en cours de reprise) : le navigateur demande confirmation avant de quitter.
    const avertir = (e: BeforeUnloadEvent) => { if (nonEnregistreRef.current) { e.preventDefault(); e.returnValue = '' } }
    window.addEventListener('beforeunload', avertir)
    // `depart` (fermeture d'onglet, KO-1 recette 2026-12-16) : la fonction de sauvegarde garde un brouillon
    // AVANT l'envoi et l'envoie en keepalive ; au démontage (navigation interne), la page reste vivante.
    const envoyerDernier = (depart: boolean) => {
      if (!pendingRef.current) return
      pendingRef.current = false
      if (timerRef.current) clearTimeout(timerRef.current)
      // Fire-and-forget : le composant peut être démonté → pas de setState ici,
      // on appelle directement la fonction de sauvegarde avec la dernière valeur.
      const p = depart ? saveFnRef.current(dataRef.current, { depart: true }) : saveFnRef.current(dataRef.current)
      void Promise.resolve(p).catch(() => undefined)
    }
    const flush = () => envoyerDernier(false)
    const auDepart = () => envoyerDernier(true)
    window.addEventListener('beforeunload', auDepart)
    window.addEventListener('pagehide', auDepart)
    return () => {
      window.removeEventListener('beforeunload', avertir)
      if (retryRef.current) clearTimeout(retryRef.current)
      window.removeEventListener('beforeunload', auDepart)
      window.removeEventListener('pagehide', auDepart)
      flush()
    }
  }, [])

  // saveNow : annule le debounce en cours et sauvegarde immédiatement
  const saveNow = useCallback(async () => {
    if (timerRef.current) clearTimeout(timerRef.current)
    await save(dataRef.current)
  }, [save])

  return { status, lastSaved, error, saveNow }
}
