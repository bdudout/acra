'use client'

// ─── Préférence « récapitulatif Mes actions » (lot G5b) ─────────────────────────────────────────────────────────────
// Monté par la page profil. Enregistré aussitôt par PATCH /api/user/profile { recapActionsActif } (l'utilisateur de la
// session seulement), mise à jour optimiste et retour arrière en cas d'échec. Envoi : cron recap-mes-actions.

import { useState } from 'react'
import { Mail } from 'lucide-react'
import { useTranslation } from '@/lib/i18n/context'

export default function RecapActionsToggle({ initial }: { initial: boolean }) {
  const { t } = useTranslation()
  const [actif, setActif] = useState(initial)
  const [saving, setSaving] = useState(false)
  const [msg, setMsg] = useState<{ ok: boolean; texte: string } | null>(null)

  async function basculer(valeur: boolean) {
    const prev = actif
    setActif(valeur); setSaving(true); setMsg(null)
    const res = await fetch('/api/user/profile', {
      method: 'PATCH', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ recapActionsActif: valeur }),
    }).catch(() => null)
    setSaving(false)
    if (res?.ok) setMsg({ ok: true, texte: t.profile.recapSaved })
    else { setActif(prev); setMsg({ ok: false, texte: t.profile.recapError }) }
  }

  return (
    <div className="card p-6">
      <h2 className="text-lg font-semibold text-gray-800 mb-4"><Mail size={20} className="inline align-[-0.15em] mr-2" aria-hidden="true" /> {t.profile.recapTitle}</h2>
      <label className="text-sm text-gray-700 flex items-start gap-2">
        <input type="checkbox" className="mt-1" checked={actif} disabled={saving} onChange={e => basculer(e.target.checked)} />
        <span>
          {t.profile.recapToggle}
          <span className="block text-xs text-gray-500">{t.profile.recapDesc}</span>
        </span>
      </label>
      {msg && (msg.ok
        ? <p role="status" className="mt-2 text-xs text-green-700">{msg.texte}</p>
        : <p role="alert" className="mt-2 text-xs text-red-700">{msg.texte}</p>)}
    </div>
  )
}
