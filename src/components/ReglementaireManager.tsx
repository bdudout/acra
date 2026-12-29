'use client'

// ─── Classification réglementaire des incidents (DORA) ────────────────────────
//
// Qualifie les incidents au regard des critères du RTS (UE) 2024/1772 (art. 6 :
// services critiques ; art. 9 § 1 à 6 : seuils d'importance significative) →
// classe MAJEUR (art. 8 § 1) / SIGNIFICATIF (non majeur, à surveiller) / MINEUR
// et obligations de notification déclenchées. Cf. lib/dora et lib/dora-reporting.
// `?incident=<id>` (lien de la fenêtre Déclaration d'un incident, n° 46) ouvre son évaluation.

import { Download } from 'lucide-react'
import { Fragment, useEffect, useRef, useState } from 'react'
import { useTranslation } from '@/lib/i18n/context'
import EnTetePage from '@/components/ui/EnTetePage'
import Illustration from '@/components/ui/Illustration'

type DoraClasse = 'MAJEUR' | 'SIGNIFICATIF' | 'MINEUR'
// Champs de lib/dora DoraCriteres, ordonnés selon le RTS 2024/1772 : art. 9 § 1 a–f, § 3 a–b, § 6 ; art. 6.
const NUM_FIELDS = ['clientsPct', 'clientsAffectes', 'contrepartiesPct', 'transactionsNombrePct', 'transactionsValeurPct', 'transactionsAffectees', 'dureeIncidentMinutes', 'dureeIndispoMinutes', 'impactEconomique'] as const
const BOOL_FIELDS = ['serviceCritique', 'clientsImportants', 'reputation', 'etendueGeo', 'pertesDonnees', 'accesMalveillant'] as const
type Criteres = Partial<Record<(typeof NUM_FIELDS)[number], number | null> & Record<(typeof BOOL_FIELDS)[number], boolean>>
interface IncidentRow {
  id: string; intitule: string; statut: string; dateSurvenance: string | null
  montantBrut: number | null; recuperations: number | null
  criteres: Criteres; evalue: boolean; classe: DoraClasse | null; declenches: string[]
  /** Horodaté « majeur » ou notifié, mais plus majeur selon le RTS 2024/1772. */
  aReevaluer?: boolean
}
interface Data {
  active: boolean; incidents: IncidentRow[]
  synthese: { evalues: number; majeurs: number; significatifs: number; mineurs: number }
  ldc: { nbIncidents: number; perteBruteTotale: number; recuperationsTotales: number; perteNetteTotale: number }
  canAssess: boolean
}

const CLASSE_BADGE: Record<DoraClasse, string> = {
  MAJEUR: 'bg-red-100 text-red-800 dark:bg-red-500/20 dark:text-red-300',
  SIGNIFICATIF: 'bg-amber-100 text-amber-800 dark:bg-amber-500/15 dark:text-amber-300',
  MINEUR: 'bg-green-100 text-green-800 dark:bg-green-500/15 dark:text-green-300',
}

// Cellule du tableau : bloc sous 768 px (carte), cellule au-delà ; l'intitulé de colonne n'est écrit que dans la carte.
const cellule = 'block px-4 py-1 md:table-cell md:py-3 md:align-top'
const intituleMobile = (texte: string) => <span className="mr-1 text-gray-600 md:hidden">{texte} :</span>

export default function ReglementaireManager({ canAssess }: { canAssess: boolean }) {
  const { t, locale } = useTranslation()
  const r = t.reglementaire
  const [data, setData] = useState<Data | null>(null)
  const [loading, setLoading] = useState(true)
  const [editing, setEditing] = useState<string | null>(null)
  const [erreur, setErreur] = useState(false)
  const [form, setForm] = useState<Record<string, string | boolean>>({})

  async function reload() {
    const d = await fetch('/api/reglementaire/dora').then(x => x.ok ? x.json() : null)
    setData(d); setLoading(false)
  }
  useEffect(() => { reload() }, [])

  // Lien profond depuis un incident : ouvrir une seule fois son évaluation (si le rôle le permet).
  const cibleTraitee = useRef(false)
  useEffect(() => {
    if (cibleTraitee.current || !data || !canAssess) return
    cibleTraitee.current = true
    const cible = new URLSearchParams(window.location.search).get('incident')
    const row = cible ? data.incidents.find(x => x.id === cible) : undefined
    if (!row) return
    openEdit(row)
    document.getElementById(`dora-${row.id}`)?.scrollIntoView({ block: 'center' })
    // eslint-disable-next-line react-hooks/exhaustive-deps -- openEdit ne dépend que de setState
  }, [data, canAssess])

  const euros = (n: number) => new Intl.NumberFormat(locale, { style: 'currency', currency: 'EUR', maximumFractionDigits: 0 }).format(n)

  function openEdit(row: IncidentRow) {
    setEditing(row.id); setErreur(false)
    const f: Record<string, string | boolean> = {}
    for (const k of NUM_FIELDS) f[k] = row.criteres[k] == null ? '' : String(row.criteres[k])
    for (const k of BOOL_FIELDS) f[k] = row.criteres[k] === true
    setForm(f)
  }
  async function save(id: string) {
    const body: Record<string, unknown> = {}
    for (const k of NUM_FIELDS) body[k] = form[k] === '' ? null : Number(form[k])
    for (const k of BOOL_FIELDS) body[k] = form[k] === true
    setErreur(false)
    const res = await fetch(`/api/reglementaire/dora/${id}`, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }).catch(() => null)
    if (res?.ok) { setEditing(null); reload() } else setErreur(true)
  }

  if (loading) return <p role="status" className="text-gray-600">{t.loading}</p>
  if (!data?.active) return <p className="text-gray-600">{r.inactive}</p>
  const s = data.synthese, l = data.ldc
  const nbAReevaluer = data.incidents.filter(i => i.aReevaluer).length

  return (
    <div>
      <EnTetePage className="mb-2" titre={r.title} sousTitre={r.subtitle} actions={
        // eslint-disable-next-line @next/next/no-html-link-for-pages -- téléchargement servi par une route API, pas une page
        <a href="/api/reglementaire/dora?format=csv" className="btn-secondary inline-flex items-center gap-2 text-sm"><Download size={16} aria-hidden="true" />{r.exportCsv}</a>
      } />
      <p className="mb-6 max-w-4xl text-sm text-gray-600">{r.disclaimer}</p>

      {nbAReevaluer > 0 && (
        <div role="status" className="mb-5 rounded-lg border border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-900 dark:border-amber-500/40 dark:bg-amber-500/10 dark:text-amber-200">
          <p className="font-semibold">{r.aReevaluerBandeau.replace('{n}', String(nbAReevaluer))}</p>
          <p className="text-sm mt-1">{r.aReevaluerAide}</p>
        </div>
      )}

      {/* KPI DORA */}
      <h2 className="mb-2 text-xl font-semibold text-gray-900">{r.doraTitle}</h2>
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 mb-6">
        <Tile label={r.kpiMajeurs} value={s.majeurs} tone={s.majeurs > 0 ? 'red' : undefined} />
        <Tile label={r.kpiSignificatifs} value={s.significatifs} tone={s.significatifs > 0 ? 'amber' : undefined} />
        <Tile label={r.kpiMineurs} value={s.mineurs} />
        <Tile label={r.kpiEvalues} value={s.evalues} />
      </div>

      {/* LDC (ACPR) */}
      <h2 className="mb-2 text-xl font-semibold text-gray-900">{r.ldcTitle}</h2>
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 mb-6">
        <Tile label={r.ldcIncidents} value={l.nbIncidents} />
        <Tile label={r.ldcBrut} value={euros(l.perteBruteTotale)} />
        <Tile label={r.ldcRecup} value={euros(l.recuperationsTotales)} />
        <Tile label={r.ldcNet} value={euros(l.perteNetteTotale)} />
      </div>

      {/* Registre d'incidents TIC */}
      <div className="card md:overflow-x-auto">
        {/* Sous 768 px, chaque ligne devient une carte. */}
        <table role="table" className="block w-full text-sm md:table">
          <thead role="rowgroup" className="hidden md:table-header-group">
            <tr role="row" className="border-b border-gray-200 text-left text-gray-600">
              <th className="px-4 py-3 font-medium">{r.colIncident}</th>
              <th className="px-4 py-3 font-medium">{r.colClasse}</th>
              <th className="px-4 py-3 font-medium">{r.colCriteres}</th>
              <th className="px-4 py-3 text-right font-medium">{r.colAction}</th>
            </tr>
          </thead>
          <tbody role="rowgroup" className="block md:table-row-group">
            {data.incidents.length === 0 ? <tr className="max-md:block"><td colSpan={4} className="px-4 py-6 text-center text-base text-gray-600 max-md:block"><Illustration id="V23" />{r.empty}</td></tr>
              : data.incidents.map(row => (
                <Fragment key={row.id}>
                  <tr id={`dora-${row.id}`} role="row" className="block border-b border-gray-200 py-3 md:table-row md:py-0">
                    <td role="cell" className={cellule}>
                      <div className="text-base font-medium text-gray-900">{row.intitule}</div>
                      <div className="text-sm text-gray-600">{row.dateSurvenance ? new Date(row.dateSurvenance).toLocaleDateString(locale) : ''}</div>
                    </td>
                    <td role="cell" className={cellule}>
                      {intituleMobile(r.colClasse)}{row.classe
                        ? <span className={`inline-block text-sm px-2 py-0.5 rounded-full font-medium ${CLASSE_BADGE[row.classe]}`}>{r.classeLabels[row.classe]}</span>
                        : <span className="text-sm text-gray-600 italic">{r.nonEvalue}</span>}
                      {row.aReevaluer && <span className="ml-1 inline-block text-sm px-2 py-0.5 rounded-full font-medium border border-amber-400 text-amber-800 dark:text-amber-300 whitespace-nowrap" title={r.aReevaluerAide}>{r.aReevaluer}</span>}
                    </td>
                    <td role="cell" className={`${cellule} text-gray-600`}>
                      {intituleMobile(r.colCriteres)}{row.declenches.length > 0 ? row.declenches.map(d => (r.critereLabels as Record<string, string>)[d] ?? d).join(', ') : '—'}
                    </td>
                    <td role="cell" className={`${cellule} md:text-right ${canAssess ? '' : 'max-md:hidden'}`}>
                      {canAssess && <button aria-expanded={editing === row.id} onClick={() => editing === row.id ? setEditing(null) : openEdit(row)} className="btn-secondary text-sm">{r.assess}</button>}
                    </td>
                  </tr>
                  {editing === row.id && (
                    <tr role="row" className="block border-b border-gray-200 bg-gray-50 md:table-row">
                      <td role="cell" colSpan={4} className="block px-4 py-3 md:table-cell">
                        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 mb-3">
                          <p className="text-sm text-gray-600 sm:col-span-2 lg:col-span-4">{r.regleMajeur}</p>
                          {NUM_FIELDS.map(f => (
                            <label key={f} className="text-sm text-gray-600 flex flex-col gap-1">
                              {r.criteres[f]}
                              <input type="number" min={0} max={f.endsWith('Pct') ? 100 : undefined} step="any" className="input" value={String(form[f] ?? '')} onChange={e => setForm(x => ({ ...x, [f]: e.target.value }))} />
                            </label>
                          ))}
                          {BOOL_FIELDS.map(f => (
                            <label key={f} className="text-sm text-gray-600 flex items-center gap-2 mt-4">
                              <input type="checkbox" checked={form[f] === true} onChange={e => setForm(x => ({ ...x, [f]: e.target.checked }))} />
                              {r.criteres[f]}
                            </label>
                          ))}
                        </div>
                        {erreur && <p role="alert" className="mb-3 text-sm text-red-700 dark:text-red-300">{r.saveError}</p>}
                        <div className="flex gap-2">
                          <button onClick={() => save(row.id)} className="btn-primary text-sm">{r.save}</button>
                          <button onClick={() => setEditing(null)} className="btn-secondary text-sm">{r.cancel}</button>
                        </div>
                      </td>
                    </tr>
                  )}
                </Fragment>
              ))}
          </tbody>
        </table>
      </div>
    </div>
  )
}

// Couleur réservée à un incident majeur ou significatif : une perte ou un incident mineur ne sont pas des alertes.
function Tile({ label, value, tone }: { label: string; value: number | string; tone?: 'red' | 'amber' }) {
  const color = tone === 'red' ? 'text-red-700' : tone === 'amber' ? 'text-amber-700' : 'text-gray-900'
  return (
    <div className="card px-4 py-3">
      <p className="text-sm text-gray-600">{label}</p>
      <p className={`text-2xl font-bold tabular-nums ${color}`}>{value}</p>
    </div>
  )
}
