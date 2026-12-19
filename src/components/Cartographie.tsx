'use client'

// ─── Cartographie des risques ─────────────────────────────────────────────────
//
// Vue cartographique transverse des risques : heatmap gravité × vraisemblance
// (buildHeatmap) et agrégations par dimension (entité, processus, taxonomie…),
// filtrables (lib/risk-filters) et confrontées à l'appétit au risque
// (lib/appetit). Couleurs de la matrice configurée (lib/risk-scale).

import RisquesViewTabs from '@/components/RisquesViewTabs'
import { Map as MapIcon, Target } from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import { useTranslation } from '@/lib/i18n/context'
import { taxonomieLabel, type TaxonomieNode } from '@/lib/taxonomie'
import {
  buildHeatmap, aggregateByDimension,
  type CartoRisk, type CartoMode, type CartoDimension, type NiveauBucket,
} from '@/lib/cartographie'
import { buildRiskMatrixModel, type ScaleConfig } from '@/lib/risk-scale'
import { readableTextColor } from '@/lib/contrast-color'
import { applyFilters, distinctEntites, filtersToQuery } from '@/lib/risk-filters'
import { useReferentielEntites } from '@/lib/use-referentiel-entites'
import { synthetiserAppetit, celluleHorsAppetit, type AppetitConfig } from '@/lib/appetit'
import { publicationFailureMessage } from '@/lib/risk-publication'
import { useFiltresUrl } from '@/lib/use-filtres-url'
import RiskFiltersBar from '@/components/RiskFiltersBar'

/** Ajoute un canal alpha (hex 2 caractères) à une couleur hex #rrggbb. */
function withAlpha(hex: string, alpha: string): string {
  const h = String(hex ?? '').replace('#', '')
  return /^[0-9a-fA-F]{6}$/.test(h) ? `#${h}${alpha}` : hex
}

type PublishAnalyse = { id: string; nom: string; organisation: string | null; risquesCount: number; dejaPublies: number }

// Le registre renvoie aussi statut et niveaux calculés : nécessaires au filtrage.
type FilterableCartoRisk = CartoRisk & {
  statut: string
  niveauInherent: number | null
  niveauResiduel: number | null
  familleRisqueTic?: string | null
  provenance?: string | null
}

const BUCKET_BG: Record<NiveauBucket, string> = {
  faible: 'bg-green-100 text-green-800 dark:bg-green-500/15 dark:text-green-300',
  moyen: 'bg-amber-100 text-amber-800 dark:bg-amber-500/15 dark:text-amber-300',
  eleve: 'bg-red-100 text-red-800 dark:bg-red-500/20 dark:text-red-300',
}
/** Message de fin de publication : créés / mis à jour, et demandes de double validation transmises (réponse de /api/risk-items/publish). */
export function messagePublication(c: { publishOk: string; publishValidations: string }, data: { crees?: number; maj?: number; demandesValidation?: number }): string {
  const base = c.publishOk.replace('{crees}', String(data.crees ?? 0)).replace('{maj}', String(data.maj ?? 0))
  return data.demandesValidation && data.demandesValidation > 0 ? `${base} ${c.publishValidations.replace('{n}', String(data.demandesValidation))}` : base
}

export default function Cartographie({ canPublish, scaleConfig }: { canPublish: boolean; scaleConfig?: Partial<ScaleConfig> | null }) {
  const { t, locale } = useTranslation()
  const c = t.cartographie
  // Matrice configurée (échelles + seuils) : la heat map reprend EXACTEMENT ses
  // couleurs de paliers et sa taille d'échelle, comme la matrice de /configuration.
  const matrix = useMemo(() => buildRiskMatrixModel(scaleConfig ?? null), [scaleConfig])
  const cellColorAt = useMemo(() => {
    const m = new Map<string, string>()
    matrix.cells.flat().forEach(cl => m.set(`${cl.gravite}:${cl.vraisemblance}`, cl.couleur))
    return m
  }, [matrix])
  const [risks, setRisks] = useState<FilterableCartoRisk[]>([])
  const [taxo, setTaxo] = useState<TaxonomieNode[]>([])
  const [procs, setProcs] = useState<{ id: string; nom: string }[]>([])
  const [analyses, setAnalyses] = useState<PublishAnalyse[]>([])
  const [loading, setLoading] = useState(true)
  const [dimension, setDimension] = useState<CartoDimension>('taxonomie')
  // Filtres (et mode inhérent/résiduel) portés par l'URL : lien partageable, retour arrière.
  const [filters, setFilters] = useFiltresUrl()
  const mode: CartoMode = filters.mode === 'inherent' ? 'inherent' : 'residual'
  const setMode = (m: CartoMode) => setFilters({ ...filters, mode: m })
  const [publishing, setPublishing] = useState<string | null>(null)
  const [flash, setFlash] = useState<string | null>(null)
  // Appétit au risque (gouvernance) : seuil global + surcharges par catégorie.
  const [appetit, setAppetit] = useState<AppetitConfig | null>(null)
  const [appetitMeta, setAppetitMeta] = useState<{ canEdit: boolean; seuilMin: number; seuilMax: number }>({ canEdit: false, seuilMin: 1, seuilMax: 25 })
  const [appetitOpen, setAppetitOpen] = useState(false)
  const [savingAppetit, setSavingAppetit] = useState(false)

  const tr = useMemo(() => (key: string) => key.split('.').reduce<unknown>((o, k) => (o as Record<string, unknown>)?.[k], t) as string ?? '', [t])

  async function reload() {
    const [rr, tt, pp, aa, ap] = await Promise.all([
      fetch('/api/risk-items').then(x => x.ok ? x.json() : { risks: [] }),
      fetch('/api/taxonomie').then(x => x.ok ? x.json() : { taxonomie: [] }),
      fetch('/api/processus').then(x => x.ok ? x.json() : { processus: [] }),
      canPublish ? fetch('/api/risk-items/publish').then(x => x.ok ? x.json() : { analyses: [] }) : Promise.resolve({ analyses: [] }),
      fetch('/api/appetit').then(x => x.ok ? x.json() : null),
    ])
    setRisks(rr.risks ?? []); setTaxo(tt.taxonomie ?? []); setProcs(pp.processus ?? []); setAnalyses(aa.analyses ?? [])
    if (ap?.active) { setAppetit(ap.appetit as AppetitConfig); setAppetitMeta({ canEdit: !!ap.canEdit, seuilMin: ap.seuilMin, seuilMax: ap.seuilMax }) }
    setLoading(false)
  }

  // Position de l'appétit : seuil global (borne sur le niveau produit G×V).
  const seuilGlobal = appetit?.seuilGlobal ?? null
  const appetitDefini = !!appetit && (appetit.seuilGlobal != null || Object.keys(appetit.parCategorie ?? {}).length > 0)

  function setSeuilGlobal(v: string) {
    setAppetit(a => ({ seuilGlobal: v === '' ? null : Number(v), parCategorie: a?.parCategorie ?? {} }))
  }
  function setSeuilCategorie(code: string, v: string) {
    setAppetit(a => {
      const parCategorie = { ...(a?.parCategorie ?? {}) }
      if (v === '') delete parCategorie[code]; else parCategorie[code] = Number(v)
      return { seuilGlobal: a?.seuilGlobal ?? null, parCategorie }
    })
  }
  async function saveAppetit() {
    setSavingAppetit(true); setFlash(null)
    const res = await fetch('/api/appetit', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(appetit) })
    setSavingAppetit(false)
    if (res.ok) { const d = await res.json(); setAppetit(d.appetit as AppetitConfig); setFlash(c.appetitSaved) }
    else setFlash(c.appetitErr)
  }
  useEffect(() => { reload() }, []) // eslint-disable-line react-hooks/exhaustive-deps

  // Le mode (inhérent/résiduel) pilote aussi l'évaluation du filtre de niveau.
  // Référentiel des entités (consolidation) : filtre par entité liée, sous-entités incluses.
  const referentiel = useReferentielEntites()
  const shown = useMemo(() => applyFilters(risks, { ...filters, mode }, { entites: referentiel }), [risks, filters, mode, referentiel])
  const entites = useMemo(() => distinctEntites(risks), [risks])

  const heat = useMemo(() => buildHeatmap(shown, mode), [shown, mode])
  const cellIndex = useMemo(() => {
    const m = new Map<string, typeof heat.cells[number]>()
    heat.cells.forEach(cell => m.set(`${cell.gravite}:${cell.vraisemblance}`, cell))
    return m
  }, [heat])
  const buckets = useMemo(() => aggregateByDimension(shown, dimension, mode), [shown, dimension, mode])
  const shownById = useMemo(() => new Map(shown.map(r => [r.id, r])), [shown])
  // Dépassements d'appétit sur le périmètre affiché (l'appétit porte sur le RÉSIDUEL).
  const appetitSynthese = useMemo(
    () => (appetit ? synthetiserAppetit(shown.map(r => ({ taxonomieCode: r.taxonomieCode, niveauResiduel: r.niveauResiduel })), appetit) : null),
    [shown, appetit],
  )

  // Export du périmètre AFFICHÉ (filtres + mode) ; `lang` localise le rapport PDF.
  function exportAs(format: 'csv' | 'xlsx' | 'pdf') {
    const p = new URLSearchParams(filtersToQuery({ ...filters, mode }))
    p.set('format', format)
    if (format === 'pdf') p.set('lang', locale)
    window.location.href = `/api/risk-items/export?${p.toString()}`
  }

  function dimLabel(key: string, label: string | null): string {
    if (key === '') return c.nonRenseigne
    if (dimension === 'taxonomie') {
      const node = taxo.find(n => n.code === key)
      return node ? taxonomieLabel(node, tr) : key
    }
    return label ?? key
  }

  async function publier(id: string) {
    setPublishing(id); setFlash(null)
    const res = await fetch('/api/risk-items/publish', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ analyseId: id }) })
    const data = await res.json().catch(() => ({}))
    setPublishing(null)
    if (res.ok) { setFlash(messagePublication(c, data)); reload() }
    else setFlash(publicationFailureMessage(res.status, data.error, { general: c.publishErr, duplicate: c.publishConflict }))
  }

  // Dimensions de la grille = échelles configurées (gravité en lignes haut→bas, vraisemblance en colonnes)
  const gravites = [...matrix.graviteLevels].map(l => l.niveau).sort((a, b) => b - a)
  const vraisemblances = [...matrix.vraisemblanceLevels].map(l => l.niveau).sort((a, b) => a - b)
  const toggle = 'px-3 py-1.5 rounded-lg text-sm font-medium transition-colors'
  const on = 'bg-ebios-100 text-ebios-700 dark:bg-ebios-500/20 dark:text-ebios-200'
  const off = 'text-gray-600 hover:bg-gray-100 dark:text-gray-300 dark:hover:bg-gray-700'

  return (
    <div>
      <RisquesViewTabs current="carte" />
      <div className="flex items-center justify-between mb-1 flex-wrap gap-2">
        <h1 className="text-2xl font-bold text-gray-800 dark:text-gray-100"><MapIcon size={22} className="inline align-[-0.15em] mr-2" aria-hidden="true" /> {c.title}</h1>
        <div className="flex gap-1 bg-gray-100 dark:bg-gray-800 rounded-lg p-0.5">
          <button className={`${toggle} ${mode === 'inherent' ? on : off}`} onClick={() => setMode('inherent')}>{c.inherent}</button>
          <button className={`${toggle} ${mode === 'residual' ? on : off}`} onClick={() => setMode('residual')}>{c.residual}</button>
        </div>
      </div>
      <p className="text-sm text-gray-500 dark:text-gray-400 mb-5">{c.subtitle}</p>

      {loading ? <p className="text-gray-400">…</p> : (
        <>
          <RiskFiltersBar
            filters={filters} onChange={setFilters} taxo={taxo} tr={tr}
            processus={procs} entites={entites} referentiel={referentiel} onExport={exportAs}
          />

          {/* Bandeau de synthèse (sur le périmètre filtré) */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 mb-6">
            <Stat label={c.total} value={shown.length} />
            <Stat label={c.eleves} value={heat.parBucket.eleve} tone="eleve" />
            <Stat label={c.moyens} value={heat.parBucket.moyen} tone="moyen" />
            {appetitDefini && appetitSynthese
              ? <Stat label={c.appetitHorsTile} value={appetitSynthese.horsAppetit} tone={appetitSynthese.horsAppetit > 0 ? 'eleve' : undefined} />
              : <Stat label={c.nonCotes} value={heat.totalNonCote} />}
          </div>

          {/* Appétit au risque — panneau de gouvernance (repliable) */}
          {appetit && (
            <div className="card p-4 mb-6">
              <button onClick={() => setAppetitOpen(o => !o)} className="w-full flex items-center justify-between text-left" aria-expanded={appetitOpen}>
                <span className="text-sm font-semibold text-gray-700 dark:text-gray-200"><Target size={15} className="inline align-[-0.15em] mr-1.5" aria-hidden="true" /> {c.appetitTitle}</span>
                <span className="text-xs text-gray-400">
                  {seuilGlobal != null ? c.appetitSeuilGlobal + ' ' + seuilGlobal : c.appetitAucun}
                  {appetitSynthese && appetitSynthese.horsAppetit > 0 && <span className="ml-2 text-red-600 dark:text-red-400 font-semibold">· {appetitSynthese.horsAppetit} {c.appetitHorsTile}</span>}
                  <span className="ml-2">{appetitOpen ? '▾' : '▸'}</span>
                </span>
              </button>
              {appetitOpen && (
                <div className="mt-4 border-t border-gray-100 dark:border-gray-800 pt-4">
                  <p className="text-xs text-gray-500 dark:text-gray-400 mb-3">{c.appetitSubtitle}</p>
                  <div className="flex items-center gap-2 mb-4">
                    <label className="text-sm text-gray-700 dark:text-gray-300 w-48">{c.appetitSeuilGlobal}</label>
                    <input type="number" min={appetitMeta.seuilMin} max={appetitMeta.seuilMax} disabled={!appetitMeta.canEdit}
                      value={seuilGlobal ?? ''} onChange={e => setSeuilGlobal(e.target.value)}
                      placeholder={c.appetitAucun} className="input w-24 disabled:opacity-60" />
                    <span className="text-xs text-gray-400">/ {appetitMeta.seuilMax}</span>
                  </div>
                  <p className="text-xs font-semibold text-gray-600 dark:text-gray-300 mb-2">{c.appetitParCategorie}</p>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 mb-4">
                    {taxo.map(cat => (
                      <div key={cat.code} className="flex items-center gap-2">
                        <label className="text-sm text-gray-600 dark:text-gray-300 flex-1 truncate" title={taxonomieLabel(cat, tr)}>{taxonomieLabel(cat, tr)}</label>
                        <input type="number" min={appetitMeta.seuilMin} max={appetitMeta.seuilMax} disabled={!appetitMeta.canEdit}
                          value={appetit.parCategorie?.[cat.code] ?? ''} onChange={e => setSeuilCategorie(cat.code, e.target.value)}
                          placeholder="—" className="input w-20 disabled:opacity-60" />
                      </div>
                    ))}
                  </div>
                  {appetitMeta.canEdit && (
                    <button onClick={saveAppetit} disabled={savingAppetit} className="btn-primary text-sm disabled:opacity-60">
                      {savingAppetit ? '…' : c.appetitSave}
                    </button>
                  )}
                </div>
              )}
            </div>
          )}

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            {/* Heat map gravité × vraisemblance */}
            <div className="card p-4">
              <p className="text-sm font-semibold text-gray-700 dark:text-gray-200 mb-3">{c.heatmapTitle}</p>
              <div className="flex">
                <div className="flex flex-col justify-around pr-2 text-[10px] font-medium text-gray-400 uppercase"><span className="[writing-mode:vertical-rl] rotate-180 self-center">{c.axisGravite}</span></div>
                <div className="flex-1">
                  <div className="grid" style={{ gridTemplateColumns: `auto repeat(${vraisemblances.length}, 1fr)` }}>
                    {gravites.map(g => (
                      <div key={g} className="contents">
                        <div className="flex items-center justify-center text-xs text-gray-400 font-medium pr-1">{g}</div>
                        {vraisemblances.map(v => {
                          const cell = cellIndex.get(`${g}:${v}`)
                          const n = cell?.risqueIds.length ?? 0
                          // Couleur = palier de la matrice CONFIGURÉE (vide = tinté clair).
                          const couleur = cellColorAt.get(`${g}:${v}`) ?? '#9ca3af'
                          // Cellule au-delà de l'appétit global, ou contenant un risque au-dessus du seuil de sa catégorie.
                          const horsAppetit = celluleHorsAppetit(g, v, (cell?.risqueIds ?? []).flatMap(id => { const r = shownById.get(id); return r ? [{ taxonomieCode: r.taxonomieCode, niveauResiduel: r.niveauResiduel }] : [] }), appetit)
                          return (
                            <div key={v} title={`G${g} × V${v} — ${n}${horsAppetit ? ` · ${c.appetitHorsTile}` : ''}`}
                              style={{ backgroundColor: n === 0 ? withAlpha(couleur, '26') : couleur, color: n === 0 ? undefined : readableTextColor(couleur) }}
                              className={`aspect-square m-0.5 rounded-sm flex items-center justify-center text-sm font-bold ${n === 0 ? 'text-gray-300 dark:text-gray-600' : ''} ${horsAppetit ? 'ring-2 ring-inset ring-red-600/70 dark:ring-red-400/70' : ''}`}>
                              {n > 0 ? n : ''}
                            </div>
                          )
                        })}
                      </div>
                    ))}
                    <div className="flex items-center justify-center text-xs text-gray-400 pr-1" />
                    {vraisemblances.map(v => <div key={v} className="flex items-center justify-center text-xs text-gray-400 font-medium pt-1">{v}</div>)}
                  </div>
                  <p className="text-center text-[10px] font-medium text-gray-400 uppercase mt-1">{c.axisVraisemblance}</p>
                </div>
              </div>
            </div>

            {/* Ventilation par dimension */}
            <div className="card p-4">
              <div className="flex items-center justify-between mb-3 flex-wrap gap-2">
                <p className="text-sm font-semibold text-gray-700 dark:text-gray-200">{c.ventilationTitle}</p>
                <div className="flex gap-1 bg-gray-100 dark:bg-gray-800 rounded-lg p-0.5">
                  {(['taxonomie', 'processus', 'entite'] as CartoDimension[]).map(d => (
                    <button key={d} className={`${toggle} text-xs ${dimension === d ? on : off}`} onClick={() => setDimension(d)}>{c.dim[d]}</button>
                  ))}
                </div>
              </div>
              {buckets.length === 0 ? <p className="text-sm text-gray-400 italic py-4">{c.empty}</p> : (
                <ul className="space-y-2">
                  {buckets.map(b => (
                    <li key={b.key || '__none'} className="flex items-center gap-3">
                      <span className="flex-1 text-sm text-gray-700 dark:text-gray-200 truncate">{dimLabel(b.key, b.label)}</span>
                      <span className="text-xs text-gray-400">{b.count}</span>
                      <span className={`text-[11px] px-2 py-0.5 rounded-full font-medium min-w-8 text-center ${b.pireBucket ? BUCKET_BG[b.pireBucket] : 'bg-gray-100 text-gray-400'}`}>{b.maxNiveau ?? '—'}</span>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>

          {/* Publication depuis les analyses ACRA approuvées */}
          {canPublish && (
            <div className="card p-4 mt-6">
              <p className="text-sm font-semibold text-gray-700 dark:text-gray-200 mb-1">{c.publishTitle}</p>
              <p className="text-xs text-gray-500 dark:text-gray-400 mb-3">{c.publishSubtitle}</p>
              {flash && <p className="text-xs text-ebios-600 mb-2">{flash}</p>}
              {analyses.length === 0 ? <p className="text-sm text-gray-400 italic">{c.publishEmpty}</p> : (
                <ul className="divide-y divide-gray-100 dark:divide-gray-800">
                  {analyses.map(a => (
                    <li key={a.id} className="flex items-center gap-3 py-2">
                      <span className="flex-1 text-sm text-gray-700 dark:text-gray-200 truncate">{a.nom}{a.organisation && <span className="text-xs text-gray-400"> · {a.organisation}</span>}</span>
                      <span className="text-xs text-gray-400">{c.publishCount.replace('{n}', String(a.risquesCount))}</span>
                      {a.dejaPublies > 0 && <span className="text-[10px] px-1.5 py-0.5 rounded-sm bg-green-100 text-green-700 dark:bg-green-500/15 dark:text-green-300">{c.publishDone.replace('{n}', String(a.dejaPublies))}</span>}
                      <button onClick={() => publier(a.id)} disabled={publishing === a.id} className="btn-secondary text-xs disabled:opacity-50">{publishing === a.id ? '…' : (a.dejaPublies > 0 ? c.publishAgain : c.publishBtn)}</button>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}
        </>
      )}
    </div>
  )
}

function Stat({ label, value, tone }: { label: string; value: number; tone?: NiveauBucket }) {
  const color = tone === 'eleve' ? 'text-red-600 dark:text-red-400' : tone === 'moyen' ? 'text-amber-600 dark:text-amber-400' : 'text-gray-800 dark:text-gray-100'
  return (
    <div className="card p-3">
      <p className="text-xs text-gray-500 dark:text-gray-400">{label}</p>
      <p className={`text-2xl font-bold ${color}`}>{value}</p>
    </div>
  )
}
