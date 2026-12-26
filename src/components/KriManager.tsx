'use client'

// ─── Indicateurs clés de risque (KRI) ─────────────────────────────────────────
//
// Définition et suivi des KRI : seuils d'alerte/critique, sens (hausse/baisse),
// fréquence, rattachement à un risque/taxonomie. Chaque relevé recalcule le
// statut (NORMAL/ALERTE/CRITIQUE) et la tendance. Cf. lib/kri.

import { ChevronDown, Trash2, X } from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import { useSearchParams } from 'next/navigation'
import { useTranslation } from '@/lib/i18n/context'
import EnTetePage from '@/components/ui/EnTetePage'
import { taxonomieLabel, type TaxonomieNode } from '@/lib/taxonomie'
import Illustration from '@/components/ui/Illustration'

type KriStatut = 'NORMAL' | 'ALERTE' | 'CRITIQUE' | 'INCONNU'
type KriTendance = 'AMELIORATION' | 'DEGRADATION' | 'STABLE' | 'INCONNU'

interface KriRow {
  id: string; intitule: string; description: string | null; unite: string | null
  sens: 'HAUSSE' | 'BAISSE'; seuilAlerte: number | null; seuilCritique: number | null; frequence: string
  responsable: string | null; taxonomieCode: string | null; riskItemId: string | null; riskIntitule: string | null; actif: boolean
  derniereValeur: number | null; derniereMesureLe: string | null; statut: KriStatut; tendance: KriTendance
  /** Recette n° 35 : incidents de la catégorie du KRI depuis le début de la période (suggestion à confirmer). */
  suggestionIncidents?: { nombre: number; depuis: string } | null
}
interface KriSynthese { total: number; normal: number; alerte: number; critique: number; inconnu: number; enAlerte: number }
interface Mesure { id: string; valeur: number; dateMesure: string; commentaire: string | null }

const STATUT_BADGE: Record<KriStatut, string> = {
  NORMAL: 'bg-green-100 text-green-800 dark:bg-green-500/15 dark:text-green-300',
  ALERTE: 'bg-amber-100 text-amber-800 dark:bg-amber-500/15 dark:text-amber-300',
  CRITIQUE: 'bg-red-100 text-red-800 dark:bg-red-500/20 dark:text-red-300',
  INCONNU: 'bg-gray-100 text-gray-700 dark:bg-gray-700 dark:text-gray-200',
}
// Tendance sémantique (amélioration/dégradation du risque), pas la direction de la valeur.
const TENDANCE_ICON: Record<KriTendance, string> = { AMELIORATION: '↘', DEGRADATION: '↗', STABLE: '→', INCONNU: '·' }
const etiquette = 'block min-w-0 text-sm font-medium text-gray-700'
/** « — Catégorie — » → « Catégorie » : libellé du champ tiré de l'option vide. */
const sansTirets = (x: string) => x.replace(/^[—–-]\s*|\s*[—–-]$/g, '')

const emptyForm = { intitule: '', description: '', unite: '', sens: 'HAUSSE', seuilAlerte: '', seuilCritique: '', frequence: 'MENSUEL', responsable: '', taxonomieCode: '', riskItemId: '' }

export default function KriManager({ canDefine, canMeasure }: { canDefine: boolean; canMeasure: boolean }) {
  const { t, locale } = useTranslation()
  const k = t.kri
  const [data, setData] = useState<{ kris: KriRow[]; synthese: KriSynthese } | null>(null)
  const [loading, setLoading] = useState(true)
  const [taxo, setTaxo] = useState<TaxonomieNode[]>([])
  const [risks, setRisks] = useState<{ id: string; intitule: string }[]>([])
  const [showForm, setShowForm] = useState(false)
  const [editing, setEditing] = useState<string | null>(null)
  const [form, setForm] = useState({ ...emptyForm })
  const [expanded, setExpanded] = useState<string | null>(null)
  const [mesures, setMesures] = useState<Record<string, Mesure[]>>({})
  const [mesureForm, setMesureForm] = useState<{ valeur: string; commentaire: string }>({ valeur: '', commentaire: '' })
  const [err, setErr] = useState<string | null>(null)
  // Filtre par statut piloté par l'URL (deep-link depuis le pilotage : ?statut=ALERTE|CRITIQUE).
  const searchParams = useSearchParams()
  const initialStatut = (searchParams.get('statut') || '').toUpperCase()
  const [filtreStatut, setFiltreStatut] = useState<string>(['ALERTE', 'CRITIQUE', 'NORMAL', 'INCONNU'].includes(initialStatut) ? initialStatut : '')

  const tr = useMemo(() => (key: string) => key.split('.').reduce<unknown>((o, kk) => (o as Record<string, unknown>)?.[kk], t) as string ?? '', [t])

  async function reload() {
    const [kk, tt, rr] = await Promise.all([
      fetch('/api/kri').then(x => x.ok ? x.json() : { kris: [], synthese: null }),
      fetch('/api/taxonomie').then(x => x.ok ? x.json() : { taxonomie: [] }),
      fetch('/api/risk-items?vue=options').then(x => x.ok ? x.json() : { risks: [] }),
    ])
    setData({ kris: kk.kris ?? [], synthese: kk.synthese ?? { total: 0, normal: 0, alerte: 0, critique: 0, inconnu: 0, enAlerte: 0 } })
    setTaxo(tt.taxonomie ?? []); setRisks((rr.risks ?? []).map((r: { id: string; intitule: string }) => ({ id: r.id, intitule: r.intitule })))
    setLoading(false)
  }
  useEffect(() => { reload() }, []) // eslint-disable-line react-hooks/exhaustive-deps

  const fmt = (n: number | null) => n == null ? '—' : new Intl.NumberFormat(locale).format(n)
  const suggestionTexte = (sg: { nombre: number; depuis: string }) => k.suggestionIncidents.replace('{n}', String(sg.nombre)).replace('{date}', new Date(sg.depuis).toLocaleDateString(locale, { timeZone: 'UTC' }))
  const errMsg = (code: string | undefined) => (code && (k.errors as Record<string, string>)[code]) || k.errors.erreur

  function openCreate() { setEditing(null); setForm({ ...emptyForm }); setShowForm(true); setErr(null) }
  function openEdit(row: KriRow) {
    setEditing(row.id); setShowForm(true); setErr(null)
    setForm({
      intitule: row.intitule, description: row.description ?? '', unite: row.unite ?? '', sens: row.sens,
      seuilAlerte: row.seuilAlerte == null ? '' : String(row.seuilAlerte), seuilCritique: row.seuilCritique == null ? '' : String(row.seuilCritique), frequence: row.frequence,
      responsable: row.responsable ?? '', taxonomieCode: row.taxonomieCode ?? '', riskItemId: row.riskItemId ?? '',
    })
  }

  async function submit() {
    setErr(null)
    const body = {
      ...form,
      seuilAlerte: form.seuilAlerte === '' ? '' : Number(form.seuilAlerte),
      seuilCritique: form.seuilCritique === '' ? '' : Number(form.seuilCritique),
      taxonomieCode: form.taxonomieCode || null, riskItemId: form.riskItemId || null,
    }
    const res = await fetch(editing ? `/api/kri/${editing}` : '/api/kri', {
      method: editing ? 'PATCH' : 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
    })
    if (res.ok) { setShowForm(false); reload() }
    else { const d = await res.json().catch(() => ({})); setErr(errMsg(d.error)) }
  }

  async function remove(id: string) {
    if (!confirm(k.confirmDelete)) return
    const res = await fetch(`/api/kri/${id}`, { method: 'DELETE' })
    if (res.ok) reload()
  }

  async function toggleExpand(id: string) {
    if (expanded === id) { setExpanded(null); return }
    // Recette n° 35 : mesure pré-remplie avec le nombre d'incidents de la catégorie — enregistrée seulement sur confirmation.
    const sug = data?.kris.find(x => x.id === id)?.suggestionIncidents
    setExpanded(id); setErr(null)
    setMesureForm(sug ? { valeur: String(sug.nombre), commentaire: suggestionTexte(sug) } : { valeur: '', commentaire: '' })
    const res = await fetch(`/api/kri/${id}`)
    if (res.ok) { const d = await res.json(); setMesures(m => ({ ...m, [id]: d.mesures ?? [] })) }
  }

  async function addMesure(id: string) {
    setErr(null)
    const res = await fetch(`/api/kri/${id}/mesures`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ valeur: mesureForm.valeur === '' ? '' : Number(mesureForm.valeur), commentaire: mesureForm.commentaire }),
    })
    if (res.ok) { setMesureForm({ valeur: '', commentaire: '' }); await reload(); const d = await fetch(`/api/kri/${id}`).then(x => x.json()); setMesures(m => ({ ...m, [id]: d.mesures ?? [] })) }
    else { const d = await res.json().catch(() => ({})); setErr(errMsg(d.error)) }
  }

  if (loading) return <p className="py-8 text-center text-base text-gray-600">{t.loading}</p>
  const s = data!.synthese

  return (
    <div>
      <EnTetePage titre={k.title} sousTitre={<p className="max-w-3xl">{k.subtitle}</p>}
        actions={canDefine && <button type="button" onClick={openCreate} className="btn-primary text-sm">{k.newBtn}</button>} />

      {/* KPI */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 mb-6">
        <Tile label={k.total} value={s.total} />
        <Tile label={k.kpiCritiques} value={s.critique} tone={s.critique > 0 ? 'red' : undefined} />
        <Tile label={k.kpiAlertes} value={s.alerte} tone={s.alerte > 0 ? 'amber' : undefined} />
        <Tile label={k.kpiNormaux} value={s.normal} />
      </div>

      {showForm && (
        <div className="card p-4 mb-6">
          <p className="mb-3 text-xl font-semibold text-gray-900">{editing ? k.editTitle : k.newTitle}</p>
          {err && <p className="mb-2 text-sm text-red-700">{err}</p>}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <label className={etiquette}><span>{k.intitulePlaceholder}</span>
              <input className="input mt-1 w-full text-base" value={form.intitule} onChange={e => setForm(f => ({ ...f, intitule: e.target.value }))} />
            </label>
            <label className={etiquette}><span>{k.unitePlaceholder}</span>
              <input className="input mt-1 w-full text-base" value={form.unite} onChange={e => setForm(f => ({ ...f, unite: e.target.value }))} />
            </label>
            <label className={etiquette}><span>{k.sens}</span>
              <select className="input mt-1 w-full text-base" value={form.sens} onChange={e => setForm(f => ({ ...f, sens: e.target.value }))}>
                <option value="HAUSSE">{k.sensLabels.HAUSSE}</option>
                <option value="BAISSE">{k.sensLabels.BAISSE}</option>
              </select>
            </label>
            <label className={etiquette}><span>{k.frequence}</span>
              <select className="input mt-1 w-full text-base" value={form.frequence} onChange={e => setForm(f => ({ ...f, frequence: e.target.value }))}>
                {(['MENSUEL', 'TRIMESTRIEL', 'SEMESTRIEL', 'ANNUEL'] as const).map(fr => <option key={fr} value={fr}>{k.frequenceLabels[fr]}</option>)}
              </select>
            </label>
            <label className={etiquette}><span>{k.seuilAlerte}</span>
              <input type="number" className="input mt-1 w-full text-base" value={form.seuilAlerte} onChange={e => setForm(f => ({ ...f, seuilAlerte: e.target.value }))} />
            </label>
            <label className={etiquette}><span>{k.seuilCritique}</span>
              <input type="number" className="input mt-1 w-full text-base" value={form.seuilCritique} onChange={e => setForm(f => ({ ...f, seuilCritique: e.target.value }))} />
            </label>
            <label className={etiquette}><span>{k.responsablePlaceholder}</span>
              <input className="input mt-1 w-full text-base" value={form.responsable} onChange={e => setForm(f => ({ ...f, responsable: e.target.value }))} />
            </label>
            <label className={etiquette}><span>{sansTirets(k.categorieNone)}</span>
              <select className="input mt-1 w-full text-base" value={form.taxonomieCode} onChange={e => setForm(f => ({ ...f, taxonomieCode: e.target.value }))}>
                <option value="">{k.categorieNone}</option>
                {taxo.map(c => <option key={c.code} value={c.code}>{taxonomieLabel(c, tr)}</option>)}
              </select>
            </label>
            <label className={`${etiquette} sm:col-span-2`}><span>{sansTirets(k.riskNone)}</span>
              <select className="input mt-1 w-full text-base" value={form.riskItemId} onChange={e => setForm(f => ({ ...f, riskItemId: e.target.value }))}>
                <option value="">{k.riskNone}</option>
                {risks.map(r => <option key={r.id} value={r.id}>{r.intitule}</option>)}
              </select>
            </label>
          </div>
          <div className="flex gap-2 mt-3">
            <button onClick={submit} className="btn-primary text-sm">{editing ? k.save : k.add}</button>
            <button onClick={() => setShowForm(false)} className="btn-secondary text-sm">{k.cancel}</button>
          </div>
        </div>
      )}

      {filtreStatut && (
        <div className="mb-3 flex items-center gap-2 text-sm">
          <span className="px-2 py-0.5 rounded-full bg-ebios-100 text-ebios-800 dark:bg-ebios-500/15 dark:text-ebios-300 font-medium">
            {(k.statutLabels as Record<string, string> | undefined)?.[filtreStatut] ?? filtreStatut}
          </span>
          <button onClick={() => setFiltreStatut('')} className="inline-flex items-center gap-1 min-h-6 text-gray-700 hover:text-gray-900 pointer-coarse:min-h-11"><X size={14} aria-hidden="true" /> {k.clearFilter}</button>
        </div>
      )}
      {(() => { const visible = filtreStatut ? data!.kris.filter(r => r.statut === filtreStatut) : data!.kris; return visible.length === 0 ? <div className="py-6 text-center text-base text-gray-600"><Illustration id={data!.kris.length > 0 ? 'V12' : 'V11'} />{k.empty}</div> : (
        <div className="space-y-2">
          {visible.map(row => (
            <div key={row.id} className="card overflow-hidden">
              {/* Intitulé d'abord, puis statut, valeur et tendance alignés ; sur téléphone, l'un sous l'autre. */}
              <div className="grid items-center gap-x-6 gap-y-2 px-4 py-3 md:grid-cols-[minmax(0,1fr)_7rem_11rem_auto]">
                <button type="button" onClick={() => toggleExpand(row.id)} aria-expanded={expanded === row.id} className="flex min-h-11 min-w-0 items-start gap-2 text-left">
                  <ChevronDown size={18} aria-hidden="true" className={`mt-1 shrink-0 text-gray-600 ${expanded === row.id ? '' : '-rotate-90'}`} />
                  <span className="min-w-0 wrap-break-word">
                    <span className="block text-base font-semibold text-gray-900">{row.intitule}</span>
                    {row.riskIntitule && <span className="block text-sm text-gray-600">{row.riskIntitule}</span>}
                  </span>
                </button>
                <span className="flex flex-wrap gap-1 max-md:pl-6">
                  <span className={`rounded-full px-2 py-0.5 text-sm font-medium ${STATUT_BADGE[row.statut]}`}>{k.statutLabels[row.statut]}</span>
                  {!row.actif && <span className="rounded-full bg-gray-200 px-2 py-0.5 text-sm font-medium text-gray-700">{t.referentiels.inactif}</span>}
                </span>
                <span className="text-gray-900 max-md:pl-6">
                  <span className="block text-base font-semibold tabular-nums">{fmt(row.derniereValeur)}{row.unite ? ` ${row.unite}` : ''}</span>
                  {/* Sens du risque (amélioration ou dégradation), écrit en toutes lettres. */}
                  <span className="block text-sm text-gray-700"><span aria-hidden="true">{TENDANCE_ICON[row.tendance]} </span><span>{k.tendanceLabels[row.tendance]}</span></span>
                </span>
                {canDefine && <span className="flex items-center gap-1 max-md:pl-4">
                  <button type="button" onClick={() => openEdit(row)} aria-label={`${k.edit} — ${row.intitule}`} className="min-h-9 rounded-lg px-2 text-sm font-medium text-ebios-700 hover:bg-gray-100 pointer-coarse:min-h-11">{k.edit}</button>
                  <button type="button" onClick={() => remove(row.id)} aria-label={`${t.delete} — ${row.intitule}`} title={t.delete} className="inline-flex size-9 items-center justify-center rounded-lg text-gray-600 hover:bg-gray-100 hover:text-red-700 pointer-coarse:size-11"><Trash2 size={16} aria-hidden="true" /></button>
                </span>}
              </div>
              {expanded === row.id && (
                <div className="border-t border-gray-200 bg-gray-50 px-4 py-4">
                  <p className="mb-3 text-sm text-gray-700">
                    {k.sens}: {k.sensLabels[row.sens]} · {k.seuilAlerte} {fmt(row.seuilAlerte)} · {k.seuilCritique} {fmt(row.seuilCritique)}
                    {row.responsable ? ` · ${row.responsable}` : ''}
                    {(row.seuilAlerte == null || row.seuilCritique == null) && <span role="status" className="ml-2 rounded-full bg-amber-100 px-2 py-0.5 text-amber-900 dark:bg-amber-900/40 dark:text-amber-100">{k.thresholdsTbd}</span>}
                  </p>
                  {canMeasure && row.suggestionIncidents && (
                    <p role="status" className="mb-2 text-sm text-gray-900">{suggestionTexte(row.suggestionIncidents)} — {k.suggestionAConfirmer}</p>
                  )}
                  {canMeasure && (
                    <div className="flex flex-wrap items-center gap-2 mb-3">
                      <input type="number" className="input w-28 text-base" aria-label={k.valeurPlaceholder} placeholder={k.valeurPlaceholder} value={mesureForm.valeur} onChange={e => setMesureForm(m => ({ ...m, valeur: e.target.value }))} />
                      <input className="input min-w-32 flex-1 text-base" aria-label={k.commentairePlaceholder} placeholder={k.commentairePlaceholder} value={mesureForm.commentaire} onChange={e => setMesureForm(m => ({ ...m, commentaire: e.target.value }))} />
                      <button type="button" onClick={() => addMesure(row.id)} className="btn-secondary min-h-10 text-sm">{k.addMesure}</button>
                    </div>
                  )}
                  {err && expanded === row.id && <p className="mb-2 text-sm text-red-700">{err}</p>}
                  {(mesures[row.id]?.length ?? 0) === 0 ? <p className="text-sm text-gray-600">{k.aucuneMesure}</p> : (
                    <ul className="text-sm space-y-1">
                      {mesures[row.id].map(m => (
                        <li key={m.id} className="flex flex-wrap items-baseline gap-x-3">
                          <span className="w-24 text-gray-600">{new Date(m.dateMesure).toLocaleDateString(locale)}</span>
                          <span className="font-medium tabular-nums text-gray-900">{fmt(m.valeur)}{row.unite ? ` ${row.unite}` : ''}</span>
                          {m.commentaire && <span className="min-w-0 text-gray-700 wrap-break-word">— {m.commentaire}</span>}
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              )}
            </div>
          ))}
        </div>
      ) })()}
    </div>
  )
}

function Tile({ label, value, tone }: { label: string; value: number | string; tone?: 'red' | 'amber' }) {
  const color = tone === 'red' ? 'text-red-700' : tone === 'amber' ? 'text-amber-800' : 'text-gray-900'
  return (
    <div className="card p-4">
      <p className="text-sm text-gray-600">{label}</p>
      <p className={`text-2xl font-bold tabular-nums ${color}`}>{value}</p>
    </div>
  )
}
