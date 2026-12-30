'use client'

// ─── Point de départ d'une nouvelle stratégie : page blanche, stratégie type ou référentiel ────
// L'aperçu montre ce qui sera créé avant l'enregistrement. Référentiels : GET /api/strategies/modeles (chargés à la demande).
import { useEffect, useState } from 'react'
import { useTranslation } from '@/lib/i18n/context'
import { CLES_MODELES, strategieTypes, type CleModele } from '@/lib/strategie-modeles'
import type { ReferentielPropose } from '@/lib/strategie-modeles.server'

export type Depart = { source: 'VIDE' } | { source: 'TYPE'; cle: CleModele } | { source: 'REFERENTIEL'; code: string; exigences: boolean }

export default function StrategieDepart({ value, onChange }: { value: Depart; onChange: (d: Depart) => void }) {
  const { t, locale } = useTranslation()
  const d = t.strategie.depart
  const types = strategieTypes(locale)
  const [refs, setRefs] = useState<ReferentielPropose[] | null>(null)
  const surReferentiel = value.source === 'REFERENTIEL'
  useEffect(() => {
    if (!surReferentiel || refs) return
    fetch('/api/strategies/modeles').then(r => (r.ok ? r.json() : null)).then(x => setRefs(x?.referentiels ?? [])).catch(() => setRefs([]))
  }, [surReferentiel, refs])

  const choix: { id: string; nom: string; desc: string; valeur: Depart }[] = [
    ...CLES_MODELES.map(cle => ({ id: cle as string, nom: types[cle].nom, desc: types[cle].desc, valeur: { source: 'TYPE' as const, cle } })),
    { id: 'REFERENTIEL', nom: d.referentiel, desc: d.referentielDesc, valeur: { source: 'REFERENTIEL', code: '', exigences: false } },
    { id: 'VIDE', nom: d.vide, desc: d.videDesc, valeur: { source: 'VIDE' } },
  ]
  const actif = value.source === 'TYPE' ? value.cle : value.source
  const ref = surReferentiel ? refs?.find(r => r.code === value.code) : undefined
  const apercu = value.source === 'TYPE' ? types[value.cle].axes.map(a => a[0]) : ref?.axes ?? []

  return (
    <fieldset>
      <legend className="mb-2 text-sm font-medium text-gray-700">{d.titre}</legend>
      <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
        {choix.map(c => (
          <label key={c.id} className={`flex cursor-pointer items-start gap-2 rounded-lg border p-3 ${actif === c.id ? 'border-ebios-600 bg-ebios-50' : 'border-gray-200 hover:bg-gray-50'}`}>
            <input type="radio" name="strategie-depart" className="mt-1" checked={actif === c.id} onChange={() => onChange(c.valeur)} />
            <span><span className="block text-sm font-semibold text-gray-900">{c.nom}</span><span className="block text-sm text-gray-600">{c.desc}</span></span>
          </label>
        ))}
      </div>
      {value.source === 'REFERENTIEL' && (
        <div className="mt-3 space-y-2">
          <label className="block text-sm font-medium text-gray-700 sm:max-w-md">{d.choisir}
            <select className="input mt-1 block" required value={value.code} onChange={e => onChange({ ...value, code: e.target.value, exigences: false })}>
              <option value="">{refs ? d.choisirVide : t.strategie.ui.chargement}</option>
              {refs?.map(r => <option key={r.code} value={r.code}>{[r.nom, r.version].filter(Boolean).join(' ')}</option>)}
            </select>
          </label>
          {ref && (ref.exigencesPossibles ? (
            <label className="flex items-center gap-2 text-sm text-gray-700">
              <input type="checkbox" checked={value.exigences} onChange={e => onChange({ ...value, exigences: e.target.checked })} />{d.exigences.replace('{n}', String(ref.exigences))}
            </label>
          ) : <p className="text-sm text-gray-600">{d.exigencesTrop.replace('{n}', String(ref.exigences))}</p>)}
        </div>
      )}
      {apercu.length > 0 && (
        <div className="mt-3 rounded-lg bg-gray-50 p-3" aria-live="polite">
          <p className="text-sm font-medium text-gray-700">{d.apercu.replace('{n}', String(apercu.length))}</p>
          <ol className="mt-1 list-decimal space-y-0.5 pl-5 text-sm text-gray-700">{apercu.map((a, i) => <li key={i}>{a}</li>)}</ol>
          <p className="mt-2 text-sm text-gray-600">{value.source === 'TYPE' && `${d.echeances} `}{d.modifiable}</p>
        </div>
      )}
    </fieldset>
  )
}
