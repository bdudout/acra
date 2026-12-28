'use client'

// ─── Déclaration réglementaire d'un incident (DORA, NIS2, CRA, RGPD, SEC, NYDFS, HIPAA, interne…) ────────────────────────
// Un seul écran par incident : pour chaque autorité applicable, ses phases (échéance, statut), la case « formalisée en interne »
// avec la date de dépôt (qui arrête les relances), la référence de l'accusé et l'export JSON d'aide à la déclaration. DORA : champs
// de l'annexe I de l'ITS 2025/302 à compléter. ACRA ne transmet rien : l'entité dépose auprès de l'autorité compétente.

import { useEffect, useState, type ReactNode } from 'react'
import Link from 'next/link'
import { AlertTriangle, Download, X } from 'lucide-react'
import { useTranslation } from '@/lib/i18n/context'
import { fieldsOfStage, isMandatoryAt, NIS2_REPONSES, nis2Rubriques, RGPD_FIELDS, type DeclarationValue, type DoraItsField, type DoraStage } from '@/lib/incident-declaration'
import type { HorlogeRegimeJson } from '@/components/NotificationsPanel'
import { echeanceAffichee } from '@/lib/notification-regimes'
import { incidentTypeByKey } from '@/lib/incident-types-catalogue'
import RegimeInfoBlock from '@/components/RegimeInfoBlock'
import SectionRepliable from '@/components/ui/SectionRepliable'
import { useModalA11y } from '@/lib/use-modal-a11y'

export interface DeclarationIncidentView {
  id: string; intitule: string
  dora?: { classe: string; echeances: { phase: string; echeance: string | null; statut: string; soumiseLe: string | null }[] } | null
  horloges: HorlogeRegimeJson[]
  attributs?: { significatif?: boolean; donneesPersonnelles?: boolean; contractuel?: boolean; regimes?: string[] }
  catalogueKey?: string | null
}
export interface RegimeDisponible { code: string; label?: string; labelKey?: string; autorite?: string }

const DORA_FIELD: Record<string, 'doraInitialeSoumiseLe' | 'doraIntermediaireSoumiseLe' | 'doraFinaleSoumiseLe'> = { INITIALE: 'doraInitialeSoumiseLe', INTERMEDIAIRE: 'doraIntermediaireSoumiseLe', FINALE: 'doraFinaleSoumiseLe' }
const DORA_STAGE: Record<string, DoraStage> = { INITIALE: 'INITIAL', INTERMEDIAIRE: 'INTERMEDIATE', FINALE: 'FINAL' }
const BADGE: Record<string, string> = {
  SOUMIS: 'bg-green-100 text-green-800 dark:bg-green-500/15 dark:text-green-300', EN_RETARD: 'bg-red-100 text-red-700 dark:bg-red-500/20 dark:text-red-300',
  A_FAIRE: 'bg-amber-100 text-amber-800 dark:bg-amber-500/15 dark:text-amber-300', EN_ATTENTE: 'bg-gray-100 text-gray-700', INAPPLICABLE: 'bg-gray-100 text-gray-700',
}
const pad = (n: number) => String(n).padStart(2, '0')
/** ISO → valeur d'un champ datetime-local (heure locale). */
const toLocal = (iso: string | null | undefined) => { const d = iso ? new Date(iso) : new Date(); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}` }
const toIso = (local: string) => new Date(local).toISOString()

const champ = 'min-h-9 rounded-lg border border-gray-300 dark:border-gray-600 dark:bg-gray-900 px-2 text-sm pointer-coarse:min-h-11'
const lienExport = 'inline-flex min-h-9 items-center gap-1.5 text-sm font-medium text-ebios-700 hover:underline pointer-coarse:min-h-11'

/** Tête d'une phase : intitulé, état (le retard a son icône et son libellé) et échéance, avant les commandes. */
function TetePhase({ titre, statut, libelle, echeance, suite }: { titre: string; statut: string; libelle: string; echeance: string; suite?: ReactNode }) {
  const retard = statut === 'EN_RETARD'
  return (
    <div>
      <div className="flex flex-wrap items-center gap-2">
        <h4 className="text-base font-medium text-gray-900">{titre}</h4>
        <span className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-sm font-medium ${BADGE[statut] ?? BADGE.EN_ATTENTE}`}>{retard && <AlertTriangle size={14} aria-hidden="true" />}{libelle}</span>
      </div>
      <p className="mt-0.5 text-sm text-gray-600"><span className={retard ? 'font-medium text-red-700' : ''}>{echeance}</span>{suite}</p>
    </div>
  )
}

export default function DeclarationModal({ incident, available, canQualify, onClose, onChanged, doraEvaluationHref = null }: {
  incident: DeclarationIncidentView; available: RegimeDisponible[]; canQualify: boolean; onClose: () => void; onChanged: () => void
  /** Évaluation DORA de l'incident dans Réglementaire › Registre DORA (null si le module est inactif) — n° 46. */
  doraEvaluationHref?: string | null
}) {
  const { t, locale } = useTranslation()
  const n = t.incidents
  const d = n.decl
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [msg, setMsg] = useState<string | null>(null)
  const [when, setWhen] = useState<Record<string, string>>({})
  const [refs, setRefs] = useState<Record<string, string>>({})
  const [stage, setStage] = useState<DoraStage | null>(null)
  const [compl, setCompl] = useState<Record<string, DeclarationValue | ''>>({})
  const [derived, setDerived] = useState<Record<string, DeclarationValue>>({})
  const [add, setAdd] = useState('')
  // Focus piégé, Échap = même fermeture que « × », focus rendu au déclencheur (audit UX B2).
  const { dialogProps } = useModalA11y({ onClose })
  const tr = (key?: string, fallback?: string) => (key ? (key.split('.').reduce<unknown>((o, k) => (o as Record<string, unknown> | undefined)?.[k], t) as string | undefined) : undefined) ?? fallback ?? key ?? ''
  const fmt = (iso: string) => new Date(iso).toLocaleString(locale)
  const stageName = d.stages as Record<string, string>
  const statuts = { ...(n.notifStatuts as Record<string, string>), ...(n.doraStatuts as Record<string, string>) }

  useEffect(() => {
    fetch(`/api/incidents/${incident.id}/declaration`).then(r => (r.ok ? r.json() : null)).then(j => {
      if (j?.declaration) setCompl(Object.fromEntries(Object.entries(j.declaration as Record<string, DeclarationValue>).map(([k, v]) => [k, typeof v === 'boolean' ? String(v) : v])) as Record<string, DeclarationValue | ''>)
      if (j?.derived) setDerived(j.derived as Record<string, DeclarationValue>)
    }).catch(() => {})
  }, [incident.id])

  async function call(url: string, method: string, body?: object) {
    setBusy(true); setError(null); setMsg(null)
    try {
      const res = await fetch(url, { method, headers: { 'Content-Type': 'application/json' }, ...(body ? { body: JSON.stringify(body) } : {}) })
      const data = await res.json().catch(() => ({}))
      if (!res.ok) { setError((n.errors as Record<string, string>)[data.error] ?? d.failed); return false }
      onChanged(); return true
    } catch { setError(d.failed); return false } finally { setBusy(false) }
  }
  const setDora = (phase: string, soumise: boolean) => call(`/api/incidents/${incident.id}`, 'PATCH', { [DORA_FIELD[phase]]: soumise ? toIso(when[`DORA/${phase}`] ?? toLocal(null)) : null })
  const setNotif = (regime: string, phase: string, soumise: boolean) => soumise
    ? call(`/api/incidents/${incident.id}/notifications`, 'POST', { regime, phase, soumisLe: toIso(when[`${regime}/${phase}`] ?? toLocal(null)), decalageMin: new Date().getTimezoneOffset(), ...((refs[`${regime}/${phase}`] ?? '').trim() ? { reference: refs[`${regime}/${phase}`].trim() } : {}) })
    : call(`/api/incidents/${incident.id}/notifications`, 'DELETE', { regime, phase })
  async function saveCompl() {
    // Les dates saisies en heure locale sont envoyées en UTC.
    const payload = Object.fromEntries(Object.entries(compl).map(([k, v]) => [k, typeof v === 'string' && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(v) ? new Date(v).toISOString() : v]))
    if (await call(`/api/incidents/${incident.id}/declaration`, 'PUT', { declaration: payload })) setMsg(d.saved)
  }
  const setField = (id: string, v: DeclarationValue | '') => setCompl(c => ({ ...c, [id]: v }))
  async function addRegulatorCode(code: string) {
    const a = incident.attributs ?? {}
    return call(`/api/incidents/${incident.id}`, 'PATCH', { attributs: { ...a, regimes: [...new Set([...(a.regimes ?? []), code])] } })
  }
  async function addRegulator() {
    if (add && await addRegulatorCode(add)) setAdd('')
  }

  const known = new Set(incident.horloges.map(h => h.regime))
  const addable = available.filter(r => !known.has(r.code))
  const editable = (s: DoraStage) => fieldsOfStage(s).filter(f => f.editable)
  const jsonHref = (q: string) => `/api/incidents/${incident.id}/declaration?${q}&download=1`
  const showDora = !!incident.dora
  // Obligations à examiner selon l'incident type : régimes suggérés ET activés dans la configuration, pas encore applicables.
  const type = incidentTypeByKey(incident.catalogueKey)
  const suggested = type ? addable.filter(r => type.regimes.includes(r.code)) : []

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4" onClick={onClose}>
      <div {...dialogProps} aria-label={d.title} className="bg-white dark:bg-gray-800 rounded-xl shadow-xl max-w-3xl w-full max-h-[calc(100dvh-2rem)] overflow-y-auto p-4 sm:p-6 space-y-5" onClick={e => e.stopPropagation()}>
        <div className="flex items-start justify-between gap-3">
          <div><h2 className="text-xl font-semibold text-gray-900">{d.title}</h2><p className="text-base text-gray-700">{incident.intitule}</p></div>
          <button type="button" onClick={onClose} className="inline-flex size-9 shrink-0 items-center justify-center rounded-lg text-gray-700 hover:bg-gray-100 pointer-coarse:size-11" aria-label={d.close}><X size={18} aria-hidden="true" /></button>
        </div>
        <p className="text-sm text-gray-600">{d.hint}</p>
        {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
        {msg && <p role="status" className="text-sm text-green-700 dark:text-green-300">{msg}</p>}

        {showDora && (
          <section aria-label={d.dora} className="rounded-lg border border-gray-200 p-4">
            <h3 className="text-lg font-semibold text-gray-900">{d.dora}</h3>
            <RegimeInfoBlock code="DORA" />
            {incident.dora!.classe !== 'MAJEUR' && (
              <p className="text-sm italic text-gray-600">
                {d.notMajor}
                {doraEvaluationHref && <> <Link href={doraEvaluationHref} className="not-italic font-medium text-ebios-700 dark:text-ebios-300 hover:underline">{d.evaluateDora}</Link></>}
              </p>
            )}
            <ul className="mt-2 space-y-3">
              {incident.dora!.echeances.map(e => {
                const key = `DORA/${e.phase}`; const done = !!e.soumiseLe; const st = DORA_STAGE[e.phase]
                return (
                  <li key={e.phase} className="border-t border-gray-200 pt-3 first:border-t-0 first:pt-0">
                    <TetePhase titre={stageName[st]} statut={e.statut} libelle={statuts[e.statut] ?? e.statut} echeance={`${d.deadline} : ${e.echeance ? fmt(e.echeance) : '—'}`} suite={e.soumiseLe && ` · ${n.notifSoumisLe} ${fmt(e.soumiseLe)}`} />
                    <div className="mt-1 flex flex-wrap items-center gap-3 text-sm">
                      {canQualify && incident.dora!.classe === 'MAJEUR' && (
                        <>
                          <label className="inline-flex min-h-9 items-center gap-2 pointer-coarse:min-h-11"><input type="checkbox" className="size-4" checked={done} disabled={busy} onChange={ev => void setDora(e.phase, ev.target.checked)} />{d.formalised}</label>
                          {!done && <label className="inline-flex flex-wrap items-center gap-2">{d.formalisedOn}<input type="datetime-local" aria-label={`${d.formalisedOn} — ${stageName[st]}`} value={when[key] ?? toLocal(null)} onChange={ev => setWhen(w => ({ ...w, [key]: ev.target.value }))} className={champ} /></label>}
                        </>
                      )}
                    </div>
                    <div className="mt-1 flex flex-wrap items-center gap-x-4 gap-y-1">
                      {canQualify && <button type="button" className="btn-secondary text-sm" aria-expanded={stage === st} onClick={() => setStage(s => (s === st ? null : st))}>{d.complete}</button>}
                      {canQualify && <a className={lienExport} href={jsonHref(`regime=DORA&stage=${st}`)} download><Download size={16} aria-hidden="true" />{d.exportJson} — {stageName[st]}</a>}
                      {canQualify && <a className={lienExport} href={jsonHref(`regime=DORA&stage=${st}&format=xlsx&lang=${locale}`)} download><Download size={16} aria-hidden="true" />{d.exportXlsx} — {stageName[st]}</a>}
                    </div>
                    {stage === st && canQualify && (
                      <div className="mt-2 rounded-sm border border-gray-100 dark:border-gray-700 p-2">
                        <p className="text-sm font-medium text-gray-600">{d.completeTitle}</p>
                        <p className="mt-1 text-sm text-gray-600">{d.mandatoryHint}</p>
                        <div className="mt-2 grid gap-2 sm:grid-cols-2">
                          {editable(st).map(f => <FieldInput key={f.id} field={f} stage={st} value={compl[f.id] ?? ''} suggested={derived[f.id]} onChange={v => setField(f.id, v)} labels={d} />)}
                        </div>
                        <button type="button" className="btn-primary text-sm mt-2" disabled={busy} onClick={() => void saveCompl()}>{d.save}</button>
                      </div>
                    )}
                  </li>
                )
              })}
            </ul>
          </section>
        )}

        {incident.horloges.map(h => (
          <section key={h.regime} aria-label={h.label ?? tr(h.labelKey, h.regime)} className="rounded-lg border border-gray-200 p-4">
            <h3 className="text-lg font-semibold text-gray-900">{h.label ?? tr(h.labelKey, h.regime)}</h3>
            <RegimeInfoBlock code={h.regime} />
            <ul className="mt-2 space-y-3">
              {h.phases.map(p => {
                const key = `${h.regime}/${p.code}`; const done = p.statut === 'SOUMIS'
                return (
                  <li key={p.code} className="border-t border-gray-200 pt-3 first:border-t-0 first:pt-0">
                    <TetePhase titre={p.label ?? tr(p.labelKey, p.code)} statut={p.statut} libelle={statuts[p.statut] ?? p.statut} echeance={`${d.deadline} : ${echeanceAffichee(p)?.toLocaleString(locale) ?? '—'}`}
                      suite={<>{p.soumisLe && ` · ${n.notifSoumisLe} ${fmt(p.soumisLe)}`}{p.reference && ` · ${p.reference}`}{p.tardive && ` · ${n.notifTardive}`}</>} />
                    <div className="mt-1 flex flex-wrap items-center gap-3 text-sm">
                      {canQualify && (
                        <>
                          <label className="inline-flex min-h-9 items-center gap-2 pointer-coarse:min-h-11"><input type="checkbox" className="size-4" checked={done} disabled={busy} aria-label={`${d.formalised} — ${p.label ?? tr(p.labelKey, p.code)}`} onChange={ev => void setNotif(h.regime, p.code, ev.target.checked)} />{d.formalised}</label>
                          {!done && (
                            <>
                              <label className="inline-flex flex-wrap items-center gap-2">{d.formalisedOn}<input type="datetime-local" aria-label={`${d.formalisedOn} — ${p.label ?? tr(p.labelKey, p.code)}`} value={when[key] ?? toLocal(null)} onChange={ev => setWhen(w => ({ ...w, [key]: ev.target.value }))} className={champ} /></label>
                              <input aria-label={d.reference} placeholder={d.reference} value={refs[key] ?? ''} maxLength={120} onChange={ev => setRefs(r => ({ ...r, [key]: ev.target.value }))} className={`${champ} w-40`} />
                            </>
                          )}
                        </>
                      )}
                    </div>
                    <div className="mt-1 flex flex-wrap items-center gap-x-4 gap-y-1">
                      {canQualify && <a className={lienExport} href={jsonHref(`regime=${encodeURIComponent(h.regime)}&phase=${encodeURIComponent(p.code)}`)} download><Download size={16} aria-hidden="true" />{d.exportJson}</a>}
                      {canQualify && <a className={lienExport} href={jsonHref(`regime=${encodeURIComponent(h.regime)}&phase=${encodeURIComponent(p.code)}&format=xlsx&lang=${locale}`)} download><Download size={16} aria-hidden="true" />{d.exportXlsx}</a>}
                    </div>
                  </li>
                )
              })}
            </ul>
            {h.regime === 'NIS2' && canQualify && (
              <SectionRepliable niveau={4} className="mt-4 rounded-lg border border-gray-200 p-3" titre={d.nis2.title} ouvertParDefaut>
                <p className="text-sm text-gray-600">{d.nis2.hint}</p>
                {(['ALERTE_PRECOCE', 'NOTIFICATION', 'RAPPORT_FINAL'] as const).map(ph => (
                  <fieldset key={ph} className="mt-2">
                    <legend className="text-sm font-semibold text-gray-700 dark:text-gray-200">{d.nis2.contenu.replace('{phase}', tr(`notifRegimes.NIS2.phases.${ph}`, ph))}</legend>
                    <div className="mt-1 grid gap-2 sm:grid-cols-2">
                      {nis2Rubriques(ph).filter(f => f.phase === ph).map(f => {
                        const label = f.libelles[locale as 'fr' | 'en' | 'de' | 'es' | 'it'] ?? f.libelles.fr
                        const val = compl[f.id] ?? ''
                        return (
                          <label key={f.id} className={`text-sm text-gray-600 ${f.kind === 'text' ? 'sm:col-span-2' : ''}`}>{label} <span className="text-gray-600">({f.art})</span>
                            {f.kind === 'choice'
                              ? <select aria-label={label} value={String(val)} onChange={e => setField(f.id, e.target.value)} className="mt-1 block w-full px-2 py-1 rounded-sm border border-gray-300 dark:border-gray-600 dark:bg-gray-900 text-sm">
                                  <option value="">—</option>
                                  {NIS2_REPONSES.map(r => <option key={r} value={r}>{d.nis2.reponses[r]}</option>)}
                                </select>
                              : <textarea aria-label={label} rows={2} maxLength={2000} value={String(val)} placeholder={derived[f.id] ? String(derived[f.id]) : undefined} onChange={e => setField(f.id, e.target.value)} className="mt-1 block w-full px-2 py-1 rounded-sm border border-gray-300 dark:border-gray-600 dark:bg-gray-900 text-sm" />}
                          </label>
                        )
                      })}
                    </div>
                  </fieldset>
                ))}
                <button type="button" className="btn-primary text-sm mt-2" disabled={busy} onClick={() => void saveCompl()}>{d.nis2.save}</button>
              </SectionRepliable>
            )}
            {h.regime === 'RGPD_33' && canQualify && (
              <SectionRepliable niveau={4} className="mt-4 rounded-lg border border-gray-200 p-3" titre={d.rgpd.title} ouvertParDefaut>
                <p className="text-sm text-gray-600">{d.rgpd.hint}</p>
                <div className="mt-2 grid gap-2 sm:grid-cols-2">
                  {RGPD_FIELDS.map(f => {
                    const label = (d.rgpd.fields as Record<string, string>)[f.key]
                    const val = compl[f.id] ?? ''
                    return (
                      <label key={f.id} className={`text-sm text-gray-600 ${f.kind === 'text' && f.key !== 'nature' && f.key !== 'dpo' ? 'sm:col-span-2' : ''}`}>{label} <span className="text-gray-600">({f.art})</span>
                        {f.kind === 'integer'
                          ? <input type="number" min={0} aria-label={label} value={String(val)} onChange={e => setField(f.id, e.target.value)} className="mt-1 block w-full px-2 py-1 rounded-sm border border-gray-300 dark:border-gray-600 dark:bg-gray-900 text-sm" />
                          : <textarea aria-label={label} rows={2} maxLength={2000} value={String(val)} onChange={e => setField(f.id, e.target.value)} className="mt-1 block w-full px-2 py-1 rounded-sm border border-gray-300 dark:border-gray-600 dark:bg-gray-900 text-sm" />}
                      </label>
                    )
                  })}
                </div>
                <button type="button" className="btn-primary text-sm mt-2" disabled={busy} onClick={() => void saveCompl()}>{d.save}</button>
              </SectionRepliable>
            )}
          </section>
        ))}

        {type && (suggested.length > 0 || type.tic) && (
          <section aria-label={n.catalogueTypes.suggested} className="rounded-lg border border-indigo-200 dark:border-indigo-500/30 bg-indigo-50 dark:bg-indigo-500/10 p-3 text-sm text-indigo-900 dark:text-indigo-100 space-y-1.5">
            <p className="font-semibold">{n.catalogueTypes.suggested} — {type.title[(['fr', 'en', 'de', 'es', 'it'].includes(locale) ? locale : 'fr') as 'fr']}</p>
            {type.tic && <p>{n.catalogueTypes.ticDora}</p>}
            {suggested.length > 0 && (
              <div className="flex flex-wrap items-center gap-2">
                {suggested.map(r => <button key={r.code} type="button" disabled={busy || !canQualify} className="btn-secondary text-sm" onClick={() => void addRegulatorCode(r.code)}>+ {r.label ?? tr(r.labelKey, r.code)}</button>)}
              </div>
            )}
            <p className="text-sm">{n.catalogueTypes.suggestedHint}</p>
          </section>
        )}

        {!showDora && incident.horloges.length === 0 && <p className="text-sm italic text-gray-600">{d.none}</p>}

        {canQualify && addable.length > 0 && (
          <div className="flex flex-wrap items-center gap-2 border-t border-gray-100 dark:border-gray-700 pt-3">
            <label className="text-sm text-gray-600">{d.addRegulator}
              <select aria-label={d.addRegulator} value={add} onChange={e => setAdd(e.target.value)} className="ml-2 rounded-sm border border-gray-300 dark:border-gray-600 dark:bg-gray-900 px-2 py-1 text-sm">
                <option value="">{d.addPlaceholder}</option>
                {addable.map(r => <option key={r.code} value={r.code}>{r.label ?? tr(r.labelKey, r.code)}</option>)}
              </select>
            </label>
            <button type="button" className="btn-secondary text-sm" disabled={busy || !add} onClick={() => void addRegulator()}>{d.add}</button>
          </div>
        )}
        <p className="text-sm text-gray-600">{d.jsonNotice}</p>
      </div>
    </div>
  )
}

type Labels = { yes: string; no: string; suggestedValue: string; conditionLabel: string }
const inputCls = 'mt-0.5 block w-full rounded-sm border border-gray-300 dark:border-gray-600 dark:bg-gray-900 px-1.5 py-1 text-sm'

/** Champ du glossaire de l'ITS : saisie adaptée au type (liste de valeurs officielles, date-heure, durée JJ:HH:MM…). */
function FieldInput({ field, stage, value, suggested, onChange, labels }: { field: DoraItsField; stage: DoraStage; value: DeclarationValue | ''; suggested?: DeclarationValue; onChange: (v: DeclarationValue | '') => void; labels: Labels }) {
  const label = `${field.id} ${field.name}`
  const mandatory = isMandatoryAt(field, stage)
  const hint = suggested !== undefined && (value === '' || value === undefined) ? `${labels.suggestedValue} : ${Array.isArray(suggested) ? suggested.join('; ') : String(suggested)}` : null
  const caption = (
    <span className="block">{field.id} — {field.name}{mandatory && <span aria-hidden="true" className="text-red-700"> *</span>}
      {field.condition && <span className="block text-sm text-gray-600">{labels.conditionLabel} : {field.condition}</span>}</span>
  )
  const wrap = (control: React.ReactNode) => <label className="text-sm text-gray-600">{caption}{control}{hint && <span className="block text-sm text-indigo-700 dark:text-indigo-300">{hint}</span>}</label>
  const sv = typeof value === 'string' || typeof value === 'number' ? String(value) : ''
  switch (field.kind) {
    case 'bool':
      return wrap(<select aria-label={label} className={inputCls} value={typeof value === 'boolean' ? String(value) : sv} onChange={e => onChange(e.target.value)}><option value="">—</option><option value="true">{labels.yes}</option><option value="false">{labels.no}</option></select>)
    case 'choice':
      return wrap(<select aria-label={label} className={inputCls} value={sv} onChange={e => onChange(e.target.value)}><option value="">—</option>{field.options?.map(o => <option key={o} value={o}>{o}</option>)}</select>)
    case 'multi': {
      const selected = Array.isArray(value) ? value : []
      const toggle = (o: string) => onChange(selected.includes(o) ? selected.filter(x => x !== o) : [...selected, o])
      const groups = field.groups ? Object.entries(field.groups) : [['', field.options ?? []] as [string, string[]]]
      return (
        <fieldset className="text-sm text-gray-600 sm:col-span-2">
          <legend>{caption}</legend>
          {hint && <span className="block text-sm text-indigo-700 dark:text-indigo-300">{hint}</span>}
          <div className="mt-1 max-h-44 overflow-y-auto rounded-sm border border-gray-200 dark:border-gray-700 p-1.5 space-y-1">
            {groups.map(([g, opts]) => (
              <div key={g || 'all'}>
                {g && <p className="font-medium text-gray-600">{g}</p>}
                {opts.map(o => <label key={`${g}/${o}`} className="flex items-start gap-1.5"><input type="checkbox" checked={selected.includes(o)} onChange={() => toggle(o)} aria-label={`${field.id} ${o}`} /><span>{o}</span></label>)}
              </div>
            ))}
          </div>
        </fieldset>
      )
    }
    case 'datetime':
      return wrap(<input aria-label={label} type="datetime-local" className={inputCls} value={/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(sv) ? sv : sv ? toLocalValue(sv) : ''} onChange={e => onChange(e.target.value)} />)
    case 'integer': case 'percent': case 'amount':
      return wrap(<input aria-label={label} type="number" min={0} max={field.kind === 'percent' ? 100 : undefined} step={field.kind === 'percent' ? 0.1 : field.kind === 'amount' ? 'any' : 1} className={inputCls} value={sv} onChange={e => onChange(e.target.value)} />)
    case 'duration':
      return wrap(<input aria-label={label} className={inputCls} placeholder="JJ:HH:MM" pattern="\\d{1,3}:[0-2]\\d:[0-5]\\d" value={sv} onChange={e => onChange(e.target.value)} />)
    case 'country':
      return wrap(<input aria-label={label} className={inputCls} placeholder="FR; DE" value={Array.isArray(value) ? value.join('; ') : sv} onChange={e => onChange(e.target.value)} />)
    case 'lei':
      return wrap(<input aria-label={label} className={inputCls} maxLength={20} placeholder="LEI (20)" value={sv} onChange={e => onChange(e.target.value.toUpperCase())} />)
    default:
      return wrap(<input aria-label={label} className={inputCls} maxLength={2000} value={sv} onChange={e => onChange(e.target.value)} />)
  }
}
/** ISO UTC → valeur d'un champ datetime-local (heure locale). */
function toLocalValue(iso: string): string {
  const d = new Date(iso); if (Number.isNaN(d.getTime())) return ''
  const p2 = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())}T${p2(d.getHours())}:${p2(d.getMinutes())}`
}
