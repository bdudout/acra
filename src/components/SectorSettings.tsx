'use client'

// ─── Configuration : secteurs d'activité de l'organisation (ADMIN) ────────────
// Jusqu'à trois secteurs, le premier étant le principal (proposé par défaut dans les suggestions de processus et de risques).
// Déclarer un secteur ne crée aucune donnée : les suggestions restent validées une à une.

import { useEffect, useState } from 'react'
import SectionRepliable from '@/components/ui/SectionRepliable'
import { useTranslation } from '@/lib/i18n/context'
import { MAX_SECTORS, moveSector, toggleSector } from '@/lib/sector-selection'

export default function SectorSettings({ ouvertParDefaut = true }: { ouvertParDefaut?: boolean }) {
  const { t } = useTranslation()
  const c = t.sectorSettings
  const names = t.sectorSuggestions.sectors as Record<string, string>
  const [available, setAvailable] = useState<string[] | null>(null)
  const [selected, setSelected] = useState<string[]>([])
  // Secteurs enregistrés : le résumé de la section ne montre pas une saisie en attente.
  const [saved, setSaved] = useState<string[]>([])
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState<{ kind: 'ok' | 'error'; text: string } | null>(null)

  useEffect(() => {
    let cancelled = false
    fetch('/api/catalogue-suggestions/sectors').then(r => r.ok ? r.json() : null).then(data => {
      if (cancelled || !data) return
      setAvailable(Array.isArray(data.available) ? data.available : []); const actuels = Array.isArray(data.sectors) ? data.sectors : []; setSelected(actuels); setSaved(actuels)
    }).catch(() => {})
    return () => { cancelled = true }
  }, [])

  if (available === null) return null // lecture seule ou indisponible : rien à configurer ici

  async function save() {
    setBusy(true); setMessage(null)
    try {
      const res = await fetch('/api/catalogue-suggestions/sectors', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ sectors: selected }) })
      if (!res.ok) throw new Error('save')
      setSaved(selected); setMessage({ kind: 'ok', text: c.saved })
    } catch { setMessage({ kind: 'error', text: c.error }) }
    finally { setBusy(false) }
  }

  const full = selected.length >= MAX_SECTORS
  return (
    <SectionRepliable titre={c.title} niveau={3} ouvertParDefaut={ouvertParDefaut} resume={saved.map(code => names[code] ?? code).join(' · ')}>
      <p className="max-w-prose text-sm text-gray-600">{c.desc}</p>
      <div className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-2">
        {available.map(code => {
          const rank = selected.indexOf(code)
          return (
            <div key={code} className="flex min-w-0 items-center justify-between gap-2 rounded-lg border border-gray-200 px-3 py-2 dark:border-gray-700">
              <label className="flex min-w-0 items-center gap-2 text-sm text-gray-800 dark:text-gray-100">
                <input type="checkbox" checked={rank >= 0} disabled={rank < 0 && full} onChange={() => { setSelected(toggleSector(selected, code)); setMessage(null) }} aria-label={names[code] ?? code} />
                <span className="min-w-0 wrap-break-word">{names[code] ?? code}</span>
                {rank === 0 && <span className="rounded-full bg-ebios-100 px-2 py-0.5 text-sm font-semibold text-ebios-800 dark:bg-ebios-900/40 dark:text-ebios-200">{c.principal}</span>}
              </label>
              {rank >= 0 && selected.length > 1 && (
                <span className="flex shrink-0 gap-1">
                  <button type="button" className="btn-secondary px-2 py-0.5 text-sm pointer-coarse:min-h-11 pointer-coarse:min-w-11" disabled={rank === 0} aria-label={c.moveUp.replace('{name}', names[code] ?? code)} onClick={() => setSelected(moveSector(selected, code, 'up'))}>↑</button>
                  <button type="button" className="btn-secondary px-2 py-0.5 text-sm pointer-coarse:min-h-11 pointer-coarse:min-w-11" disabled={rank === selected.length - 1} aria-label={c.moveDown.replace('{name}', names[code] ?? code)} onClick={() => setSelected(moveSector(selected, code, 'down'))}>↓</button>
                </span>
              )}
            </div>
          )
        })}
      </div>
      <p className="mt-2 text-sm text-gray-600">{full ? c.maxReached.replace('{n}', String(MAX_SECTORS)) : c.hint}</p>
      <div className="mt-3 flex items-center gap-3">
        <button type="button" className="btn-primary text-sm" disabled={busy} onClick={() => void save()}>{c.save}</button>
        {message && <p role={message.kind === 'ok' ? 'status' : 'alert'} className={`text-sm ${message.kind === 'ok' ? 'text-green-800 dark:text-green-300' : 'text-red-700 dark:text-red-300'}`}>{message.text}</p>}
      </div>
    </SectionRepliable>
  )
}
