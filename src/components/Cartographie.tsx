'use client'

// ─── Cartographie des risques ─────────────────────────────────────────────────
//
// Vue cartographique transverse des risques : heatmap gravité × vraisemblance
// (buildHeatmap) et agrégations par dimension (entité, processus, taxonomie…),
// filtrables (lib/risk-filters) et confrontées à l'appétit au risque
// (lib/appetit). Couleurs, libellés d'échelles et de paliers de la matrice configurée (lib/risk-scale) : case renseignée =
// couleur + nombre + palier écrit, case vide = fond neutre. La matrice est en lecture seule (aucune case cliquable).

import RisquesViewTabs from '@/components/RisquesViewTabs'
import EnTetePage from '@/components/ui/EnTetePage'
import SectionRepliable from '@/components/ui/SectionRepliable'
import Link from 'next/link'
import { Workflow } from 'lucide-react'
import { useEffect, useMemo, useState, type CSSProperties } from 'react'
import { useTranslation } from '@/lib/i18n/context'
import { taxonomieLabel, type TaxonomieNode } from '@/lib/taxonomie'
import {
  buildHeatmap, aggregateByDimension,
  type CartoRisk, type CartoMode, type CartoDimension,
} from '@/lib/cartographie'
import { niveauxDeRisque, traduirePalier, type NiveauDeRisque, buildRiskMatrixModel, type ScaleConfig } from '@/lib/risk-scale'
import PastilleNiveau, { PointNiveau } from '@/components/PastilleNiveau'
import { readableTextColor } from '@/lib/contrast-color'
import { activeFilterCount, applyFilters, distinctEntites, filtersToQuery } from '@/lib/risk-filters'
import { useReferentielEntites } from '@/lib/use-referentiel-entites'
import { synthetiserAppetit, celluleHorsAppetit, type AppetitConfig } from '@/lib/appetit'
import { publicationFailureMessage } from '@/lib/risk-publication'
import { useFiltresUrl } from '@/lib/use-filtres-url'
import RiskFiltersBar from '@/components/RiskFiltersBar'
import Illustration from '@/components/ui/Illustration'

type PublishAnalyse = { id: string; nom: string; organisation: string | null; risquesCount: number; dejaPublies: number }

// Le registre renvoie aussi statut et niveaux calculés : nécessaires au filtrage.
type FilterableCartoRisk = CartoRisk & {
  statut: string
  niveauInherent: number | null
  niveauResiduel: number | null
  familleRisqueTic?: string | null
  provenance?: string | null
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
  const cellAt = useMemo(() => new Map(matrix.cells.flat().map(cl => [`${cl.gravite}:${cl.vraisemblance}`, cl])), [matrix])
  // Un libellé d'échelle par défaut est traduit ; un libellé personnalisé reste inchangé.
  const trL = (l: string) => (t.scaleDefaults as Record<string, string>)[l] ?? l
  // Paliers de l'échelle de risque, du plus bas au plus haut (légende, compteurs, filtre).
  const paliers = useMemo(() => niveauxDeRisque(scaleConfig), [scaleConfig])
  const trN = (l: string) => traduirePalier(l, t.niveauxRisque)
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
  const [savingAppetit, setSavingAppetit] = useState(false)
  const [msgAppetit, setMsgAppetit] = useState<{ ok: boolean; texte: string } | null>(null)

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
    setSavingAppetit(true); setMsgAppetit(null)
    const res = await fetch('/api/appetit', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(appetit) })
    setSavingAppetit(false)
    if (res.ok) { const d = await res.json(); setAppetit(d.appetit as AppetitConfig); setMsgAppetit({ ok: true, texte: c.appetitSaved }) }
    else setMsgAppetit({ ok: false, texte: c.appetitErr })
  }
  useEffect(() => { reload() }, []) // eslint-disable-line react-hooks/exhaustive-deps

  // Le mode (inhérent/résiduel) pilote aussi l'évaluation du filtre de niveau.
  // Référentiel des entités (consolidation) : filtre par entité liée, sous-entités incluses.
  const referentiel = useReferentielEntites()
  const shown = useMemo(() => applyFilters(risks, { ...filters, mode }, { entites: referentiel, echelle: scaleConfig }), [risks, filters, mode, referentiel, scaleConfig])
  const entites = useMemo(() => distinctEntites(risks), [risks])

  const heat = useMemo(() => buildHeatmap(shown, mode, scaleConfig), [shown, mode, scaleConfig])
  const cellIndex = useMemo(() => {
    const m = new Map<string, typeof heat.cells[number]>()
    heat.cells.forEach(cell => m.set(`${cell.gravite}:${cell.vraisemblance}`, cell))
    return m
  }, [heat])
  const buckets = useMemo(() => aggregateByDimension(shown, dimension, mode, scaleConfig), [shown, dimension, mode, scaleConfig])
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
  const gravites = [...matrix.graviteLevels].sort((a, b) => b.niveau - a.niveau)
  const vraisemblances = [...matrix.vraisemblanceLevels].sort((a, b) => a.niveau - b.niveau)
  const toggle = 'px-3 py-1.5 rounded-md text-sm transition-colors pointer-coarse:min-h-11'
  const on = 'bg-ebios-100 text-ebios-800 font-semibold ring-1 ring-inset ring-ebios-600 dark:ring-ebios-300'
  const off = 'text-gray-700 hover:text-gray-900'
  const contourAppetit = 'outline-2 outline-offset-1 outline-red-700 dark:outline-red-400'

  return (
    <div>
      <RisquesViewTabs current="carte" />
      <EnTetePage titre={c.title} sousTitre={c.subtitle} actions={
        <div className="flex gap-1 rounded-lg bg-gray-100 p-0.5">
          <button type="button" aria-pressed={mode === 'inherent'} className={`${toggle} ${mode === 'inherent' ? on : off}`} onClick={() => setMode('inherent')}>{c.inherent}</button>
          <button type="button" aria-pressed={mode === 'residual'} className={`${toggle} ${mode === 'residual' ? on : off}`} onClick={() => setMode('residual')}>{c.residual}</button>
        </div>
      } />

      {loading ? <p className="text-gray-600">…</p> : (
        <>
          <RiskFiltersBar
            filters={filters} onChange={setFilters} taxo={taxo} tr={tr}
            processus={procs} entites={entites} referentiel={referentiel} niveaux={paliers} onExport={exportAs}
          />

          {/* Bandeau de synthèse (sur le périmètre filtré) */}
          <div className="mb-6 grid grid-cols-2 gap-3 sm:grid-cols-[repeat(auto-fit,minmax(8rem,1fr))]">
            <Stat label={c.total} value={shown.length} />
            {[...heat.niveaux].reverse().map(n => <Stat key={n.rang} label={trN(n.label)} value={n.nombre} niveau={n} />)}
            {appetitDefini && appetitSynthese
              ? <Stat label={c.appetitHorsTile} value={appetitSynthese.horsAppetit} alerte />
              : <Stat label={c.nonCotes} value={heat.totalNonCote} />}
          </div>

          <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
            {/* Heat map gravité × vraisemblance */}
            <section className="card p-4">
              <h2 className="mb-3 text-xl font-semibold text-gray-900">{c.heatmapTitle}</h2>
              <p aria-hidden="true" className="mb-1 text-sm font-semibold text-gray-700">↑ {c.axisGravite}</p>
              <div role="table" aria-label={c.heatmapTitle} style={{ '--colonnes': vraisemblances.length } as CSSProperties}
                className="grid grid-cols-[repeat(var(--colonnes),minmax(0,1fr))] gap-1.5 sm:grid-cols-[minmax(6rem,auto)_repeat(var(--colonnes),minmax(0,1fr))]">
                {gravites.map(({ niveau: g, label: nomG }) => (
                  <div key={g} role="row" className="contents">
                    {/* Téléphone : le libellé de la ligne passe au-dessus de ses cases, qui gardent toute la largeur. */}
                    <div role="rowheader" className="col-span-full flex items-center gap-1 text-sm text-gray-700 sm:col-span-1 sm:justify-end sm:pr-1 sm:text-right">
                      <span className="sm:sr-only">{c.axisGravite}</span> <span className="min-w-0 wrap-break-word">{g} – {trL(nomG)}</span>
                    </div>
                    {vraisemblances.map(({ niveau: v, label: nomV }) => {
                      const cell = cellIndex.get(`${g}:${v}`)
                      const n = cell?.risqueIds.length ?? 0
                      const palier = cellAt.get(`${g}:${v}`)
                      const couleur = palier?.couleur ?? '#9ca3af'
                      // Cellule au-delà de l'appétit global, ou contenant un risque au-dessus du seuil de sa catégorie.
                      const horsAppetit = celluleHorsAppetit(g, v, (cell?.risqueIds ?? []).flatMap(id => { const r = shownById.get(id); return r ? [{ taxonomieCode: r.taxonomieCode, niveauResiduel: r.niveauResiduel }] : [] }), appetit)
                      return (
                        <div key={v} role="cell" data-hors-appetit={horsAppetit ? '' : undefined}
                          title={`${c.axisGravite} ${g} – ${trL(nomG)} × ${c.axisVraisemblance} ${v} – ${trL(nomV)} : ${c.publishCount.replace('{n}', String(n))}${horsAppetit ? ` · ${c.appetitHorsTile}` : ''}`}
                          style={n > 0 ? { backgroundColor: couleur, color: readableTextColor(couleur) } : undefined}
                          className={`flex min-h-14 flex-col items-center justify-center rounded-md p-1 text-center sm:min-h-18 ${n === 0 ? 'bg-gray-100' : ''} ${horsAppetit ? contourAppetit : ''}`}>
                          {n > 0 && <>
                            <span className="text-lg font-bold leading-tight">{n}</span>
                            <span className="max-w-full text-xs leading-tight wrap-anywhere sm:text-sm">{trN(palier?.label ?? '')}</span>
                          </>}
                        </div>
                      )
                    })}
                  </div>
                ))}
                <div role="row" className="contents">
                  <div role="cell" aria-hidden="true" className="hidden sm:block" />
                  {vraisemblances.map(({ niveau: v, label }) => (
                    <div key={v} role="columnheader" className="text-center text-xs text-gray-700 sm:text-sm"><span className="block font-semibold">{v}</span><span className="block hyphens-auto wrap-anywhere">{trL(label)}</span></div>
                  ))}
                </div>
              </div>
              <p aria-hidden="true" className="mt-1 text-right text-sm font-semibold text-gray-700">{c.axisVraisemblance} →</p>
              <ul className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1 border-t border-gray-200 pt-3 text-sm text-gray-600">
                {paliers.map(n => <li key={n.rang} className="inline-flex items-center gap-1.5"><span aria-hidden="true" className="size-3.5 rounded-sm" style={{ backgroundColor: n.couleur }} />{trN(n.label)}</li>)}
                {appetitDefini && <li className="inline-flex items-center gap-2"><span aria-hidden="true" className={`size-3 rounded-sm ${contourAppetit}`} />{c.legendeAppetit}</li>}
                <li>{c.legendeNombre}</li>
              </ul>
              {/* Processus de cartographie (démarche, périodicité de revue, statut). */}
              <Link href="/cartographie/processus" className="mt-3 inline-flex min-h-6 items-center gap-1.5 text-sm text-ebios-700 underline pointer-coarse:min-h-11">
                <Workflow size={16} aria-hidden="true" />{t.processusCarto.linkLabel}
              </Link>
            </section>

            {/* Ventilation par dimension */}
            <section className="card p-4">
              <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                <h2 className="text-xl font-semibold text-gray-900">{c.ventilationTitle}</h2>
                <div className="flex gap-1 rounded-lg bg-gray-100 p-0.5">
                  {(['taxonomie', 'processus', 'entite'] as CartoDimension[]).map(d => (
                    <button key={d} type="button" aria-pressed={dimension === d} className={`${toggle} ${dimension === d ? on : off}`} onClick={() => setDimension(d)}>{c.dim[d]}</button>
                  ))}
                </div>
              </div>
              {buckets.length === 0 ? <div className="py-4 text-center text-base text-gray-600"><Illustration id={activeFilterCount(filters) > 0 ? 'V12' : 'V26'} />{c.empty}</div> : (
                <div className="overflow-x-auto" tabIndex={0} role="group" aria-label={c.ventilationTitle}><table className="w-full text-sm">
                  <thead><tr className="border-b border-gray-200 text-gray-600">
                    <th scope="col" className="py-1.5 text-left font-semibold">{c.dim[dimension]}</th>
                    <th scope="col" className="px-2 py-1.5 text-right font-semibold">{c.total}</th>
                    <th scope="col" className="py-1.5 text-right font-semibold">{c.niveauMax}</th>
                  </tr></thead>
                  <tbody className="divide-y divide-gray-100">
                    {buckets.map(b => (
                      <tr key={b.key || '__none'}>
                        <td className="py-2 text-gray-800 wrap-break-word">{dimLabel(b.key, b.label)}</td>
                        <td className="px-2 py-2 text-right text-gray-700 tabular-nums">{b.count}</td>
                        <td className="py-2 text-right">{b.pire ? <PastilleNiveau niveau={b.pire} score={b.maxNiveau} trad={t.niveauxRisque} /> : <span className="text-gray-600">—</span>}</td>
                      </tr>
                    ))}
                  </tbody>
                </table></div>
              )}
            </section>
          </div>

          {/* Appétit au risque — réglage de gouvernance, replié */}
          {appetit && (
            <SectionRepliable className="mt-6" titre={c.appetitTitle} resume={<>
              {seuilGlobal != null ? `${c.appetitSeuilGlobal} ${seuilGlobal}` : c.appetitAucun}
              {appetitSynthese && appetitSynthese.horsAppetit > 0 && <span className="ml-2 font-semibold text-red-700">{appetitSynthese.horsAppetit} {c.appetitHorsTile}</span>}
            </>}>
              <p className="mb-4 max-w-[75ch] text-sm text-gray-600">{c.appetitSubtitle}</p>
              <div className="mb-4 flex flex-wrap items-center gap-2">
                <label htmlFor="appetit-global" className="text-sm font-medium text-gray-700 sm:w-48">{c.appetitSeuilGlobal}</label>
                <input id="appetit-global" type="number" min={appetitMeta.seuilMin} max={appetitMeta.seuilMax} disabled={!appetitMeta.canEdit}
                  value={seuilGlobal ?? ''} onChange={e => setSeuilGlobal(e.target.value)}
                  placeholder={c.appetitAucun} className="input w-24 disabled:opacity-60" />
                <span className="text-sm text-gray-600">/ {appetitMeta.seuilMax}</span>
              </div>
              <h3 className="mb-2 text-base font-semibold text-gray-800">{c.appetitParCategorie}</h3>
              <div className="mb-4 grid grid-cols-1 gap-x-6 gap-y-2 sm:grid-cols-2">
                {taxo.map(cat => (
                  <div key={cat.code} className="flex items-center gap-2">
                    <label htmlFor={`appetit-${cat.code}`} className="min-w-0 flex-1 text-sm text-gray-700 wrap-break-word">{taxonomieLabel(cat, tr)}</label>
                    <input id={`appetit-${cat.code}`} type="number" min={appetitMeta.seuilMin} max={appetitMeta.seuilMax} disabled={!appetitMeta.canEdit}
                      value={appetit.parCategorie?.[cat.code] ?? ''} onChange={e => setSeuilCategorie(cat.code, e.target.value)}
                      placeholder="—" className="input w-20 shrink-0 disabled:opacity-60" />
                  </div>
                ))}
              </div>
              {appetitMeta.canEdit && (
                <button type="button" onClick={saveAppetit} disabled={savingAppetit} className="btn-primary text-sm disabled:opacity-60">
                  {savingAppetit ? '…' : c.appetitSave}
                </button>
              )}
              {msgAppetit && <p role={msgAppetit.ok ? 'status' : 'alert'} className={`mt-2 text-sm ${msgAppetit.ok ? 'text-gray-700' : 'text-red-700'}`}>{msgAppetit.texte}</p>}
            </SectionRepliable>
          )}

          {/* Publication depuis les analyses ACRA approuvées */}
          {canPublish && (
            <section className="card mt-6 p-4">
              <h2 className="mb-1 text-xl font-semibold text-gray-900">{c.publishTitle}</h2>
              <p className="mb-3 text-sm text-gray-600">{c.publishSubtitle}</p>
              {flash && <p role="status" className="mb-2 text-sm text-ebios-700">{flash}</p>}
              {analyses.length === 0 ? <p className="text-gray-600">{c.publishEmpty}</p> : (
                <ul className="divide-y divide-gray-100">
                  {analyses.map(a => (
                    <li key={a.id} className="flex flex-wrap items-center gap-x-3 gap-y-2 py-2">
                      <span className="min-w-0 flex-1 basis-60 text-gray-800 wrap-break-word">{a.nom}{a.organisation && <span className="text-sm text-gray-600"> · {a.organisation}</span>}</span>
                      <span className="text-sm text-gray-600">{c.publishCount.replace('{n}', String(a.risquesCount))}</span>
                      {a.dejaPublies > 0 && <span className="rounded-sm bg-green-100 px-1.5 py-0.5 text-sm text-green-800">{c.publishDone.replace('{n}', String(a.dejaPublies))}</span>}
                      <button type="button" onClick={() => publier(a.id)} disabled={publishing === a.id} className="btn-secondary text-sm disabled:opacity-50 pointer-coarse:min-h-11">{publishing === a.id ? '…' : (a.dejaPublies > 0 ? c.publishAgain : c.publishBtn)}</button>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          )}
        </>
      )}
    </div>
  )
}

// La couleur de niveau n'apparaît que s'il y a quelque chose à signaler (un « 0 » reste neutre).
function Stat({ label, value, niveau, alerte }: { label: string; value: number; niveau?: NiveauDeRisque; alerte?: boolean }) {
  return (
    <div className="card p-3">
      <p className="flex items-center gap-1.5 text-sm text-gray-600">{niveau && <PointNiveau niveau={niveau} />}{label}</p>
      <p className={`text-2xl font-bold tabular-nums ${alerte && value > 0 ? 'text-red-700' : 'text-gray-900'}`}>{value}</p>
    </div>
  )
}
