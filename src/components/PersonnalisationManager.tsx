'use client'

// ─── Personnalisation (ADMIN de l'organisation) ──────────────────────────────
// Vocabulaire (renommage à l'affichage), champs personnalisés par module et gabarits sectoriels.
// Le vocabulaire et les champs s'enregistrent ensemble ; un gabarit s'applique après aperçu.

import { useEffect, useState } from 'react'
import { Plus, Trash2 } from 'lucide-react'
import EnTetePage from '@/components/ui/EnTetePage'
import SectionRepliable from '@/components/ui/SectionRepliable'
import { useTranslation } from '@/lib/i18n/context'
import { apiErrorMessage } from '@/lib/api-error'
import { getT } from '@/lib/i18n'
import { VOCAB_TERMS, VOCAB_LOCALES, type Vocabulaire, type VocabTerm } from '@/lib/vocabulaire'
import { CHAMPS_MODULES, CHAMP_TYPES, ROLES_CHAMP, MAX_CHAMPS_PAR_MODULE, type ChampDef, type ChampsConfig, type ChampsModule } from '@/lib/champs-perso'
import { GABARITS } from '@/lib/gabarits'

interface Changement { type: string; cle: string; avant: boolean | string | null; apres: boolean | string | null }
const slug = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '').slice(0, 30) || 'champ'

const NIVEAUX = ['strategieAxe', 'strategieAxes', 'strategieObjectif', 'strategieObjectifs'] as const satisfies readonly VocabTerm[]

export default function PersonnalisationManager() {
  const { t, reloadVocabulaire } = useTranslation()
  const p = t.personnalisation
  const [loaded, setLoaded] = useState(false)
  const [canEdit, setCanEdit] = useState(false)
  const [vocab, setVocab] = useState<Vocabulaire>({})
  const [champs, setChamps] = useState<ChampsConfig>({})
  const [msg, setMsg] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [gabarit, setGabarit] = useState('')
  const [apercu, setApercu] = useState<Changement[] | null>(null)
  const termLabels = p.vocabulaire.terms as Record<string, string>

  function charger() {
    fetch('/api/personnalisation').then(r => (r.ok ? r.json() : null)).then(d => {
      if (d) { setVocab(d.vocabulaire ?? {}); setChamps(d.champs ?? {}); setCanEdit(!!d.canEdit) }
      setLoaded(true)
    }).catch(() => setLoaded(true))
  }
  useEffect(charger, [])

  const setLabel = (term: VocabTerm, lang: string, v: string) => setVocab(cur => {
    const labels = { ...(cur[term] ?? {}) }
    if (v) labels[lang] = v; else delete labels[lang]
    const next = { ...cur }
    if (Object.keys(labels).length) next[term] = labels; else delete next[term]
    return next
  })
  /** Niveaux de la stratégie en un clic, dans les cinq langues ; le premier choix (mots livrés) efface les libellés. */
  const choisirNiveaux = (i: number) => setVocab(cur => {
    const next = { ...cur }
    NIVEAUX.forEach((terme, n) => {
      if (i === 0) delete next[terme]
      else next[terme] = Object.fromEntries(VOCAB_LOCALES.map(l => [l, getT(l).strategie.depart.niveaux[i][n]]))
    })
    return next
  })
  const setChamp = (mod: ChampsModule, i: number, patch: Partial<ChampDef>) => setChamps(cur => ({ ...cur, [mod]: (cur[mod] ?? []).map((d, k) => (k === i ? { ...d, ...patch } : d)) }))
  const addChamp = (mod: ChampsModule) => setChamps(cur => {
    const defs = cur[mod] ?? []
    if (defs.length >= MAX_CHAMPS_PAR_MODULE) return cur
    let code = 'champ'; let n = 1
    while (defs.some(d => d.code === code)) code = `champ_${++n}`
    return { ...cur, [mod]: [...defs, { code, label: '', type: 'TEXTE' }] }
  })
  const removeChamp = (mod: ChampsModule, i: number) => setChamps(cur => ({ ...cur, [mod]: (cur[mod] ?? []).filter((_, k) => k !== i) }))

  async function enregistrer() {
    setBusy(true); setMsg(null)
    // Le code d'un champ nouvellement libellé est dérivé de son libellé (stable ensuite : il porte les valeurs).
    const champsPersonnalises = Object.fromEntries(CHAMPS_MODULES.map(m => [m, (champs[m] ?? []).filter(d => d.label.trim()).map(d => (/^champ(_\d+)?$/.test(d.code) ? { ...d, code: slug(d.label) } : d))]))
    const res = await fetch('/api/personnalisation', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ vocabulaire: vocab, champsPersonnalises }) }).catch(() => null)
    const d = await res?.json().catch(() => ({}))
    setBusy(false)
    if (!res || !res.ok) { setMsg(p.error.replace('{error}', apiErrorMessage(d?.error, t, String(res?.status ?? '—')))); return }
    setMsg(p.saved); reloadVocabulaire(); charger()
  }
  async function gabaritAction(dryRun: boolean) {
    if (!gabarit) return
    setBusy(true); setMsg(null)
    const res = await fetch('/api/personnalisation/gabarit', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id: gabarit, dryRun }) }).catch(() => null)
    const d = await res?.json().catch(() => ({}))
    setBusy(false)
    if (!res || !res.ok) { setMsg((p.errors as Record<string, string>)[d?.error] ?? p.error.replace('{error}', apiErrorMessage(d?.error, t, String(res?.status ?? '—')))); return }
    if (dryRun) setApercu(d.changements ?? [])
    else { setApercu(null); setMsg(p.saved); reloadVocabulaire(); charger() }
  }
  const libelleChangement = (c: Changement): string => {
    if (c.type === 'MODULE') return `${(p.gabarits.modules as Record<string, string>)[c.cle] ?? c.cle} : ${c.apres ? p.gabarits.on : p.gabarits.off}`
    if (c.type === 'REGIME') return `${c.cle} : ${c.apres ? p.gabarits.on : p.gabarits.off}`
    if (c.type === 'SECTEUR') return `${p.gabarits.secteur} : ${(t.sectorSuggestions.sectors as Record<string, string>)[c.cle] ?? c.cle}`
    return `${c.cle} → ${String(c.apres)}`
  }

  if (!loaded) return <p className="text-sm text-gray-600">…</p>
  if (!canEdit) return <p className="text-sm text-gray-600">{p.subtitle}</p>

  const aucunChamp = CHAMPS_MODULES.every(m => (champs[m] ?? []).length === 0)
  const roles = t.roles as Record<string, string>

  return (
    <div className="space-y-8">
      <EnTetePage illustration="B5" titre={t.parametres.entrees.vocabulaire.nom} sousTitre={p.subtitle} className="mb-0" />

      <section className="card space-y-4 p-4 sm:p-5" aria-label={p.gabarits.title}>
        <div><h2 className="text-xl font-semibold text-gray-900">{p.gabarits.title}</h2><p className="mt-1 max-w-prose text-sm text-gray-600">{p.gabarits.hint}</p></div>
        <div className="flex flex-wrap items-end gap-3">
          <label className="w-full text-sm font-medium text-gray-700 sm:w-96">{p.gabarits.choisir}
            <select aria-label={p.gabarits.choisir} value={gabarit} onChange={e => { setGabarit(e.target.value); setApercu(null) }} className="input mt-1 block">
              <option value="">—</option>
              {GABARITS.map(g => <option key={g.id} value={g.id}>{(p.gabarits.items as Record<string, { nom: string }>)[g.id]?.nom ?? g.id}</option>)}
            </select>
          </label>
          <button type="button" disabled={!gabarit || busy} onClick={() => gabaritAction(true)} className="btn-secondary min-h-11 text-sm disabled:cursor-not-allowed disabled:opacity-50">{p.gabarits.apercu}</button>
          {apercu && apercu.length > 0 && <button type="button" disabled={busy} onClick={() => gabaritAction(false)} className="btn-primary min-h-11 text-sm">{p.gabarits.appliquer}</button>}
        </div>
        {gabarit && <p className="text-sm text-gray-600">{(p.gabarits.items as Record<string, { desc: string }>)[gabarit]?.desc}</p>}
        {apercu && (apercu.length === 0 ? <p className="text-sm text-gray-600">{p.gabarits.aucunChangement}</p> : (
          <ul aria-label={p.gabarits.changements} className="list-disc space-y-1 pl-5 text-sm text-gray-700">{apercu.map((c, i) => <li key={i}>{libelleChangement(c)}</li>)}</ul>
        ))}
      </section>

      {/* Un bloc par terme, replié : le libellé en vigueur reste visible, les saisies restent montées pour l'enregistrement global. */}
      <section aria-label={p.vocabulaire.title}>
        <h2 className="text-xl font-semibold text-gray-900">{p.vocabulaire.title}</h2>
        <p className="mb-4 mt-1 max-w-prose text-sm text-gray-600">{p.vocabulaire.hint}</p>
        <div className="card mb-3 p-4" role="group" aria-label={t.strategie.depart.niveauxTitre}>
          <h3 className="text-base font-semibold text-gray-900">{t.strategie.depart.niveauxTitre}</h3>
          <p className="mt-1 text-sm text-gray-600">{t.strategie.depart.niveauxAide}</p>
          <div className="mt-3 flex flex-wrap gap-2">
            {t.strategie.depart.niveaux.map((mots, i) => (
              <button key={mots[0]} type="button" className="btn-secondary text-sm" onClick={() => choisirNiveaux(i)}>{mots[1]} › {mots[3]}</button>
            ))}
          </div>
        </div>
        <div className="space-y-2">
          {(Object.keys(VOCAB_TERMS) as VocabTerm[]).map(term => (
            <SectionRepliable key={term} niveau={3} titre={termLabels[term]} resume={[...new Set(Object.values(vocab[term] ?? {}))].filter(Boolean).join(' · ')}>
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                <label className="text-sm font-medium text-gray-700 sm:col-span-2 lg:col-span-3 lg:max-w-md">{p.vocabulaire.general}
                  <input aria-label={`${termLabels[term]} — ${p.vocabulaire.general}`} value={vocab[term]?.['*'] ?? ''} maxLength={60} onChange={e => setLabel(term, '*', e.target.value)} className="input mt-1 block" />
                </label>
                {VOCAB_LOCALES.map(l => (
                  <label key={l} className="text-sm font-medium text-gray-700">{l.toUpperCase()}
                    <input aria-label={`${termLabels[term]} — ${l.toUpperCase()}`} value={vocab[term]?.[l] ?? ''} maxLength={60} onChange={e => setLabel(term, l, e.target.value)} className="input mt-1 block" />
                  </label>
                ))}
              </div>
            </SectionRepliable>
          ))}
        </div>
      </section>

      <section className="card p-4 sm:p-5" aria-label={p.champs.title}>
        <h2 className="text-xl font-semibold text-gray-900">{p.champs.title}</h2>
        <p className="mb-4 mt-1 max-w-prose text-sm text-gray-600">{p.champs.hint.replace('{n}', String(MAX_CHAMPS_PAR_MODULE))}</p>
        {aucunChamp && <p className="mb-3 text-sm text-gray-700">{p.champs.vide}</p>}
        {CHAMPS_MODULES.map(mod => {
          const modName = (p.champs.modules as Record<string, string>)[mod]
          const defs = champs[mod] ?? []
          return (
            <div key={mod} className="space-y-3 border-t border-gray-200 py-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-base font-semibold text-gray-900">{modName}</h3>
                {defs.length < MAX_CHAMPS_PAR_MODULE && <button type="button" aria-label={`${p.champs.add} — ${modName}`} onClick={() => addChamp(mod)} className="inline-flex min-h-9 items-center gap-1.5 rounded-lg px-2 text-sm font-medium text-ebios-700 hover:bg-ebios-50 pointer-coarse:min-h-11"><Plus size={16} aria-hidden="true" />{p.champs.add}</button>}
              </div>
              {defs.map((d, i) => (
                <div key={i} className="flex flex-wrap items-end gap-3 rounded-lg border border-gray-200 bg-gray-50 p-3">
                  <label className="w-full text-sm font-medium text-gray-700 sm:w-64">{p.champs.label}<input aria-label={p.champs.label} value={d.label} maxLength={80} onChange={e => setChamp(mod, i, { label: e.target.value })} className="input mt-1 block" /></label>
                  <label className="text-sm font-medium text-gray-700">{p.champs.type}
                    <select aria-label={p.champs.type} value={d.type} onChange={e => setChamp(mod, i, { type: e.target.value as ChampDef['type'] })} className="input mt-1 block">{CHAMP_TYPES.map(x => <option key={x} value={x}>{(p.champs.types as Record<string, string>)[x]}</option>)}</select>
                  </label>
                  {d.type === 'LISTE' && <label className="w-full text-sm font-medium text-gray-700 sm:w-64">{p.champs.options}<input aria-label={p.champs.options} value={(d.options ?? []).join(', ')} onChange={e => setChamp(mod, i, { options: e.target.value.split(',').map(x => x.trim()).filter(Boolean) })} className="input mt-1 block" /></label>}
                  <label className="flex min-h-11 items-center gap-1.5 text-sm text-gray-700"><input type="checkbox" aria-label={p.champs.requis} checked={!!d.requis} onChange={e => setChamp(mod, i, { requis: e.target.checked })} />{p.champs.requis}</label>
                  <label className="text-sm font-medium text-gray-700">{p.champs.roles}
                    <select multiple aria-label={p.champs.roles} value={d.roles ?? []} onChange={e => setChamp(mod, i, { roles: [...e.target.selectedOptions].map(o => o.value) })} className="input mt-1 block h-24">{ROLES_CHAMP.map(r => <option key={r} value={r}>{roles[r] ?? r}</option>)}</select>
                  </label>
                  <button type="button" onClick={() => removeChamp(mod, i)} aria-label={`${p.champs.remove} ${d.label}`.trim()} className="inline-flex min-h-11 items-center gap-1.5 rounded-lg px-2 text-sm text-gray-700 hover:bg-red-50 hover:text-red-700"><Trash2 size={16} aria-hidden="true" />{p.champs.remove}</button>
                </div>
              ))}
            </div>
          )
        })}
      </section>

      {/* Enregistrement global (vocabulaire et champs) : toujours à portée, quel que soit le bloc ouvert. */}
      <div className="sticky bottom-0 flex flex-wrap items-center gap-3 border-t border-gray-200 bg-gray-50 py-3">
        <button type="button" disabled={busy} onClick={enregistrer} className="btn-primary text-sm">{p.save}</button>
        {msg && <span role="status" className="text-sm text-gray-700">{msg}</span>}
      </div>
    </div>
  )
}
