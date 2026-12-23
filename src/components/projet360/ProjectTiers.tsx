'use client'

import { useEffect, useRef, useState } from 'react'
import { useTranslation } from '@/lib/i18n/context'
import { uid } from '@/lib/uid'

export type Tier = { id: string; nom: string; type: string }

/** Tiers du projet : suggestions organisationnelles, puis persistance isolée. Pas de typologie à saisir pour un projet
 *  (le type existant d'un tiers importé est conservé ; « prestataire » par défaut). */
export default function ProjectTiers({ analyseId, initial, revision, editable, onSaved }: { analyseId: string; initial: Tier[]; editable: boolean
  /** Révision des tiers au chargement (verrou optimiste) : un enregistrement fait ailleurs depuis est signalé, jamais écrasé. */
  revision?: number
  onSaved?: (tiers: Tier[], revision: number | undefined) => void }) {
  const { t } = useTranslation()
  const p = t.projet360 as typeof t.projet360 & { tiers: { title: string; desc: string; add: string; save: string; saved: string; error: string; name: string; type: string } }
  const [tiers, setTiers] = useState<Tier[]>(initial)
  const [known, setKnown] = useState<string[]>([])
  const [message, setMessage] = useState('')
  const [saving, setSaving] = useState(false)
  const revisionRef = useRef(revision)
  useEffect(() => { fetch('/api/tiers/names').then(r => r.ok ? r.json() : null).then(d => setKnown(Array.isArray(d?.noms) ? d.noms : [])).catch(() => {}) }, [])
  const add = () => setTiers(v => [...v, { id: uid(), nom: '', type: 'PRESTATAIRE' }])
  async function save() {
    setSaving(true); setMessage('')
    try {
      const res = await fetch(`/api/analyses/${analyseId}/tiers`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json', ...(revisionRef.current !== undefined ? { 'If-Match': String(revisionRef.current) } : {}) },
        body: JSON.stringify({ partiesPrenantes: tiers }),
      })
      if (!res.ok) { setMessage(res.status === 409 ? t.apiErrors.CONFLIT_EDITION : p.tiers.error); return }
      const d = await res.json().catch(() => null) as { revision?: unknown } | null
      if (typeof d?.revision === 'number') revisionRef.current = d.revision
      onSaved?.(tiers, revisionRef.current)
      setMessage(p.tiers.saved)
    } catch { setMessage(p.tiers.error) } finally { setSaving(false) }
  }
  return <section className="card p-5 mt-5"><h2 className="font-semibold text-gray-900 dark:text-gray-100">{p.tiers.title}</h2><p className="text-sm text-gray-500 dark:text-gray-300 mt-1">{p.tiers.desc}</p>
    <datalist id="project-known-tiers">{known.map(n => <option key={n} value={n} />)}</datalist>
    <div className="mt-3 space-y-2">{tiers.map((tier, i) => <div key={tier.id} className="flex gap-2"><input className="input flex-1" list="project-known-tiers" aria-label={`${p.tiers.name} ${i + 1}`} value={tier.nom} disabled={!editable} onChange={e => setTiers(v => v.map((x, n) => n === i ? { ...x, nom: e.target.value } : x))} /></div>)}</div>
    {editable && <div className="mt-3 flex gap-2"><button type="button" className="btn-secondary text-sm" onClick={add}>{p.tiers.add}</button><button type="button" className="btn-primary text-sm" disabled={saving} onClick={save}>{p.tiers.save}</button></div>}{message && <p role="status" className="text-xs mt-2">{message}</p>}
  </section>
}
