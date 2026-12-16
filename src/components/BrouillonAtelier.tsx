'use client'
// Bandeau de récupération d'une saisie d'atelier non enregistrée (intégrité, 16/10/2026) : la saisie gardée
// dans le navigateur (lib/atelier-save) peut être renvoyée avec SA révision d'origine (un conflit est signalé,
// jamais écrasé), téléchargée, ou ignorée. Après un conflit (#298), « Remplacer par ma saisie » (confirmé) écrase la
// version enregistrée ; le fichier téléchargé porte l'analyse et l'atelier (réimport depuis la liste). i18n ×5.
import { useEffect, useRef, useState } from 'react'
import { useTranslation } from '@/lib/i18n/context'
import { effacerBrouillon, fichierBrouillon, garderBrouillon, lireBrouillon, reconcilierBrouillon, renvoyerBrouillon, type BrouillonAtelier as Brouillon } from '@/lib/atelier-save'

/** Délai avant de recharger une page rendue avant l'enregistrement de la dernière saisie (laisse le keepalive aboutir). */
const DELAI_RECHARGE_MS = 800

interface Props {
  analyseId: string
  num: number
  /** Données de l'atelier telles que chargées. */
  actuel?: unknown
  /** Révision de l'atelier telle que chargée (BAL-KO-1). */
  revision?: number
  /** Tests : remplace `window.location.reload`. */
  onRecharger?: () => void
  delaiRechargeMs?: number
}

/** `actuel` / `revision` : atelier tel que rendu par le serveur ; la réconciliation (lib/atelier-save) efface un brouillon
 *  déjà enregistré (KO-1), recharge une fois une page rendue avant l'enregistrement de la saisie (BAL-KO-1, évite le 409),
 *  sinon affiche le bandeau de reprise. */
export default function BrouillonAtelier({ analyseId, num, actuel, revision, onRecharger, delaiRechargeMs = DELAI_RECHARGE_MS }: Props) {
  const { t, locale } = useTranslation()
  const b = t.brouillonAtelier
  const [brouillon, setBrouillon] = useState<Brouillon | null>(null)
  const [synchro, setSynchro] = useState(false)
  const [message, setMessage] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [conflit, setConflit] = useState(false)
  const chargees = useRef({ actuel, revision })
  const recharger = useRef(onRecharger)
  useEffect(() => {
    const lu = lireBrouillon(analyseId, num)
    const issue = reconcilierBrouillon(lu, chargees.current.actuel, chargees.current.revision)
    if (issue === 'effacer') { effacerBrouillon(analyseId, num); setBrouillon(null); return }
    if (issue === 'recharger' && lu) {
      // Marqué AVANT le rechargement : au plus un rechargement, ensuite le bandeau de reprise.
      garderBrouillon(analyseId, num, { ...lu, recharge: true })
      setSynchro(true)
      const id = setTimeout(() => { (recharger.current ?? (() => window.location.reload()))() }, delaiRechargeMs)
      return () => clearTimeout(id)
    }
    setBrouillon(lu)
  }, [analyseId, num, delaiRechargeMs])
  if (synchro) return <p role="status" className="text-xs text-amber-800 dark:text-amber-200">{b.synchronisation}</p>
  if (!brouillon) return null

  async function renvoyer(forcer = false) {
    if (forcer && !window.confirm(b.confirmerRemplacer)) return
    setBusy(true)
    const r = await renvoyerBrouillon(analyseId, num, { forcer })
    setBusy(false)
    if (r === 'ok' || r === 'absent') { setMessage(b.renvoye); setConflit(false); setTimeout(() => window.location.reload(), 800); return }
    setConflit(r === 'conflit')
    setMessage(r === 'conflit' ? b.conflit : b.echec)
  }
  function telecharger() {
    if (!brouillon) return
    const url = URL.createObjectURL(new Blob([JSON.stringify(fichierBrouillon(analyseId, num, brouillon), null, 2)], { type: 'application/json' }))
    const a = Object.assign(document.createElement('a'), { href: url, download: `acra-atelier-${num}-saisie-non-enregistree.json` })
    a.click(); URL.revokeObjectURL(url)
  }
  function ignorer() {
    if (!window.confirm(b.confirmerIgnorer)) return
    effacerBrouillon(analyseId, num); setBrouillon(null)
  }
  const btn = 'px-2 py-1 rounded-sm text-xs font-medium border'
  return (
    <div role="alert" className="fixed bottom-4 right-4 z-50 max-w-sm rounded-lg border border-amber-300 bg-amber-50 dark:bg-amber-500/15 dark:border-amber-500/40 p-3 shadow-lg text-sm text-amber-900 dark:text-amber-100">
      <p className="font-medium">{b.titre.replace('{date}', new Date(brouillon.date).toLocaleString(locale))}</p>
      <p className="mt-1 text-xs">{message ?? b.explication}</p>
      <div className="mt-2 flex flex-wrap gap-2">
        {conflit
          ? <button type="button" disabled={busy} onClick={() => { void renvoyer(true) }} className={`${btn} bg-amber-600 text-white border-amber-600 disabled:opacity-50`}>{b.remplacer}</button>
          : <button type="button" disabled={busy} onClick={() => { void renvoyer() }} className={`${btn} bg-amber-600 text-white border-amber-600 disabled:opacity-50`}>{b.renvoyer}</button>}
        <button type="button" onClick={telecharger} className={`${btn} border-amber-400`}>{b.telecharger}</button>
        <button type="button" onClick={ignorer} className={`${btn} border-amber-400`}>{b.ignorer}</button>
      </div>
    </div>
  )
}
