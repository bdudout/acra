'use client'

// ─── Gestion des clés d'API ───────────────────────────────────────────────────
//
// Création / révocation des clés d'API d'accès programmatique (scopes read /
// write / provision, date d'expiration). La clé en clair n'est montrée qu'UNE
// fois à la création (masque ensuite). CRUD via /api/api-keys. Cf. lib/api-key.

import { KeyRound, Copy, Check, Trash2 } from 'lucide-react'
import { useEffect, useState } from 'react'
import { useTranslation } from '@/lib/i18n/context'
import { CARTES } from '@/components/tableau-cartes'
import Illustration from '@/components/ui/Illustration'

interface ApiKey {
  id: string; name: string; masque: string; scopes: string[]
  createdAt: string; lastUsedAt: string | null; expiresAt: string | null; revoked: boolean
}

/** `demo` : site de démonstration — création de clés fermée, cf. lib/demo-garde-fous. */
export default function ApiKeysManager({ demo = false }: { demo?: boolean }) {
  const { t, locale } = useTranslation()
  const a = t.apiKeys
  const [keys, setKeys] = useState<ApiKey[]>([])
  const [loading, setLoading] = useState(true)
  const [name, setName] = useState('')
  const [scopeWrite, setScopeWrite] = useState(false)
  const [scopeProvision, setScopeProvision] = useState(false)
  const [scopeMcp, setScopeMcp] = useState(false)
  const [expiresAt, setExpiresAt] = useState('')
  const [busy, setBusy] = useState(false)
  const [secret, setSecret] = useState<string | null>(null)
  const [copied, setCopied] = useState(false)

  async function reload() {
    const d = await fetch('/api/config/api-keys').then(x => x.ok ? x.json() : { keys: [] }).catch(() => ({ keys: [] }))
    setKeys(d.keys ?? []); setLoading(false)
  }
  useEffect(() => { reload() }, [])

  const jour = (d: string | null) => (d ? new Date(d).toLocaleDateString(locale) : '—')

  async function creer() {
    setBusy(true); setSecret(null)
    const res = await fetch('/api/config/api-keys', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: name || undefined, scopes: ['read', ...(scopeWrite && !scopeMcp ? ['write'] : []), ...(scopeProvision && !scopeMcp ? ['provision'] : []), ...(scopeMcp ? ['mcp'] : [])], expiresAt: expiresAt || undefined }),
    })
    const data = await res.json().catch(() => ({}))
    setBusy(false)
    if (!res.ok) return
    setSecret(data.secret); setName(''); setScopeWrite(false); setScopeProvision(false); setScopeMcp(false); setExpiresAt(''); reload()
  }

  // Scope mcp exclusif de write et provision (un agent n'écrit jamais sans validation humaine) — refusé aussi par l'API.
  function choisirMcp(v: boolean) {
    setScopeMcp(v)
    if (v) { setScopeWrite(false); setScopeProvision(false) }
  }

  async function revoquer(id: string) {
    if (!confirm(a.revokeConfirm)) return
    await fetch(`/api/config/api-keys/${id}`, { method: 'DELETE' }); reload()
  }

  function copier() {
    if (!secret) return
    navigator.clipboard?.writeText(secret).then(() => { setCopied(true); setTimeout(() => setCopied(false), 1800) }).catch(() => {})
  }

  const inp = 'px-2 py-1.5 rounded-lg border border-gray-300 dark:bg-gray-900 dark:border-gray-600 text-sm'

  return (
    <section className="mb-6 card p-4 sm:p-6">
      <h2 className="text-xl font-semibold text-gray-900 dark:text-gray-100 mb-1"><KeyRound size={18} className="inline align-[-0.15em] mr-2" aria-hidden="true" />{a.title}</h2>
      <p className="text-sm text-gray-600 dark:text-gray-300 mb-4">{a.subtitle} <a href="/api/v1/openapi.json" target="_blank" rel="noopener noreferrer" className="text-ebios-600 underline hover:text-ebios-800">OpenAPI</a>.</p>

      {/* Secret affiché une seule fois */}
      {secret && (
        <div className="mb-4 rounded-lg border border-ebios-300 bg-ebios-50 dark:bg-ebios-500/10 dark:border-ebios-500/30 p-3">
          <p className="text-sm font-medium text-ebios-800 dark:text-ebios-200 mb-1.5">{a.secretOnce}</p>
          <div className="flex items-center gap-2">
            <code className="flex-1 text-xs break-all bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-700 rounded-sm px-2 py-1.5 font-mono">{secret}</code>
            <button onClick={copier} className="btn-secondary text-xs inline-flex items-center gap-1">{copied ? <Check size={14} /> : <Copy size={14} />} {copied ? a.copied : a.copy}</button>
          </div>
        </div>
      )}

      {/* Site de démonstration : explication à la place du formulaire de création. */}
      {demo && <p role="note" className="mb-4 rounded-lg border border-amber-200 bg-amber-50 dark:bg-amber-500/10 dark:border-amber-500/30 px-3 py-2 text-sm text-amber-900 dark:text-amber-100">{t.demoGardes.clesApi}</p>}

      {/* Création */}
      {!demo && <div className="flex flex-wrap items-end gap-3 mb-4">
        <label className="text-sm text-gray-700 dark:text-gray-200">{a.name}
          <input value={name} onChange={e => setName(e.target.value)} placeholder={a.namePlaceholder} className={`${inp} block mt-1`} />
        </label>
        <label className="text-sm text-gray-700 dark:text-gray-200">{a.expiry}
          <input type="date" value={expiresAt} onChange={e => setExpiresAt(e.target.value)} className={`${inp} block mt-1`} />
        </label>
        <label className="text-sm text-gray-700 dark:text-gray-200 inline-flex min-h-9 items-center gap-2 pointer-coarse:min-h-11">
          <input type="checkbox" checked={scopeWrite} disabled={scopeMcp} onChange={e => setScopeWrite(e.target.checked)} /> {a.scopeWrite}
        </label>
        <label className="text-sm text-gray-700 dark:text-gray-200 inline-flex min-h-9 items-center gap-2 pointer-coarse:min-h-11">
          <input type="checkbox" checked={scopeProvision} disabled={scopeMcp} onChange={e => setScopeProvision(e.target.checked)} /> {a.scopeProvision}
        </label>
        <label className="text-sm text-gray-700 dark:text-gray-200 inline-flex min-h-9 items-center gap-2 pointer-coarse:min-h-11" title={a.scopeMcpHint}>
          <input type="checkbox" checked={scopeMcp} onChange={e => choisirMcp(e.target.checked)} /> {a.scopeMcp}
        </label>
        <button onClick={creer} disabled={busy} className="btn-primary text-sm disabled:opacity-50">{a.create}</button>
      </div>}

      {/* Liste */}
      {loading ? <p className="text-sm text-gray-600 dark:text-gray-300">…</p>
        : keys.length === 0 ? <div className="py-4 text-center text-base text-gray-600 dark:text-gray-300"><Illustration id="V25" />{a.empty}</div>
        : (
          <div className="lg:overflow-x-auto">
            <table className={CARTES.table}>
              <thead className={CARTES.thead(false)}><tr>
                <th className="px-3 py-2">{a.name}</th><th className="px-3 py-2">{a.colKey}</th><th className="px-3 py-2">{a.colScopes}</th>
                <th className="px-3 py-2">{a.colLastUsed}</th><th className="px-3 py-2">{a.colExpiry}</th><th className="px-3 py-2" />
              </tr></thead>
              <tbody className={CARTES.tbody}>
                {keys.map(k => (
                  <tr key={k.id} className={CARTES.tr}>
                    <td className={`${CARTES.td} ${CARTES.large} font-medium text-gray-900 dark:text-gray-100 wrap-anywhere`}>{k.name}{k.revoked && <span className="ml-2 text-xs px-1.5 py-0.5 rounded-full bg-gray-200 text-gray-800 dark:bg-gray-700 dark:text-gray-100">{a.revoked}</span>}</td>
                    <td className={`${CARTES.td} ${CARTES.libelle} font-mono text-gray-600 wrap-anywhere`} data-libelle={a.colKey}>{k.masque}</td>
                    <td className={`${CARTES.td} ${CARTES.libelle} text-gray-600`} data-libelle={a.colScopes}>{k.scopes.join(', ')}</td>
                    <td className={`${CARTES.td} ${CARTES.libelle} text-gray-600`} data-libelle={a.colLastUsed}>{jour(k.lastUsedAt)}</td>
                    <td className={`${CARTES.td} ${CARTES.libelle} text-gray-600`} data-libelle={a.colExpiry}>{jour(k.expiresAt)}</td>
                    <td className={`${CARTES.td} ${CARTES.large} lg:text-right`}>{!k.revoked && <button onClick={() => revoquer(k.id)} className="inline-flex size-8 items-center justify-center rounded-lg text-gray-600 hover:bg-red-50 hover:text-red-700 pointer-coarse:size-11" aria-label={a.revoke} title={a.revoke}><Trash2 size={15} aria-hidden="true" /></button>}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
    </section>
  )
}
