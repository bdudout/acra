'use client'
// ─── « Marquer comme terminée » (A3, rejeu v2-2 2026-12-16) ─────────────────────────────────────────
// Une analyse APPROUVE passe à TERMINE par PATCH {statut:'TERMINE'}. Le bouton n'est rendu que si la page l'autorise
// (`peutMarquerTerminee`, même règle que le serveur) ; le serveur reste juge : un refus est affiché traduit.
// Confirmation par ConfirmDialog. i18n ×5 (t.access.terminate*).
import { useState } from 'react'
import { CheckCircle2 } from 'lucide-react'
import { useTranslation } from '@/lib/i18n/context'
import { isApiErrorCode } from '@/lib/api-error'
import ConfirmDialog from '@/components/ConfirmDialog'

export default function MarquerTerminee({ analyseId, onTermine }: { analyseId: string; onTermine: () => void }) {
  const { t } = useTranslation()
  const [confirmation, setConfirmation] = useState(false)
  const [busy, setBusy] = useState(false)
  const [erreur, setErreur] = useState<string | null>(null)

  async function terminer() {
    setBusy(true)
    setErreur(null)
    try {
      const res = await fetch(`/api/analyses/${analyseId}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ statut: 'TERMINE' }),
      })
      if (!res.ok) {
        const d = await res.json().catch(() => null) as { error?: string } | null
        const code = d?.error
        if (res.status === 400 || res.status === 409) setErreur(t.access.terminateConflict)
        else if (res.status === 403 && (code === 'forbidden' || code === 'statut_approuvee_reserve')) setErreur(t.access.terminateForbidden)
        else setErreur(isApiErrorCode(code) ? t.apiErrors[code] : t.access.terminateError)
        return
      }
      onTermine()
    } catch { setErreur(t.networkError) } finally { setBusy(false) }
  }

  return (
    <span className="inline-flex flex-col gap-1">
      <button type="button" onClick={() => setConfirmation(true)} disabled={busy}
        className="px-3 py-1.5 rounded-lg text-sm font-medium border border-green-300 bg-white text-green-800 hover:bg-green-100 disabled:opacity-50">
        {t.access.terminateBtn}
      </button>
      {erreur && <span role="alert" className="text-xs text-red-700">{erreur}</span>}
      {confirmation && (
        <ConfirmDialog variant="success" title={t.access.terminateTitle} confirmLabel={t.access.terminateConfirmBtn}
          icon={<CheckCircle2 size={22} aria-hidden="true" />} message={t.access.terminateConfirm}
          onConfirm={() => { setConfirmation(false); void terminer() }} onCancel={() => setConfirmation(false)} />
      )}
    </span>
  )
}
