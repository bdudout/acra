'use client'

// ─── Gestion des webhooks sortants ────────────────────────────────────────────
//
// Configuration des webhooks : URL cible, événements souscrits (WEBHOOK_EVENTS),
// activation/désactivation, secret de signature (montré une seule fois).
// Cf. lib/webhook et lib/webhook.server (émission signée).

import { Webhook as WebhookIcon, Copy, Check, Trash2, Power } from 'lucide-react'
import { useEffect, useState } from 'react'
import { useTranslation } from '@/lib/i18n/context'
import { CARTES } from '@/components/tableau-cartes'
import { WEBHOOK_EVENTS } from '@/lib/webhook'
import { isApiErrorCode } from '@/lib/api-error'
import Illustration from '@/components/ui/Illustration'

interface Webhook {
  id: string; name: string; url: string; events: string[]; actif: boolean; createdAt: string
}

/** `demo` : site de démonstration — création et activation fermées (aucun envoi sortant), cf. lib/demo-garde-fous. */
export default function WebhooksManager({ demo = false }: { demo?: boolean }) {
  const { t, locale } = useTranslation()
  const w = t.webhooks
  const [hooks, setHooks] = useState<Webhook[]>([])
  const [loading, setLoading] = useState(true)
  const [name, setName] = useState('')
  const [url, setUrl] = useState('')
  const [events, setEvents] = useState<string[]>([])
  const [busy, setBusy] = useState(false)
  const [erreur, setErreur] = useState<string | null>(null)
  const [secret, setSecret] = useState<string | null>(null)
  const [copied, setCopied] = useState(false)

  async function reload() {
    const d = await fetch('/api/config/webhooks').then(x => x.ok ? x.json() : { webhooks: [] }).catch(() => ({ webhooks: [] }))
    setHooks(d.webhooks ?? []); setLoading(false)
  }
  useEffect(() => { reload() }, [])

  const jour = (d: string | null) => (d ? new Date(d).toLocaleDateString(locale) : '—')
  const toggleEvent = (e: string) => setEvents(prev => prev.includes(e) ? prev.filter(x => x !== e) : [...prev, e])

  async function creer() {
    setBusy(true); setSecret(null); setErreur(null)
    const res = await fetch('/api/config/webhooks', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: name || undefined, url, events }),
    })
    const data = await res.json().catch(() => ({}))
    setBusy(false)
    const code: unknown = data.error
    if (!res.ok) { setErreur(isApiErrorCode(code) ? t.apiErrors[code] : (w[`err_${code}` as keyof typeof w] as string || w.err_generic)); return }
    setSecret(data.secret); setName(''); setUrl(''); setEvents([]); reload()
  }

  async function basculer(id: string, actif: boolean) {
    await fetch(`/api/config/webhooks/${id}`, {
      method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ actif: !actif }),
    })
    reload()
  }

  async function supprimer(id: string) {
    if (!confirm(w.deleteConfirm)) return
    await fetch(`/api/config/webhooks/${id}`, { method: 'DELETE' }); reload()
  }

  function copier() {
    if (!secret) return
    navigator.clipboard?.writeText(secret).then(() => { setCopied(true); setTimeout(() => setCopied(false), 1800) }).catch(() => {})
  }

  const inp = 'px-2 py-1.5 rounded-lg border border-gray-300 dark:bg-gray-900 dark:border-gray-600 text-sm'

  return (
    <section className="mb-6 card p-4 sm:p-6">
      <h2 className="text-xl font-semibold text-gray-900 dark:text-gray-100 mb-1"><WebhookIcon size={18} className="inline align-[-0.15em] mr-2" aria-hidden="true" />{w.title}</h2>
      <p className="text-sm text-gray-600 dark:text-gray-300 mb-4">{w.subtitle}</p>

      {/* Secret de signature affiché une seule fois */}
      {secret && (
        <div className="mb-4 rounded-lg border border-ebios-300 bg-ebios-50 dark:bg-ebios-500/10 dark:border-ebios-500/30 p-3">
          <p className="text-sm font-medium text-ebios-800 dark:text-ebios-200 mb-1.5">{w.secretOnce}</p>
          <div className="flex items-center gap-2">
            <code className="flex-1 text-xs break-all bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-700 rounded-sm px-2 py-1.5 font-mono">{secret}</code>
            <button onClick={copier} className="btn-secondary text-xs inline-flex items-center gap-1">{copied ? <Check size={14} /> : <Copy size={14} />} {copied ? w.copied : w.copy}</button>
          </div>
        </div>
      )}

      {/* Site de démonstration : explication à la place du formulaire de création. */}
      {demo && <p role="note" className="mb-4 rounded-lg border border-amber-200 bg-amber-50 dark:bg-amber-500/10 dark:border-amber-500/30 px-3 py-2 text-sm text-amber-900 dark:text-amber-100">{t.demoGardes.webhooks}</p>}

      {/* Création */}
      {!demo && <>
      <div className="flex flex-wrap items-end gap-3 mb-2">
        <label className="text-sm text-gray-700 dark:text-gray-200">{w.name}
          <input value={name} onChange={e => setName(e.target.value)} placeholder={w.namePlaceholder} className={`${inp} block mt-1`} />
        </label>
        <label className="text-sm text-gray-700 dark:text-gray-200 flex-1 min-w-[220px]">{w.url}
          <input value={url} onChange={e => setUrl(e.target.value)} placeholder="https://…" className={`${inp} block mt-1 w-full`} />
        </label>
      </div>
      <div className="mb-2 flex flex-wrap gap-x-4 gap-y-1">
        {WEBHOOK_EVENTS.map(e => (
          <label key={e} className="text-sm text-gray-700 dark:text-gray-200 inline-flex min-h-8 items-center gap-2 pointer-coarse:min-h-11">
            <input type="checkbox" checked={events.includes(e)} onChange={() => toggleEvent(e)} /> <code className="font-mono">{e}</code>
          </label>
        ))}
      </div>
      <div className="flex items-center gap-3 mb-4">
        <button onClick={creer} disabled={busy || !url || events.length === 0} className="btn-primary text-sm disabled:opacity-50">{w.create}</button>
        {erreur && <span className="text-sm text-red-700">{erreur}</span>}
      </div>
      </>}

      {/* Liste */}
      {loading ? <p className="text-sm text-gray-600 dark:text-gray-300">…</p>
        : hooks.length === 0 ? <div className="py-4 text-center text-base text-gray-600 dark:text-gray-300"><Illustration id="V32" />{w.empty}</div>
        : (
          <div className="lg:overflow-x-auto">
            <table className={CARTES.table}>
              <thead className={CARTES.thead(false)}><tr>
                <th className="px-3 py-2">{w.name}</th><th className="px-3 py-2">{w.colUrl}</th><th className="px-3 py-2">{w.colEvents}</th>
                <th className="px-3 py-2">{w.colStatus}</th><th className="px-3 py-2">{w.colCreated}</th><th className="px-3 py-2" />
              </tr></thead>
              <tbody className={CARTES.tbody}>
                {hooks.map(h => (
                  <tr key={h.id} className={CARTES.tr}>
                    <td className={`${CARTES.td} ${CARTES.large} font-medium text-gray-900 dark:text-gray-100 wrap-anywhere`}>{h.name}</td>
                    <td className={`${CARTES.td} ${CARTES.libelle} ${CARTES.large} font-mono text-gray-600 break-all lg:max-w-[260px]`} data-libelle={w.colUrl}>{h.url}</td>
                    <td className={`${CARTES.td} ${CARTES.libelle} ${CARTES.large} text-gray-600 wrap-anywhere`} data-libelle={w.colEvents}>{(h.events ?? []).join(', ')}</td>
                    <td className={`${CARTES.td} ${CARTES.libelle}`} data-libelle={w.colStatus}>{h.actif ? <span className="text-green-700">{w.active}</span> : <span className="text-gray-600 dark:text-gray-300">{w.inactive}</span>}</td>
                    <td className={`${CARTES.td} ${CARTES.libelle} text-gray-600`} data-libelle={w.colCreated}>{jour(h.createdAt)}</td>
                    <td className={`${CARTES.td} ${CARTES.large} whitespace-nowrap lg:text-right`}>
                      {!demo && <button onClick={() => basculer(h.id, h.actif)} className="inline-flex size-8 items-center justify-center rounded-lg text-gray-600 hover:bg-gray-100 pointer-coarse:size-11" aria-label={h.actif ? w.disable : w.enable} title={h.actif ? w.disable : w.enable}><Power size={15} aria-hidden="true" /></button>}
                      <button onClick={() => supprimer(h.id)} className="inline-flex size-8 items-center justify-center rounded-lg text-gray-600 hover:bg-red-50 hover:text-red-700 pointer-coarse:size-11" aria-label={w.delete} title={w.delete}><Trash2 size={15} aria-hidden="true" /></button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
    </section>
  )
}
