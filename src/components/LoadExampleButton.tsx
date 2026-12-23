'use client'

// ─── « Charger un exemple » (site de démonstration) ───────────────────────────
// Crée l'analyse d'exemple dans l'organisation du testeur puis l'ouvre. Réservé
// aux instances de démo : la route /api/demo/load-example refuse les autres.

import { Clock, Sparkles } from 'lucide-react'
import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { useTranslation } from '@/lib/i18n/context'
import { apiErrorMessage } from '@/lib/api-error'

export default function LoadExampleButton() {
  const { t } = useTranslation()
  const router = useRouter()
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')

  async function charger() {
    setLoading(true); setError('')
    try {
      const res = await fetch('/api/demo/load-example', { method: 'POST' })
      const data = await res.json().catch(() => null)
      if (res.ok && data?.analyseId) { router.push(`/analyses/${data.analyseId}`); return }
      setError(apiErrorMessage(data?.error, t, t.error))
    } catch { setError(t.error) }
    setLoading(false)
  }

  const Icone = loading ? Clock : Sparkles
  return (
    <>
      <button type="button" onClick={charger} disabled={loading} title={t.demo.loadExampleHint} className="btn-secondary inline-flex items-center gap-2">
        <Icone size={16} aria-hidden="true" />{t.demo.loadExample}
      </button>
      {error && <p role="alert" className="basis-full text-sm text-red-700">{error}</p>}
    </>
  )
}
