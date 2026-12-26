'use client'

// ─── Maturité — tableau de bord (lecture RAS / RAD) et évaluation ─────────────
// Un profil = la couche maturité du suivi de conformité d'un référentiel (même
// objet, mêmes points, mêmes actions). Haut de page : cible globale (le « RAS »)
// et tableau de bord actuel / cible par domaine, plus grands écarts (le « RAD »).
// Bas de page : évaluation point par point (maturité actuelle, cible propre ou
// héritée, responsable, justification), statut de conformité affiché à côté.
// Sauvegarde : seuls les points modifiés sont envoyés ; le serveur horodate.

import { useMemo, useState } from 'react'
import { useRouter } from 'next/navigation'
import { Download, ExternalLink } from 'lucide-react'
import { useTranslation } from '@/lib/i18n/context'
import ModuleGuide from '@/components/ModuleGuide'
import SectionRepliable from '@/components/ui/SectionRepliable'
import {
  MATURITY_LEVELS, effectiveTarget, isMaturityGap, maturityStats,
  type Maturites, type MaturityDomainStats, type MaturityEntry, type MaturityScaleLevel, type MaturityStats, type RefActionSummary,
} from '@/lib/maturity'
import type { ConformiteStatut } from '@/lib/conformite'

export interface MaturityDashboardProps {
  canManage: boolean
  scale: MaturityScaleLevel[]
  referentiels: { code: string; nom: string }[]
  profile: {
    referentiel: string
    conformiteId: string | null
    items: { ref: string; nom: string; description: string; categorie: string }[]
    categories: Record<string, string>
    maturites: Maturites
    maturiteCible: number | null
    conformite: Record<string, ConformiteStatut>
    stats: MaturityStats
    actions: Record<string, RefActionSummary>
    updatedAt: string | null
  }
}

type Msg = { kind: 'ok' | 'error'; text: string }
/** Endroit d'où l'action est créée : la réponse s'y affiche (la fiche peut être dans un domaine replié). */
type Lieu = 'ecarts' | 'fiche'
// scroll-mb : au clavier, le champ actif ne passe pas sous la barre d'enregistrement.
const champ = 'mt-1 block min-h-10 w-full scroll-mb-24 rounded-lg border border-gray-300 bg-white px-3 py-2 text-base text-gray-900 pointer-coarse:min-h-11 dark:border-gray-600 dark:bg-gray-800'
const etiquette = 'block min-w-0 text-sm font-medium text-gray-700'
const EDITABLE = ['actuel', 'cible', 'responsable', 'commentaire'] as const

export default function MaturityDashboard({ canManage, scale, referentiels, profile }: MaturityDashboardProps) {
  const { t, locale } = useTranslation()
  const m = t.maturite
  const statutLabel = t.conformite.statuts as Record<string, string>
  const router = useRouter()
  const [maturites, setMaturites] = useState<Maturites>(profile.maturites)
  const [cible, setCible] = useState<number | null>(profile.maturiteCible)
  const [dirty, setDirty] = useState<Set<string>>(new Set())
  const [cibleDirty, setCibleDirty] = useState(false)
  const [busy, setBusy] = useState<string | null>(null)
  const [msg, setMsg] = useState<Msg | null>(null)
  const [itemMsg, setItemMsg] = useState<Record<string, Msg & { lieu: Lieu }>>({})
  const [actions, setActions] = useState(profile.actions)

  const stats = useMemo(() => maturityStats(profile.items, maturites, cible), [profile.items, maturites, cible])
  const level = (n: number) => `${n} — ${scale.find(l => l.niveau === n)?.libelle ?? ''}`
  const fmtDate = (iso: string | null | undefined) => (iso ? new Date(iso).toLocaleDateString(locale) : m.stats.never)
  const nombre = (n: number) => new Intl.NumberFormat(locale).format(n)
  const outOf5 = (n: number | null) => (n === null ? '—' : `${nombre(n)} / 5`)
  const isDirty = dirty.size > 0 || cibleDirty

  function update(ref: string, field: (typeof EDITABLE)[number], value: string) {
    setMsg(null)
    setMaturites(prev => {
      const next: MaturityEntry = { ...(prev[ref] ?? {}) }
      if (field === 'actuel' || field === 'cible') {
        if (value === '') delete next[field]; else next[field] = Number(value)
      } else if (value) next[field] = value
      else delete next[field]
      return { ...prev, [ref]: next }
    })
    setDirty(prev => new Set(prev).add(ref))
  }

  async function save(): Promise<boolean> {
    setBusy('save'); setMsg(null)
    const payload: Record<string, MaturityEntry> = {}
    for (const ref of dirty) {
      const e = maturites[ref] ?? {}
      const clean: Record<string, unknown> = {}
      for (const f of EDITABLE) if (e[f] !== undefined) clean[f] = e[f]
      payload[ref] = clean as MaturityEntry
    }
    try {
      const res = await fetch('/api/maturite', {
        method: 'PUT', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ referentiel: profile.referentiel, maturites: payload, ...(cibleDirty ? { maturiteCible: cible } : {}) }),
      })
      const data = await res.json().catch(() => ({}))
      if (!res.ok) { setMsg({ kind: 'error', text: m.saveError.replace('{error}', String(data.error ?? res.status)) }); return false }
      if (data.maturites && typeof data.maturites === 'object') setMaturites(data.maturites)
      setDirty(new Set()); setCibleDirty(false)
      setMsg({ kind: 'ok', text: m.saved })
      return true
    } catch {
      setMsg({ kind: 'error', text: m.saveError.replace('{error}', '—') }); return false
    } finally { setBusy(null) }
  }

  async function createAction(ref: string, lieu: Lieu) {
    // Le serveur ne promeut qu'un écart ENREGISTRÉ : on enregistre d'abord si besoin.
    if (isDirty && !(await save())) return
    setBusy(ref)
    try {
      const res = await fetch('/api/maturite/actions', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ referentiel: profile.referentiel, ref }),
      })
      const data = await res.json().catch(() => ({}))
      if (!res.ok) { setItemMsg(p => ({ ...p, [ref]: { lieu, kind: 'error', text: m.actionError.replace('{error}', String(data.error ?? res.status)) } })); return }
      if (!data.existing) setActions(a => { const s = a[ref] ?? { total: 0, open: 0, overdue: 0 }; return { ...a, [ref]: { ...s, total: s.total + 1, open: s.open + 1 } } })
      setItemMsg(p => ({ ...p, [ref]: { lieu, kind: 'ok', text: data.existing ? m.actionExists : m.actionCreated } }))
    } catch {
      setItemMsg(p => ({ ...p, [ref]: { lieu, kind: 'error', text: m.actionError.replace('{error}', '—') } }))
    } finally { setBusy(null) }
  }

  const actionButton = (ref: string, lieu: Lieu) => canManage && isMaturityGap(maturites[ref], cible) && (
    <button type="button" disabled={busy !== null} onClick={() => createAction(ref, lieu)} className="min-h-6 whitespace-nowrap text-sm font-medium text-ebios-700 hover:underline disabled:opacity-50 pointer-coarse:min-h-11">{m.createAction}</button>
  )
  // « 2,5 → 3,4 ▼ 13 » : moyenne actuelle, moyenne visée, points sous la cible.
  const ecartDomaine = (d: MaturityDomainStats) => (
    <span className="tabular-nums text-gray-700">
      {d.averageCurrent === null ? m.notAssessed : `${nombre(d.averageCurrent)}${d.averageTarget !== null ? ` → ${nombre(d.averageTarget)}` : ''}`}
      {d.belowTarget > 0 && <span className="ml-3 text-amber-800" title={m.stats.belowTarget}><span className="sr-only">{m.stats.belowTarget} : </span>▼ {d.belowTarget}</span>}
    </span>
  )
  const itemName = (ref: string) => profile.items.find(i => i.ref === ref)?.nom ?? ''
  const actionsOpen = Object.values(actions).reduce((n, a) => n + a.open, 0)
  const actionsOverdue = Object.values(actions).reduce((n, a) => n + a.overdue, 0)

  const tiles = [
    { label: m.stats.averageCurrent, value: outOf5(stats.averageCurrent) },
    { label: m.stats.averageTarget, value: outOf5(stats.averageTarget) },
    { label: m.stats.belowTarget, value: `${stats.belowTarget} / ${stats.assessed}` },
    { label: m.stats.assessed, value: `${stats.assessed} / ${stats.total}` },
    { label: m.stats.lastReview, value: fmtDate(stats.lastReviewedAt) },
  ]

  return (
    <div className="space-y-6">
      <ModuleGuide guide={m.guide} replie />
      {/* ── Cadre : référentiel et cible globale (le « RAS ») ── */}
      <section className="card p-4 sm:p-6">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div className="grid w-full gap-4 sm:grid-cols-2 lg:w-auto lg:grow lg:max-w-2xl">
            <label className={etiquette}>{m.referentiel}
              <select aria-label={m.referentiel} value={profile.referentiel}
                onChange={e => router.push(`/maturite?referentiel=${encodeURIComponent(e.target.value)}`)}
                className={champ}>
                {referentiels.map(r => <option key={r.code} value={r.code}>{r.nom}</option>)}
              </select>
            </label>
            <label className={etiquette}>{m.globalTarget}
              <select aria-label={m.globalTarget} disabled={!canManage} value={cible ?? ''}
                onChange={e => { setCible(e.target.value === '' ? null : Number(e.target.value)); setCibleDirty(true); setMsg(null) }}
                className={champ}>
                <option value="">{m.noTarget}</option>
                {MATURITY_LEVELS.map(n => <option key={n} value={n}>{level(n)}</option>)}
              </select>
            </label>
          </div>
          <div className="flex items-center gap-3 flex-wrap text-sm">
            <a href="/configuration#maturite-echelle" className="inline-flex min-h-6 items-center gap-1 text-ebios-700 hover:underline pointer-coarse:min-h-11">{m.scaleLink}<ExternalLink size={14} aria-hidden="true" /></a>
            <a href={`/api/maturite/export?referentiel=${encodeURIComponent(profile.referentiel)}`} className="btn-secondary text-sm inline-flex items-center gap-1.5">
              <Download size={14} aria-hidden="true" />{m.exportCsv}
            </a>
          </div>
        </div>
        <p className="mt-4 max-w-4xl text-sm text-gray-600">{m.rasRad}</p>
        {profile.referentiel === 'NCSC_CAF' && (
          <p className="mt-3 max-w-4xl border-l-4 border-ebios-300 pl-3 text-sm text-gray-700">
            {m.cafTargetNote}{' '}
            <a className="font-medium text-ebios-700 hover:underline" href="https://www.ncsc.gov.uk/files/NCSC-Cyber-Assessment-Framework-4.0.pdf" target="_blank" rel="noreferrer">
              {m.cafOfficialIgp}<ExternalLink size={11} className="ml-1 inline" aria-hidden="true" />
            </a>
          </p>
        )}
      </section>

      {/* ── Tableau de bord (le « RAD ») ── */}
      <section className="card p-4 sm:p-6" aria-label={m.domains}>
        <dl className="grid grid-cols-2 gap-x-4 gap-y-5 sm:grid-cols-3 lg:grid-cols-5">
          {tiles.map(tile => (
            <div key={tile.label} className="flex flex-col justify-between border-l-2 border-gray-200 pl-3">
              <dt className="text-sm text-gray-600">{tile.label}</dt>
              <dd className="mt-1 text-2xl font-bold tabular-nums text-gray-900">{tile.value}</dd>
            </div>
          ))}
        </dl>
        <p className="mt-4 text-sm text-gray-700">
          {m.stats.actions} : {m.linkedActions.replace('{open}', String(actionsOpen)).replace('{overdue}', String(actionsOverdue))}
        </p>

        <div className="mt-6 grid gap-8 border-t border-gray-200 pt-6 lg:grid-cols-2">
          <div>
            <h2 className="text-xl font-semibold text-gray-900">{m.domains}</h2>
            <ul className="mt-3 space-y-4">
              {stats.domains.map(d => {
                const cur = d.averageCurrent ?? 0
                const tgt = d.averageTarget
                return (
                  <li key={d.categorie}>
                    <div className="flex justify-between gap-3 text-sm">
                      <a href={`#dom-${d.categorie}`} className="min-w-0 text-gray-900 wrap-break-word hover:underline">{profile.categories[d.categorie] ?? d.categorie}</a>
                      <span className="shrink-0">{ecartDomaine(d)}</span>
                    </div>
                    {/* Barre 0–5 : maturité actuelle moyenne, repère = cible moyenne. */}
                    <div className="relative mt-1.5 h-2 rounded-full bg-gray-200 dark:bg-gray-600" aria-hidden="true">
                      <div className={`h-2 rounded-full bg-ebios-600 dark:bg-ebios-400`} style={{ width: `${(cur / 5) * 100}%` }} />
                      {tgt !== null && <div className="absolute -top-1 h-4 w-0.5 bg-gray-800 dark:bg-gray-100" style={{ left: `calc(${(tgt / 5) * 100}% - 1px)` }} />}
                    </div>
                  </li>
                )
              })}
            </ul>
          </div>
          <div>
            <h2 className="text-xl font-semibold text-gray-900">{m.topGaps}</h2>
            {stats.topGaps.length === 0 ? <p className="mt-3 text-base text-gray-600">{m.noGaps}</p> : (
              <ul aria-label={m.topGaps} className="mt-1 divide-y divide-gray-200">
                {stats.topGaps.map(g => (
                  <li key={g.ref} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 py-2.5 text-sm">
                    <a href={`#mat-${g.ref}`} className="min-w-0 flex-1 basis-56 text-gray-900 wrap-break-word hover:underline">
                      <span className="mr-2 font-mono">{g.ref}</span>{itemName(g.ref)}
                    </a>
                    <span className="shrink-0 flex items-center gap-3">
                      <span className="tabular-nums text-amber-800">{g.actuel} → {g.cible}</span>
                      {actionButton(g.ref, 'ecarts')}
                    </span>
                    {itemMsg[g.ref]?.lieu === 'ecarts' && <span role={itemMsg[g.ref].kind === 'ok' ? 'status' : 'alert'} className={`w-full ${itemMsg[g.ref].kind === 'ok' ? 'text-green-700' : 'text-red-700'}`}>{itemMsg[g.ref].text}</span>}
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
        <p className="mt-6 text-sm text-gray-600">{m.officialText} {m.disclaimer}</p>
      </section>

      {/* ── Évaluation point par point, repliée par domaine (écart visible). Le contenu reste monté : saisies conservées. ── */}
      <div className="space-y-3">
        {Object.keys(profile.categories).map(cat => {
          const d = stats.domains.find(x => x.categorie === cat)
          return (
            <SectionRepliable key={cat} id={`dom-${cat}`} titre={profile.categories[cat]} resume={d && ecartDomaine(d)}>
              <div className="divide-y divide-gray-200">
                {profile.items.filter(i => i.categorie === cat).map(item => {
                  const e = maturites[item.ref] ?? {}
                  const statut = profile.conformite[item.ref]
                  const act = actions[item.ref]
                  const im = itemMsg[item.ref]
                  const target = effectiveTarget(e, cible)
                  return (
                    <div key={item.ref} id={`mat-${item.ref}`} className="scroll-mt-28 py-5 first:pt-0 last:pb-0">
                      <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-1">
                        <p className="min-w-0 text-base font-semibold text-gray-900"><span className="mr-2 font-mono">{item.ref}</span><span>{item.nom}</span></p>
                        {statut && <p className="text-sm text-gray-600">{m.compliance} : <span className="font-medium text-gray-900">{statutLabel[statut] ?? statut}</span></p>}
                      </div>
                      {item.description && <p className="mt-0.5 text-sm text-gray-600">{item.description}</p>}
                      <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                        <label className={etiquette}><span>{m.current}</span>
                          <select aria-label={`${item.ref} ${m.current}`} disabled={!canManage} value={e.actuel ?? ''} onChange={ev => update(item.ref, 'actuel', ev.target.value)} className={champ}>
                            <option value="">{m.notAssessed}</option>
                            {scale.map(l => <option key={l.niveau} value={l.niveau} title={l.definition}>{level(l.niveau)}</option>)}
                          </select>
                        </label>
                        <label className={etiquette}><span>{m.target}</span>
                          <select aria-label={`${item.ref} ${m.target}`} disabled={!canManage} value={e.cible ?? ''} onChange={ev => update(item.ref, 'cible', ev.target.value)} className={champ}>
                            <option value="">{`${m.targetInherited} (${cible !== null ? level(cible) : m.noTarget})`}</option>
                            {scale.map(l => <option key={l.niveau} value={l.niveau} title={l.definition}>{level(l.niveau)}</option>)}
                          </select>
                        </label>
                        {canManage && (
                          <>
                            <label className={etiquette}><span>{m.owner}</span>
                              <input aria-label={`${item.ref} ${m.owner}`} value={e.responsable ?? ''} maxLength={120} onChange={ev => update(item.ref, 'responsable', ev.target.value)} className={champ} />
                            </label>
                            <label className={etiquette}><span>{m.justification}</span>
                              <input aria-label={`${item.ref} ${m.justification}`} value={e.commentaire ?? ''} maxLength={2000} onChange={ev => update(item.ref, 'commentaire', ev.target.value)} className={champ} />
                            </label>
                          </>
                        )}
                      </div>
                      {!canManage && (e.responsable || e.commentaire) && (
                        <p className="mt-2 text-sm text-gray-700">{[e.responsable, e.commentaire].filter(Boolean).join(' — ')}</p>
                      )}
                      <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-sm">
                        {e.actuel !== undefined && target !== null && e.actuel < target && <span className="tabular-nums text-amber-800">▼ {e.actuel} → {target}</span>}
                        {e.updatedAt && <span className="text-gray-600">{m.lastChange} : {fmtDate(e.updatedAt)}</span>}
                        {act && act.total > 0 && <span className="text-gray-700">{m.linkedActions.replace('{open}', String(act.open)).replace('{overdue}', String(act.overdue))}</span>}
                        {actionButton(item.ref, 'fiche')}
                        {im?.lieu === 'fiche' && <span role={im.kind === 'ok' ? 'status' : 'alert'} className={im.kind === 'ok' ? 'text-green-700' : 'text-red-700'}>{im.text}</span>}
                      </div>
                    </div>
                  )
                })}
              </div>
            </SectionRepliable>
          )
        })}
      </div>

      {canManage ? (
        <div className="sticky bottom-0 z-10 flex flex-wrap items-center gap-3 rounded-t-lg border border-b-0 border-gray-200 bg-white px-4 py-3 shadow-lg dark:border-gray-700">
          <button type="button" disabled={busy !== null || !isDirty} onClick={() => save()} className="btn-primary text-sm disabled:opacity-50">{m.save}</button>
          {isDirty && <span className="text-sm font-medium text-gray-900">{m.unsaved}</span>}
          {msg && <span role="status" className={`text-sm ${msg.kind === 'ok' ? 'text-green-700' : 'text-red-700'}`}>{msg.text}</span>}
        </div>
      ) : <p className="text-sm text-gray-600">{m.readOnly}</p>}
    </div>
  )
}
