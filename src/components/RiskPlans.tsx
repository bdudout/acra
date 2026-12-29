'use client'

// ─── Plans d'action rattachés à un risque (saisie directe ISO 27005 / 31000) ──
// Panneau compact (déplié sous un risque, phase de traitement) : liste les PLANS
// D'ACTION (objet PlanAction unifié, visible dans /plans-actions) qui réduiront le
// risque actuel → résiduel. Consomme /api/analyses/[id]/risques/[riskId]/plans.

import { useEffect, useState } from 'react'
import { Plus, Trash2, ListChecks } from 'lucide-react'
import { useTranslation } from '@/lib/i18n/context'
import { isApiErrorCode } from '@/lib/api-error'
import ActionsProches, { type ActionProche } from '@/components/ActionsProches'

interface PlanRow { id: string; titre: string; statut: string; priorite: string; echeance?: string | null; porteur?: string | null }
const PLAN_STATUTS = ['A_FAIRE', 'EN_COURS', 'FAIT'] as const
const PLAN_PRIORITES = ['CRITIQUE', 'MAJEUR', 'MODERE'] as const

export default function RiskPlans({ analyseId, orgId, riskId, editable, onCount }: { analyseId: string; /** Organisation de l'analyse ; absente : organisation active. */ orgId?: string; riskId: string; editable: boolean; onCount?: (n: number) => void }) {
  const { t } = useTranslation()
  const m = t.risquesDirects
  const statutLabel = (s: string) => (m.plansStatuts as Record<string, string>)[s] ?? s
  const prioriteLabel = (p: string) => (m.plansPriorites as Record<string, string>)[p] ?? p
  const [rows, setRows] = useState<PlanRow[]>([])
  const [loading, setLoading] = useState(true)
  const [titre, setTitre] = useState('')
  const [statut, setStatut] = useState<string>('A_FAIRE')
  const [priorite, setPriorite] = useState<string>('MAJEUR')
  const [echeance, setEcheance] = useState('')
  const [busy, setBusy] = useState(false)
  // Action ouverte à compléter au lieu d'en créer une (docs/specs/plan-action-unique.md, R1).
  const [aCompleter, setACompleter] = useState<ActionProche | null>(null)
  const [erreur, setErreur] = useState<string | null>(null)
  const [detachee, setDetachee] = useState(false)
  const base = `/api/analyses/${analyseId}/risques/${riskId}/plans`

  async function reload() {
    const d = await fetch(base).then(r => r.ok ? r.json() : { plans: [] }).catch(() => ({ plans: [] }))
    setRows(d.plans ?? []); setLoading(false)
  }
  useEffect(() => { reload() }, []) // eslint-disable-line react-hooks/exhaustive-deps
  // n° 43 : le nombre d'éléments remonte à la ligne du risque (compteur, avertissement) dès qu'il change.
  useEffect(() => { if (!loading) onCount?.(rows.length) }, [loading, rows.length]) // eslint-disable-line react-hooks/exhaustive-deps

  async function ajouter() {
    if (!titre.trim() || busy) return
    setBusy(true); setErreur(null)
    const res = await fetch(base, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ titre, ...(aCompleter ? { completer: aCompleter.id } : { statut, priorite }), ...(echeance ? { echeance } : {}) }),
    }).catch(() => null)
    setBusy(false)
    if (!res || !res.ok) { const d = (await res?.json().catch(() => null)) as { error?: string } | null; setErreur(isApiErrorCode(d?.error) ? t.apiErrors[d.error] : t.plansActions.fiche.erreur); return }
    setTitre(''); setACompleter(null); setStatut('A_FAIRE'); setPriorite('MAJEUR'); setEcheance(''); reload()
  }

  async function majStatut(planId: string, s: string) {
    setRows(prev => prev.map(r => r.id === planId ? { ...r, statut: s } : r))
    setErreur(null)
    const res = await fetch(`${base}/${planId}`, {
      method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ statut: s }),
    }).catch(() => null)
    if (res?.ok) return
    // Refus (action commune à d'autres origines…) : l'écran reprend l'état enregistré.
    const d = (await res?.json().catch(() => null)) as { error?: string } | null
    setErreur(isApiErrorCode(d?.error) ? t.apiErrors[d.error] : t.plansActions.fiche.erreur)
    void reload()
  }

  async function supprimer(planId: string) {
    setErreur(null); setDetachee(false)
    const res = await fetch(`${base}/${planId}`, { method: 'DELETE' }).catch(() => null)
    const d = await res?.json().catch(() => null) as { effet?: string; error?: string } | null
    if (!res?.ok) { setErreur(isApiErrorCode(d?.error) ? t.apiErrors[d.error] : t.plansActions.fiche.erreur); return }
    setDetachee(d?.effet === 'detachee')
    setRows(prev => prev.filter(r => r.id !== planId))
  }

  return (
    <div className="rounded-lg border border-gray-200 dark:border-gray-700 bg-gray-50/60 dark:bg-gray-900/30 p-3">
      <p className="mb-2 flex items-center gap-1.5 text-xs font-semibold text-gray-600 dark:text-gray-300">
        <ListChecks size={14} aria-hidden="true" />{m.plansTitle}
      </p>
      {detachee && <p role="status" className="mb-2 text-xs text-gray-600 dark:text-gray-300">{t.plansActions.detachee}</p>}
      {loading ? <p className="text-xs text-gray-500 dark:text-gray-400">…</p>
        : rows.length === 0 ? <p className="text-xs text-gray-500 dark:text-gray-400 italic mb-2">{m.plansEmpty}</p>
        : (
          <ul className="mb-2 space-y-1">
            {rows.map(r => (
              <li key={r.id} className="flex items-center gap-2 text-xs text-gray-700 dark:text-gray-200">
                <span className="text-ebios-500">›</span>
                <span className="flex-1">{r.titre}</span>
                {r.echeance && <span className="text-gray-500 dark:text-gray-400 tabular-nums">{r.echeance.slice(0, 10)}</span>}
                {editable
                  ? <select value={r.statut} onChange={e => majStatut(r.id, e.target.value)} aria-label={m.plansStatut}
                      className="px-1.5 py-0.5 rounded-lg border border-gray-300 dark:bg-gray-900 dark:border-gray-600 text-[10px]">
                      {PLAN_STATUTS.map(s => <option key={s} value={s}>{statutLabel(s)}</option>)}
                    </select>
                  : <span className="px-1.5 py-0.5 rounded-full text-[10px] font-medium bg-blue-100 text-blue-800 dark:bg-blue-500/15 dark:text-blue-200">{statutLabel(r.statut)}</span>}
                {editable && <button onClick={() => supprimer(r.id)} className="text-gray-500 dark:text-gray-400 hover:text-red-600 p-0.5" aria-label={m.delete}><Trash2 size={13} aria-hidden="true" /></button>}
              </li>
            ))}
          </ul>
        )}
      {editable && (<>
        <div className="grid grid-cols-1 items-end gap-2 sm:grid-cols-[minmax(0,1fr)_auto_auto_auto]">
          <input value={titre} onChange={e => setTitre(e.target.value)} placeholder={m.plansTitrePlaceholder}
            className="min-w-0 w-full px-2 py-1 rounded-lg border border-gray-300 dark:bg-gray-900 dark:border-gray-600 text-xs" />
          {!aCompleter && <><label className="text-[10px] text-gray-500 dark:text-gray-400">{m.plansStatut}
            <select value={statut} onChange={e => setStatut(e.target.value)} className="block mt-0.5 px-1.5 py-1 rounded-lg border border-gray-300 dark:bg-gray-900 dark:border-gray-600 text-xs">
              {PLAN_STATUTS.map(s => <option key={s} value={s}>{statutLabel(s)}</option>)}
            </select>
          </label>
          <label className="text-[10px] text-gray-500 dark:text-gray-400">{m.plansPriorite}
            <select value={priorite} onChange={e => setPriorite(e.target.value)} className="block mt-0.5 px-1.5 py-1 rounded-lg border border-gray-300 dark:bg-gray-900 dark:border-gray-600 text-xs">
              {PLAN_PRIORITES.map(p => <option key={p} value={p}>{prioriteLabel(p)}</option>)}
            </select>
          </label></>}
          <label className="text-[10px] text-gray-500 dark:text-gray-400">{aCompleter ? t.plansActions.fiche.dateSouhaitee : m.plansEcheance}
            <input type="date" value={echeance} onChange={e => setEcheance(e.target.value)} className="block mt-0.5 px-1.5 py-1 rounded-lg border border-gray-300 dark:bg-gray-900 dark:border-gray-600 text-xs" />
          </label>
          <button onClick={ajouter} disabled={busy || !titre.trim()} className="btn-primary text-xs inline-flex items-center gap-1 disabled:opacity-50">
            <Plus size={13} aria-hidden="true" />{aCompleter ? t.plansActions.proches.bouton : m.add}
          </button>
        </div>
        <ActionsProches orgId={orgId} titre={titre} selection={aCompleter} onSelection={setACompleter} />
        {erreur && <p role="alert" className="mt-1 text-sm text-red-700">{erreur}</p>}
      </>)}
    </div>
  )
}
