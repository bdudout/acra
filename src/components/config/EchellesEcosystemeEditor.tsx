'use client'

/**
 * EchellesEcosystemeEditor — Éditeur des 4 échelles de cotation de la dangerosité
 * des parties prenantes (atelier 3), section « Écosystème » de /configuration.
 *
 * Chaque critère (dépendance, pénétration, maturité, confiance) est une échelle
 * qualitative ordonnée dont chaque niveau porte un nom (+ description). ADMIN only.
 * Charge/sauve via /api/admin/organization-config (champ echellesEcosysteme).
 */
import { useEffect, useState } from 'react'
import { X } from 'lucide-react'
import { useTranslation } from '@/lib/i18n/context'
import {
  CRITERES_ECOSYSTEME,
  resolveEchelles,
  type CritereEcosysteme,
  type EchellesEcosysteme,
  type NiveauEchelle,
} from '@/lib/ecosystem-echelles'

export default function EchellesEcosystemeEditor({ isAdmin }: { isAdmin: boolean }) {
  const { t } = useTranslation()
  const c = t.config
  const a3 = t.workshop.a3
  const critereLabel: Record<CritereEcosysteme, string> = {
    dependance: a3.ppDependanceLabel,
    penetration: a3.ppPenetrationLabel,
    maturite: a3.ppMaturiteLabel,
    confiance: a3.ppConfianceLabel,
  }

  const [echelles, setEchelles] = useState<EchellesEcosysteme>(() => resolveEchelles(null))
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [saved, setSaved] = useState(false)

  useEffect(() => {
    fetch('/api/admin/organization-config')
      .then(r => r.json())
      .then(d => setEchelles(resolveEchelles(d?.echellesEcosysteme)))
      .catch(() => {})
      .finally(() => setLoading(false))
  }, [])

  function setNiveaux(crit: CritereEcosysteme, niveaux: NiveauEchelle[]) {
    setEchelles(prev => ({ ...prev, [crit]: { niveaux } }))
    setSaved(false)
  }
  function updateNiveau(crit: CritereEcosysteme, idx: number, field: 'nom' | 'description', value: string) {
    setNiveaux(crit, echelles[crit].niveaux.map((n, i) => i === idx ? { ...n, [field]: value } : n))
  }
  function addNiveau(crit: CritereEcosysteme) {
    const niveaux = echelles[crit].niveaux
    setNiveaux(crit, [...niveaux, { valeur: niveaux.length + 1, nom: '' }])
  }
  function removeNiveau(crit: CritereEcosysteme, idx: number) {
    const niveaux = echelles[crit].niveaux.filter((_, i) => i !== idx).map((n, i) => ({ ...n, valeur: i + 1 }))
    setNiveaux(crit, niveaux)
  }

  async function save() {
    setSaving(true); setSaved(false)
    const res = await fetch('/api/admin/organization-config', {
      method: 'PUT', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ echellesEcosysteme: echelles }),
    })
    setSaving(false)
    if (res.ok) {
      const d = await res.json()
      setEchelles(resolveEchelles(d?.echellesEcosysteme))
      setSaved(true)
    }
  }
  async function reset() {
    setSaving(true); setSaved(false)
    const res = await fetch('/api/admin/organization-config', {
      method: 'PUT', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ echellesEcosysteme: {} }),
    })
    setSaving(false)
    if (res.ok) { setEchelles(resolveEchelles(null)); setSaved(true) }
  }

  if (loading) return <p className="text-sm text-gray-500">…</p>

  return (
    <section className="card p-4 sm:p-6">
      <h2 className="text-xl font-semibold text-gray-900 mb-1">{c.ecoScalesTitle}</h2>
      <p className="max-w-prose text-sm text-gray-600 mb-5">{c.ecoScalesDesc}</p>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        {CRITERES_ECOSYSTEME.map(crit => (
          <div key={crit} className="border border-gray-200 rounded-lg p-4">
            <h3 className="text-base font-semibold text-gray-900 mb-3">{critereLabel[crit]}</h3>
            <div className="space-y-2">
              {echelles[crit].niveaux.map((n, idx) => (
                <div key={idx} className="flex gap-2 items-start">
                  <span className="mt-2 w-6 shrink-0 text-center text-sm font-bold text-gray-700">{n.valeur}</span>
                  <div className="flex-1 space-y-1">
                    <input
                      value={n.nom}
                      onChange={e => updateNiveau(crit, idx, 'nom', e.target.value)}
                      disabled={!isAdmin}
                      placeholder={c.ecoLevelName}
                      aria-label={`${critereLabel[crit]} — ${c.ecoLevelName} ${n.valeur}`}
                      className="input w-full font-medium"
                    />
                    <input
                      value={n.description ?? ''}
                      onChange={e => updateNiveau(crit, idx, 'description', e.target.value)}
                      disabled={!isAdmin}
                      placeholder={c.ecoLevelDesc}
                      aria-label={`${critereLabel[crit]} — ${c.ecoLevelDesc} ${n.valeur}`}
                      className="input w-full"
                    />
                  </div>
                  {isAdmin && echelles[crit].niveaux.length > 2 && (
                    <button aria-label={c.ecoRemoveLevel} onClick={() => removeNiveau(crit, idx)}
                      className="inline-flex size-9 shrink-0 items-center justify-center rounded-lg text-gray-600 hover:bg-red-50 hover:text-red-700 pointer-coarse:size-11"><X size={16} aria-hidden="true" /></button>
                  )}
                </div>
              ))}
            </div>
            {isAdmin && echelles[crit].niveaux.length < 10 && (
              <button onClick={() => addNiveau(crit)} className="btn-secondary mt-3 text-sm">
                {c.ecoAddLevel}
              </button>
            )}
          </div>
        ))}
      </div>

      {isAdmin && (
        <div className="mt-5 flex items-center gap-3">
          <button onClick={save} disabled={saving} className="btn-primary text-sm">
            {saving ? t.saving : t.save}
          </button>
          <button onClick={reset} disabled={saving} className="btn-secondary text-sm">
            {c.ecoResetDefaults}
          </button>
          {saved && <span className="text-sm text-green-700">{c.savedMsg}</span>}
        </div>
      )}
    </section>
  )
}
