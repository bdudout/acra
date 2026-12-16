'use client'
// ─── Retrait d'une soumission (BAL-KO-3, recette 2026-12-16) ─────────────────────────────────────────
// Une analyse SOUMISE est figée ; l'éditeur peut retirer la soumission pour la modifier : PATCH {statut:'EN_COURS'}.
// Le serveur décide (lib/analyse-statut-transition : retrait ouvert à l'éditeur, journalisé) ; un refus est affiché.
// Utilisé dans la carte de statut (AccessPanel) et le bandeau de lecture seule des ateliers. i18n ×5.
import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { useTranslation } from '@/lib/i18n/context'
import { isApiErrorCode } from '@/lib/api-error'

export default function RetirerSoumission({ analyseId, onRetire, className }: { analyseId: string; onRetire?: () => void; className?: string }) {
  const { t } = useTranslation()
  const router = useRouter()
  const [busy, setBusy] = useState(false)
  const [erreur, setErreur] = useState<string | null>(null)

  async function retirer() {
    setBusy(true)
    setErreur(null)
    try {
      const res = await fetch(`/api/analyses/${analyseId}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ statut: 'EN_COURS' }),
      })
      if (!res.ok) {
        const d = await res.json().catch(() => null) as { error?: string } | null
        setErreur(isApiErrorCode(d?.error) ? t.apiErrors[d.error] : t.access.withdrawError)
        return
      }
      if (onRetire) onRetire(); else router.refresh()
    } catch { setErreur(t.networkError) } finally { setBusy(false) }
  }

  return (
    <span className="inline-flex flex-col gap-1">
      <button type="button" onClick={() => { void retirer() }} disabled={busy}
        className={className ?? 'px-3 py-1.5 rounded-lg text-sm font-medium border border-blue-300 bg-white text-blue-800 hover:bg-blue-100 disabled:opacity-50'}>
        {t.access.withdrawBtn}
      </button>
      {erreur && <span role="alert" className="text-xs text-red-700">{erreur}</span>}
    </span>
  )
}
