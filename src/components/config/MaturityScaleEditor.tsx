'use client'

/**
 * MaturityScaleEditor — Échelle de maturité CMMI (niveaux 0 à 5) du module
 * Maturité, section « Échelles » de /configuration. Niveaux FIXES (les écarts se
 * calculent sur 0–5) ; seuls libellés et définitions sont personnalisables, par
 * l'ADMIN. Seuls les niveaux qui diffèrent du défaut (i18n) sont enregistrés :
 * les autres suivent la langue de l'utilisateur. Charge/sauve via
 * /api/admin/organization-config (champ echelleMaturite).
 */
import { useEffect, useMemo, useState } from 'react'
import SectionRepliable from '@/components/ui/SectionRepliable'
import { useTranslation } from '@/lib/i18n/context'
import { MATURITY_LEVELS, resolveMaturityScale, type MaturityScaleLevel } from '@/lib/maturity'

export default function MaturityScaleEditor({ isAdmin, ouvertParDefaut = true }: { isAdmin: boolean; ouvertParDefaut?: boolean }) {
  const { t } = useTranslation()
  const m = t.maturite
  const defaults = useMemo<MaturityScaleLevel[]>(() => {
    const levels = m.levels as Record<string, { libelle: string; definition: string }>
    return MATURITY_LEVELS.map(n => ({ niveau: n, libelle: levels[n].libelle, definition: levels[n].definition }))
  }, [m.levels])
  const [scale, setScale] = useState<MaturityScaleLevel[]>(defaults)
  const [saving, setSaving] = useState(false)
  const [message, setMessage] = useState<string | null>(null)

  useEffect(() => {
    fetch('/api/admin/organization-config')
      .then(r => r.json())
      .then(d => setScale(resolveMaturityScale(d?.echelleMaturite, defaults)))
      .catch(() => {})
  }, [defaults])

  function update(niveau: number, field: 'libelle' | 'definition', value: string) {
    setMessage(null)
    setScale(prev => prev.map(l => l.niveau === niveau ? { ...l, [field]: value } : l))
  }

  async function save(levels: MaturityScaleLevel[]) {
    setSaving(true); setMessage(null)
    // Seuls les écarts au défaut sont stockés ; un libellé vidé revient au défaut.
    const custom = levels
      .map(l => {
        const d = defaults[l.niveau]
        const libelle = l.libelle.trim() || d.libelle
        const definition = l.definition.trim() === d.definition ? '' : l.definition.trim()
        return libelle === d.libelle && !definition ? null : { niveau: l.niveau, libelle, definition }
      })
      .filter((l): l is MaturityScaleLevel => l !== null)
    try {
      const r = await fetch('/api/admin/organization-config', {
        method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ echelleMaturite: custom }),
      })
      setMessage(r.ok ? m.scale.saved : m.saveError.replace('{error}', String(r.status)))
    } catch {
      setMessage(m.saveError.replace('{error}', '—'))
    } finally { setSaving(false) }
  }

  return (
    <SectionRepliable id="maturite-echelle" titre={m.scale.title} ouvertParDefaut={ouvertParDefaut}>
      <p className="max-w-prose text-sm text-gray-600">{m.scale.desc}</p>
      <div className="mt-4 divide-y divide-gray-200">
        {scale.map((l, i) => {
          // Titres de colonne sur la première ligne en grand écran, sur chaque niveau en mobile.
          const titre = `mb-1 block text-sm font-medium text-gray-700 ${i > 0 ? 'md:hidden' : ''}`
          return (
            <div key={l.niveau} className="grid gap-x-4 gap-y-2 py-3 md:grid-cols-[4rem_minmax(0,16rem)_minmax(0,1fr)]">
              <div className="flex items-center gap-2 md:block">
                <span className={`text-sm font-medium text-gray-700 md:mb-1 md:block ${i > 0 ? 'md:hidden' : ''}`}>{m.scale.level}</span>
                <span className="text-lg font-bold text-ebios-700 md:leading-[2.75rem]">{l.niveau}</span>
              </div>
              <div>
                <span aria-hidden="true" className={titre}>{m.scale.label}</span>
                <input aria-label={`${m.scale.level} ${l.niveau} — ${m.scale.label}`} value={l.libelle} readOnly={!isAdmin} maxLength={80}
                  onChange={e => update(l.niveau, 'libelle', e.target.value)}
                  className="input font-medium read-only:bg-gray-50 dark:read-only:bg-gray-900" />
              </div>
              <div>
                <span aria-hidden="true" className={titre}>{m.scale.definition}</span>
                {/* Définition entière à l'écran ; la donnée reste sur une seule ligne. */}
                <textarea aria-label={`${m.scale.level} ${l.niveau} — ${m.scale.definition}`} value={l.definition} readOnly={!isAdmin} maxLength={500} rows={1}
                  onKeyDown={e => { if (e.key === 'Enter' && !e.nativeEvent.isComposing) e.preventDefault() }}
                  onChange={e => update(l.niveau, 'definition', e.target.value.replace(/\s*[\r\n]+\s*/g, ' '))}
                  className="input block field-sizing-content min-h-11 resize-y read-only:bg-gray-50 dark:read-only:bg-gray-900" />
              </div>
            </div>
          )
        })}
      </div>
      {isAdmin && (
        <div className="mt-4 flex items-center gap-3 flex-wrap">
          <button type="button" disabled={saving} onClick={() => save(scale)} className="btn-primary text-sm disabled:opacity-50">{m.save}</button>
          <button type="button" disabled={saving} onClick={() => { setScale(defaults); save(defaults) }} className="btn-secondary text-sm disabled:opacity-50">{m.scale.reset}</button>
          {message && <span role="status" className="text-sm text-gray-700">{message}</span>}
        </div>
      )}
    </SectionRepliable>
  )
}
