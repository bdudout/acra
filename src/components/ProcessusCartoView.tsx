'use client'

// ─── Processus de cartographie des risques (lecture + édition gouvernance) ───
// Étapes numérotées (c'est une séquence), statut de revue de la cartographie
// (dernière mise à jour du registre + périodicité), et édition du texte par la
// gouvernance (PUT /api/cartographie/processus ; « défaut » = objet vide).

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { useTranslation } from '@/lib/i18n/context'
import { PERIODICITES, type ProcessusCarto, type Periodicite } from '@/lib/processus-carto'

export interface ProcessusFaits { derniereMaj: string | null; prochaineRevue: string | null; statut: 'JAMAIS' | 'A_JOUR' | 'BIENTOT' | 'EN_RETARD'; nbRisques: number }

const TON: Record<ProcessusFaits['statut'], string> = {
  JAMAIS: 'bg-gray-100 text-gray-700 dark:bg-gray-800 dark:text-gray-200',
  A_JOUR: 'bg-green-50 text-green-800 dark:bg-green-500/10 dark:text-green-200',
  BIENTOT: 'bg-amber-50 text-amber-800 dark:bg-amber-500/10 dark:text-amber-200',
  EN_RETARD: 'bg-red-50 text-red-800 dark:bg-red-500/10 dark:text-red-200',
}
const field = 'mt-1 block w-full rounded-lg border border-gray-300 bg-white px-2 py-1.5 text-sm dark:bg-gray-800 dark:border-gray-600'

export default function ProcessusCartoView({ processus, faits, canEdit }: { processus: ProcessusCarto; faits: ProcessusFaits; canEdit: boolean }) {
  const { t, locale } = useTranslation()
  const p = t.processusCarto
  const router = useRouter()
  const [edit, setEdit] = useState<ProcessusCarto | null>(null)
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState<string | null>(null)
  const fmt = (iso: string | null) => (iso ? new Date(iso).toLocaleDateString(locale) : p.never)

  async function put(body: object) {
    setBusy(true); setMsg(null)
    const res = await fetch('/api/cartographie/processus', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }).catch(() => null)
    setBusy(false)
    if (!res || !res.ok) { setMsg(p.error.replace('{error}', String(res?.status ?? '—'))); return }
    setMsg(p.saved); setEdit(null); router.refresh()
  }

  const shown = edit ?? processus
  return (
    <div className="space-y-6">
      <section className={`rounded-xl px-4 py-3 ${TON[faits.statut]}`} role="status">
        <p className="text-base font-semibold">{(p.statuts as Record<string, string>)[faits.statut]}</p>
        <dl className="mt-2 flex flex-wrap gap-x-8 gap-y-2 text-sm">
          <div><dt>{p.derniereMaj}</dt><dd className="font-semibold">{fmt(faits.derniereMaj)}</dd></div>
          <div><dt>{p.prochaineRevue}</dt><dd className="font-semibold">{fmt(faits.prochaineRevue)}</dd></div>
          <div><dt>{p.periodicite}</dt><dd className="font-semibold">{(p.periodicites as Record<string, string>)[processus.periodicite]}</dd></div>
        </dl>
        <p className="mt-2 text-sm">{p.nbRisques.replace('{n}', String(faits.nbRisques))}</p>
      </section>

      <section className="card p-6">
        {edit ? (
          <label className="block max-w-[68ch] text-sm text-gray-700">{p.introductionLabel}
            <textarea aria-label={p.introductionLabel} rows={3} value={edit.introduction ?? ''} onChange={e => setEdit({ ...edit, introduction: e.target.value })} className={field} />
          </label>
        ) : <p className="max-w-[68ch] text-base text-gray-700">{processus.introduction ?? p.introDefault}</p>}

        {edit && (
          <label className="mt-3 block max-w-xs text-sm text-gray-700">{p.periodicite}
            <select aria-label={p.periodicite} value={edit.periodicite} onChange={e => setEdit({ ...edit, periodicite: e.target.value as Periodicite })} className={field}>
              {PERIODICITES.map(x => <option key={x} value={x}>{(p.periodicites as Record<string, string>)[x]}</option>)}
            </select>
          </label>
        )}

        <ol className="mt-6 space-y-6">
          {shown.etapes.map((e, i) => (
            <li key={e.key} className="flex gap-4">
              <span aria-hidden="true" className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-ebios-100 text-sm font-semibold text-ebios-800 dark:bg-ebios-900/40 dark:text-ebios-200">{i + 1}</span>
              <div className="min-w-0 max-w-[68ch] flex-1">
                {edit ? (
                  <div className="grid gap-3 sm:grid-cols-2">
                    <label className="block text-sm text-gray-700 sm:col-span-2"><span>{p.titreEtape}</span>
                      <input aria-label={`${processus.etapes[i].titre} — ${p.titreEtape}`} value={e.titre} onChange={ev => setEdit({ ...edit, etapes: edit.etapes.map(x => x.key === e.key ? { ...x, titre: ev.target.value } : x) })} className={field} />
                    </label>
                    <label className="block text-sm text-gray-700 sm:col-span-2"><span>{p.descriptionEtape}</span>
                      <textarea rows={3} aria-label={`${processus.etapes[i].titre} — ${p.descriptionEtape}`} value={e.description} onChange={ev => setEdit({ ...edit, etapes: edit.etapes.map(x => x.key === e.key ? { ...x, description: ev.target.value } : x) })} className={field} />
                    </label>
                    <label className="block text-sm text-gray-700"><span>{p.responsable}</span>
                      <input aria-label={`${processus.etapes[i].titre} — ${p.responsable}`} value={e.responsable ?? ''} onChange={ev => setEdit({ ...edit, etapes: edit.etapes.map(x => x.key === e.key ? { ...x, responsable: ev.target.value } : x) })} className={field} />
                    </label>
                    <label className="block text-sm text-gray-700"><span>{p.frequence}</span>
                      <input aria-label={`${processus.etapes[i].titre} — ${p.frequence}`} value={e.frequence ?? ''} onChange={ev => setEdit({ ...edit, etapes: edit.etapes.map(x => x.key === e.key ? { ...x, frequence: ev.target.value } : x) })} className={field} />
                    </label>
                  </div>
                ) : (
                  <>
                    <h2 className="text-xl font-semibold text-gray-900">{e.titre}</h2>
                    <p className="mt-1 text-base text-gray-700">{e.description}</p>
                    {(e.responsable || e.frequence) && (
                      <p className="mt-1 text-sm text-gray-600">{[e.responsable && `${p.responsable} : ${e.responsable}`, e.frequence && `${p.frequence} : ${e.frequence}`].filter(Boolean).join(' · ')}</p>
                    )}
                  </>
                )}
              </div>
            </li>
          ))}
        </ol>

        {canEdit ? (
          <div className="mt-5 flex flex-wrap items-center gap-2">
            {edit ? (
              <>
                <button type="button" disabled={busy} onClick={() => put(edit)} className="btn-primary text-sm disabled:opacity-50">{p.save}</button>
                <button type="button" onClick={() => setEdit(null)} className="btn-secondary text-sm">{p.cancel}</button>
                <button type="button" disabled={busy} onClick={() => put({})} className="min-h-6 text-sm text-gray-700 underline pointer-coarse:min-h-11">{p.reset}</button>
              </>
            ) : <button type="button" onClick={() => { setMsg(null); setEdit(processus) }} className="btn-secondary text-sm">{p.edit}</button>}
            {msg && <span role="status" className="text-sm text-gray-700">{msg}</span>}
          </div>
        ) : <p className="mt-6 text-sm text-gray-600">{p.readOnly}</p>}
      </section>
    </div>
  )
}
