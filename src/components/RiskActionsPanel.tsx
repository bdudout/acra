'use client'

import { useEffect, useState } from 'react'
import { useTranslation } from '@/lib/i18n/context'
import { apiErrorMessage, isApiErrorCode } from '@/lib/api-error'
import { RISK_ACTION_STATUTS, ACTION_PRIORITES, DEFAULT_ACTION_DELAIS_MOIS, defaultEcheanceForPriorite, ACTION_PRIORITE_BADGE as PRIORITE_BADGE, type ActionDelaisMois } from '@/lib/risk-action'
import { suggestionsFromValues } from '@/lib/form-defaults'
import ResponsableInput from '@/components/ResponsableInput'
import ActionsProches, { type ActionProche } from '@/components/ActionsProches'

export interface ActionsSummary {
  total: number; faits: number; enCours: number; aFaire: number; enRetard: number; tauxAvancement: number
}
interface Action {
  id: string; intitule: string; description: string | null; responsable: string | null
  echeance: string | null; statut: string; statutEffectif: string; priorite?: string
  /** L'action sert aussi ailleurs : ici, on ne fait que la retirer du risque. */
  partagee?: boolean
}
type Form = { intitule: string; responsable: string; echeance: string; statut: string; priorite: string }
const EMPTY: Form = { intitule: '', responsable: '', echeance: '', statut: 'A_FAIRE', priorite: 'MAJEUR' }

const STATUT_BADGE: Record<string, string> = {
  A_FAIRE: 'bg-gray-100 text-gray-600 dark:bg-gray-700 dark:text-gray-300',
  EN_COURS: 'bg-blue-100 text-blue-700 dark:bg-blue-500/15 dark:text-blue-300',
  FAIT: 'bg-green-100 text-green-800 dark:bg-green-500/15 dark:text-green-300',
  EN_RETARD: 'bg-red-100 text-red-800 dark:bg-red-500/20 dark:text-red-300',
}

// Plan d'action d'un risque du registre : liste + création/édition inline.
// `onChange` remonte au parent pour rafraîchir la synthèse d'avancement.
export default function RiskActionsPanel({ riskId, orgId, canEdit, onChange }: { riskId: string; /** Organisation du risque ; absente : organisation active. */ orgId?: string; canEdit: boolean; onChange: () => void }) {
  const { t, locale } = useTranslation()
  const a = t.riskActions
  const [actions, setActions] = useState<Action[]>([])
  const [loading, setLoading] = useState(true)
  const [form, setForm] = useState<Form>(EMPTY)
  const [editId, setEditId] = useState<string | null>(null)
  const [showForm, setShowForm] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  // Délais d'échéance par défaut (mois) de l'org, et si l'échéance courante est auto.
  const [delais, setDelais] = useState<ActionDelaisMois>(DEFAULT_ACTION_DELAIS_MOIS)
  const [echeanceAuto, setEcheanceAuto] = useState(true)
  // Action ouverte à compléter au lieu d'en créer une (docs/specs/plan-action-unique.md, R1).
  const [aCompleter, setACompleter] = useState<ActionProche | null>(null)
  const [detachee, setDetachee] = useState(false)
  const [refus, setRefus] = useState<string | null>(null)

  async function reload() {
    const d = await fetch(`/api/risk-items/${riskId}/actions`).then(x => x.ok ? x.json() : { actions: [] })
    setActions(d.actions ?? []); setLoading(false)
  }
  useEffect(() => { reload() }, []) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    fetch('/api/config/action-delais').then(r => r.ok ? r.json() : null).then(d => { if (d?.delais) setDelais(d.delais) }).catch(() => {})
  }, [])

  // Ouvre le formulaire d'ajout avec une échéance pré-calculée depuis la priorité par défaut.
  function openAdd() {
    setForm({ ...EMPTY, echeance: defaultEcheanceForPriorite('MAJEUR', delais) }); setEcheanceAuto(true); setEditId(null); setShowForm(true); setError(null); setACompleter(null)
  }
  // Changer la priorité recalcule l'échéance TANT QUE l'utilisateur ne l'a pas fixée à la main.
  function changePriorite(p: string) {
    setForm(f => ({ ...f, priorite: p, echeance: echeanceAuto ? defaultEcheanceForPriorite(p, delais) : f.echeance }))
  }
  function changeEcheance(v: string) { setForm(f => ({ ...f, echeance: v })); setEcheanceAuto(false) }

  function err(code: string) { return (a.errors as Record<string, string>)[code] ?? apiErrorMessage(code, t, code) }

  async function submit() {
    if (!form.intitule.trim()) { setError(err('intitule_requis')); return }
    setBusy(true); setError(null)
    // Échéance calculée d'office : elle n'est pas une date souhaitée pour l'action complétée.
    const payload = aCompleter
      ? { intitule: form.intitule, completer: aCompleter.id, ...(!echeanceAuto && form.echeance ? { echeance: form.echeance } : {}) }
      : { intitule: form.intitule, responsable: form.responsable || null, echeance: form.echeance || null, statut: form.statut, priorite: form.priorite }
    const res = await fetch(editId ? `/api/risk-items/${riskId}/actions/${editId}` : `/api/risk-items/${riskId}/actions`, {
      method: editId ? 'PATCH' : 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload),
    })
    const data = await res.json().catch(() => ({}))
    setBusy(false)
    if (!res.ok) { setError(err(data.error ?? 'erreur')); return }
    setForm(EMPTY); setEditId(null); setACompleter(null); setShowForm(false); reload(); onChange()
  }
  function startEdit(x: Action) {
    setACompleter(null); setEditId(x.id); setShowForm(true); setError(null); setEcheanceAuto(false)
    setForm({ intitule: x.intitule, responsable: x.responsable ?? '', echeance: x.echeance ? x.echeance.slice(0, 10) : '', statut: x.statut, priorite: x.priorite ?? 'MAJEUR' })
  }
  async function remove({ id, partagee }: Action) {
    if (!confirm(partagee ? a.confirmDetach : a.confirmDelete)) return
    setRefus(null); setDetachee(false)
    const res = await fetch(`/api/risk-items/${riskId}/actions/${id}`, { method: 'DELETE' }).catch(() => null)
    const d = await res?.json().catch(() => null) as { effet?: string; error?: string } | null
    if (!res?.ok) { setRefus(isApiErrorCode(d?.error) ? t.apiErrors[d.error] : t.plansActions.fiche.erreur); return }
    setDetachee(d?.effet === 'detachee'); reload(); onChange()
  }

  const inp = 'px-2 py-1.5 rounded-lg border border-gray-300 dark:bg-gray-900 dark:border-gray-600 text-sm'
  // Autocomplétion du responsable à partir des actions déjà saisies sur ce risque.
  const responsableSug = suggestionsFromValues(actions.map(x => x.responsable))

  return (
    <div>
      {detachee && <p role="status" className="mb-2 text-xs text-gray-600 dark:text-gray-300">{t.plansActions.detachee}</p>}
      {refus && <p role="alert" className="mb-2 text-sm text-red-700">{refus}</p>}
      <div className="flex items-center justify-between mb-2">
        <p className="text-sm font-semibold text-gray-700 dark:text-gray-200">{a.title}</p>
        {canEdit && !showForm && <button onClick={openAdd} className="btn-secondary text-xs">{a.addBtn}</button>}
      </div>

      {canEdit && showForm && (
        <div className="rounded-lg border border-gray-200 dark:border-gray-700 p-3 mb-3 space-y-2">
          {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
          <input value={form.intitule} onChange={e => setForm(f => ({ ...f, intitule: e.target.value }))} placeholder={a.intitulePlaceholder} className={`${inp} w-full`} />
          {!editId && <ActionsProches orgId={orgId} titre={form.intitule} selection={aCompleter} onSelection={setACompleter} />}
          <div className="flex flex-wrap gap-2 items-center">
            {!aCompleter && <>
            <ResponsableInput value={form.responsable} onChange={v => setForm(f => ({ ...f, responsable: v }))} placeholder={a.responsablePlaceholder} suggestions={responsableSug} className={inp} />
            <select value={form.priorite} onChange={e => changePriorite(e.target.value)} className={inp} aria-label={a.priorite}>
              {ACTION_PRIORITES.map(p => <option key={p} value={p}>{(a.priorites as Record<string, string>)[p] ?? p}</option>)}
            </select>
            </>}
            {aCompleter
              ? <label className="flex flex-wrap items-center gap-2 text-sm text-gray-700">{t.plansActions.fiche.dateSouhaitee}<input type="date" value={echeanceAuto ? '' : form.echeance} onChange={e => changeEcheance(e.target.value)} className={inp} /></label>
              : <input type="date" value={form.echeance} onChange={e => changeEcheance(e.target.value)} className={inp} aria-label={a.echeance} />}
            {!aCompleter && <select value={form.statut} onChange={e => setForm(f => ({ ...f, statut: e.target.value }))} className={inp}>
              {RISK_ACTION_STATUTS.map(s => <option key={s} value={s}>{(a.statuts as Record<string, string>)[s] ?? s}</option>)}
            </select>}
            <button onClick={submit} disabled={busy} className="btn-primary text-xs disabled:opacity-50">{editId ? a.save : aCompleter ? t.plansActions.proches.bouton : a.add}</button>
            <button onClick={() => { setShowForm(false); setEditId(null); setError(null); setACompleter(null) }} className="text-xs text-gray-500 hover:text-gray-700">{a.cancel}</button>
          </div>
        </div>
      )}

      {loading ? <p className="text-sm text-gray-600">…</p>
        : actions.length === 0 ? <p className="text-sm text-gray-600">{a.empty}</p>
        : (
          <ul className="space-y-1.5">
            {actions.map(x => (
              <li key={x.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm">
                <span className={`text-sm px-1.5 py-0.5 rounded-full font-medium ${STATUT_BADGE[x.statutEffectif] ?? STATUT_BADGE.A_FAIRE}`}>{(a.statuts as Record<string, string>)[x.statutEffectif] ?? x.statutEffectif}</span>
                <span className="min-w-0 flex-1 basis-48 text-gray-700 dark:text-gray-200 wrap-break-word">{x.intitule}</span>
                {x.priorite && <span className={`text-sm px-1.5 py-0.5 rounded-full font-medium ${PRIORITE_BADGE[x.priorite] ?? PRIORITE_BADGE.MAJEUR}`}>{(a.priorites as Record<string, string>)[x.priorite] ?? x.priorite}</span>}
                {x.responsable && <span className="text-sm text-gray-600">{x.responsable}</span>}
                {x.echeance && <span className="text-sm text-gray-600">{new Date(x.echeance).toLocaleDateString(locale, { timeZone: 'UTC' })}</span>}
                {canEdit && <>
                  <button onClick={() => startEdit(x)} className="min-h-6 text-sm text-ebios-700 hover:underline pointer-coarse:min-h-11">{a.edit}</button>
                  <button onClick={() => remove(x)} className="min-h-6 text-sm text-red-700 hover:underline pointer-coarse:min-h-11">{a.delete}</button>
                </>}
              </li>
            ))}
          </ul>
        )}
    </div>
  )
}
