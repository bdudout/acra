'use client'

// ─── Cockpit de pilotage GRC ──────────────────────────────────────────────────
//
// Tableau de bord GRC (page /pilotage) destiné au management : heatmap des
// risques (HeatmapGridHtml), synthèses risques/actions, verdicts du dispositif
// et des signaux actifs (lib/comite-pack), filtrables (lib/risk-filters).
// Pendant « cyber » : cockpit /dashboard. Vue pensée mobile-first.

import { AlertTriangle, BarChart3, FileText } from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import Link from 'next/link'
import NouvelleAnalyseMenu from '@/components/NouvelleAnalyseMenu'
import { useTranslation } from '@/lib/i18n/context'
import { type TaxonomieNode } from '@/lib/taxonomie'
import { distinctEntites, filtersToQuery } from '@/lib/risk-filters'
import { verdictDispositif, verdictSignauxActifs, type VerdictSignalKey } from '@/lib/comite-pack'
import HeatmapGridHtml from '@/components/HeatmapGridHtml'
import type { HeatGrid } from '@/lib/carto-export'
import { useFiltresUrl } from '@/lib/use-filtres-url'
import RiskFiltersBar from '@/components/RiskFiltersBar'
import { useReferentielEntites } from '@/lib/use-referentiel-entites'
import ProjetsSuivi from '@/components/ProjetsSuivi'
import type { ProjetsSynthese } from '@/lib/projet360'
import type { SyntheseUsagesTic } from '@/lib/tier-offers'

interface RiskTotals { total: number; eleve: number; moyen: number; faible: number; nonCote: number; grid?: HeatGrid }
interface ActionsSummary { total: number; faits: number; enCours: number; aFaire: number; enRetard: number; tauxAvancement: number }
interface IncidentTotals { total: number; ouverts: number; perteNette: number; aQualifier?: number }
interface ControleTotals { controles: number; evaluees: number; conformes: number; anomalies: number; tauxConformite: number | null }
interface AuditTotals { missions: number; constats: number; critiques: number; recosEnRetard: number; tauxResolution: number }
interface AppetitSynthese { total: number; evalues: number; horsAppetit: number; dansAppetit: number; sansSeuil: number }
interface KriSynthese { total: number; normal: number; alerte: number; critique: number; inconnu: number; enAlerte: number }
interface DoraSynthese { evalues: number; majeurs: number; significatifs: number; mineurs: number }
interface LigneEntite { id: string; nom: string; niveau: number; risques: RiskTotals; actionsEnRetard: number; incidents?: IncidentTotals }
interface RegulateurSynthese { total: number; ouverts: number; echues: number; critiques: number }
interface NiveauSuivi { niveau: 'N1' | 'N2' | 'N3' | 'N4'; activite: number; attention: number; enRetard: number }
interface OrgPosture {
  orgId: string; orgNom: string; risques: RiskTotals; actions: ActionsSummary
  incidents?: IncidentTotals; controles?: ControleTotals; audit?: AuditTotals; horsAppetit?: number; kriEnAlerte?: number; doraMajeurs?: number
}
interface Rollup {
  active: boolean; orgCount: number
  modules: { incidents: boolean; controles: boolean; audit: boolean; appetit: boolean; ras?: boolean; kri: boolean; reglementaire: boolean }
  consolide: { risques: RiskTotals; actions: ActionsSummary; projets?: ProjetsSynthese; incidents?: IncidentTotals; controles?: ControleTotals; audit?: AuditTotals; appetit?: AppetitSynthese; kri?: KriSynthese; dora?: DoraSynthese; servicesTic?: SyntheseUsagesTic; regulateur?: RegulateurSynthese; quatreNiveaux?: NiveauSuivi[]; parEntite?: { lignes: LigneEntite[]; nonRattache: Omit<LigneEntite, 'id' | 'nom' | 'niveau'> } }
  parOrg: OrgPosture[]
}

// Barre de répartition des paliers (élevé / moyen / faible / non coté).
function PostureBar({ t: totals }: { t: RiskTotals }) {
  const segs = [
    { n: totals.eleve, c: 'bg-red-500' },
    { n: totals.moyen, c: 'bg-amber-500' },
    { n: totals.faible, c: 'bg-green-500' },
    { n: totals.nonCote, c: 'bg-gray-300 dark:bg-gray-600' },
  ]
  const tot = totals.total || 1
  return (
    <div className="flex h-2 w-28 rounded-full overflow-hidden bg-gray-100 dark:bg-gray-700">
      {segs.map((s, i) => s.n > 0 && <div key={i} className={s.c} style={{ width: `${(s.n / tot) * 100}%` }} title={String(s.n)} />)}
    </div>
  )
}

function progressColor(s: ActionsSummary): string {
  if (s.total === 0) return 'text-gray-400'
  if (s.enRetard > 0) return 'text-red-600 dark:text-red-400'
  if (s.tauxAvancement === 100) return 'text-green-600 dark:text-green-400'
  return 'text-amber-600 dark:text-amber-400'
}

// `lireConformite` (KO-D2, recette 2026-12-16) : sans droit de lecture (ex. DIRECTION_METIER), aucun lien vers /conformite.
export default function PilotageGrc({ canCreateAnalyse = false, projets360 = false, lireConformite = true }: { canCreateAnalyse?: boolean; projets360?: boolean; lireConformite?: boolean }) {
  const { t, locale } = useTranslation()
  const p = t.pilotage
  const [data, setData] = useState<Rollup | null>(null)
  const [loading, setLoading] = useState(true)
  const [filters, setFilters] = useFiltresUrl()
  const [taxo, setTaxo] = useState<TaxonomieNode[]>([])
  const [procs, setProcs] = useState<{ id: string; nom: string }[]>([])
  const [entites, setEntites] = useState<string[]>([])
  const [showAlertes, setShowAlertes] = useState(false)
  // Référentiel des entités (consolidation) : filtre par entité liée et tableau « Par entité ».
  const referentiel = useReferentielEntites()

  const tr = useMemo(() => (key: string) => key.split('.').reduce<unknown>((o, k) => (o as Record<string, unknown>)?.[k], t) as string ?? '', [t])

  // Référentiels des sélecteurs (chargés une fois) : catégories, processus, entités.
  useEffect(() => {
    Promise.all([
      fetch('/api/taxonomie').then(x => x.ok ? x.json() : { taxonomie: [] }),
      fetch('/api/processus').then(x => x.ok ? x.json() : { processus: [] }),
      fetch('/api/risk-items').then(x => x.ok ? x.json() : { risks: [] }),
    ]).then(([tt, pp, rr]) => {
      setTaxo(tt.taxonomie ?? []); setProcs(pp.processus ?? []); setEntites(distinctEntites(rr.risks ?? []))
    })
  }, [])

  // La consolidation est recalculée côté serveur à chaque changement de filtre.
  useEffect(() => {
    const q = filtersToQuery(filters)
    fetch(`/api/grc/rollup${q ? `?${q}` : ''}`).then(x => x.ok ? x.json() : null).then(d => { setData(d); setLoading(false) })
  }, [filters])

  // Export du périmètre filtré ; `lang` localise le rapport PDF.
  function exportAs(format: 'csv' | 'xlsx' | 'pdf') {
    const qs = new URLSearchParams(filtersToQuery(filters))
    qs.set('format', format)
    if (format === 'pdf') qs.set('lang', locale)
    window.location.href = `/api/risk-items/export?${qs.toString()}`
  }

  if (loading) return <p className="text-gray-400">…</p>
  if (!data?.active) return <p className="text-gray-400">{p.inactive}</p>

  const cr = data.consolide.risques
  const ca = data.consolide.actions
  const ci = data.consolide.incidents
  const cc = data.consolide.controles
  const cau = data.consolide.audit
  const cap = data.consolide.appetit
  const ck = data.consolide.kri
  const cd = data.consolide.dora
  const creg = data.consolide.regulateur
  const euros = (n: number) => new Intl.NumberFormat(locale, { style: 'currency', currency: 'EUR', maximumFractionDigits: 0 }).format(n)
  const mod = data.modules
  const nbCols = 5 + (mod.incidents ? 1 : 0) + (mod.controles ? 1 : 0) + (mod.audit ? 1 : 0) + (mod.appetit ? 1 : 0) + (mod.kri ? 1 : 0) + (mod.reglementaire ? 1 : 0)
  // Verdict global du dispositif (RAG) pour un message décideur en < 10 s (#136).
  const signauxVerdict = {
    constatsCritiques: cau?.critiques, doraMajeurs: cd?.majeurs, kriCritique: ck?.critique,
    regulateurEchues: creg?.echues,
    horsAppetit: cap?.horsAppetit, conformiteSousSeuil: cc?.tauxConformite != null && cc.tauxConformite < 80,
    actionsEnRetard: ca?.enRetard, incidentsAQualifier: mod.incidents ? ci?.aQualifier : undefined,
  }
  // Recette n° 48 : base d'évaluation — sans risque coté, pas de « maîtrisé » (motifs affichés).
  const baseVerdict = {
    risquesTotal: cr?.total ?? 0, risquesNonCotes: cr?.nonCote ?? 0,
    conformiteEvaluee: mod.controles ? cc?.tauxConformite != null : null,
    kriEvalues: mod.kri ? (ck ? ck.total - ck.inconnu > 0 : false) : null,
  }
  const verdict = verdictDispositif(signauxVerdict, baseVerdict)
  const alertesActives = verdictSignauxActifs(signauxVerdict)
  const verdictBg = verdict.niveau === 'ELEVE' ? 'bg-red-600' : verdict.niveau === 'MODERE' ? 'bg-amber-500' : verdict.niveau === 'NON_EVALUABLE' ? 'bg-gray-500' : 'bg-green-600'
  const texteManques = verdict.manques.map(m => (m.cle === 'risquesNonCotes' ? p.verdictManques.risquesNonCotes.replace('{n}', String(m.n)) : p.verdictManques[m.cle])).join(' · ')
  // Lien profond de chaque signal d'alerte vers la vue filtrée correspondante.
  const SIGNAL_HREF: Record<VerdictSignalKey, string> = {
    constatsCritiques: '/audit?constat=critique',
    doraMajeurs: '/incidents',
    kriCritique: '/kri?statut=critique',
    regulateurEchues: '/reglementaire/suivi-regulateur',
    incidentsAQualifier: '/incidents',
    horsAppetit: '/cartographie',
    conformiteSousSeuil: '/conformite',
    actionsEnRetard: '/plans-actions?statut=EN_RETARD',
  }

  return (
    <div>
      <div className="flex items-center justify-between mb-1 flex-wrap gap-2">
        <h1 className="text-2xl font-bold text-gray-800 dark:text-gray-100"><BarChart3 size={22} className="inline align-[-0.15em] mr-2" aria-hidden="true" /> {p.title}</h1>
        <div className="flex items-center gap-3">
          {mod.ras && (
            <a href={`/api/appetit/ras?lang=${locale}`}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-sm border border-gray-300 dark:border-gray-600 rounded-lg text-gray-700 dark:text-gray-200 hover:bg-gray-50 dark:hover:bg-gray-800">
              <FileText size={15} aria-hidden="true" /> {p.exportRas}
            </a>
          )}
          <span className="text-xs text-gray-400">{p.scope.replace('{n}', String(data.orgCount))}</span>
          {canCreateAnalyse && (
            <NouvelleAnalyseMenu projet360={projets360}
              labels={{ trigger: t.dashboard.newAnalysis, analyse: t.dashboard.newAnalysis, projet360: t.dashboard.newProjet360, importer: t.dashboard.importAnalyse }} />
          )}
        </div>
      </div>

      {/* Verdict global (RAG) — l'essentiel en un coup d'œil (#136). Le nombre de
          points d'alerte est cliquable : il détaille LESQUELS + lien vers la vue. */}
      <div className={`${verdictBg} rounded-lg px-4 py-3 mb-4`}>
        <div className="flex items-baseline gap-3 flex-wrap">
          <span className="text-white font-bold text-lg">{p.verdictTitle} : {(p.verdictNiveaux as Record<string, string>)[verdict.niveau]}</span>
          {alertesActives.length > 0 ? (
            <button type="button" onClick={() => setShowAlertes(v => !v)} aria-expanded={showAlertes}
              className="text-white/90 text-sm underline decoration-white/40 underline-offset-2 hover:decoration-white inline-flex items-center gap-1">
              {verdict.alertes} {p.verdictAlertes}
              <span aria-hidden="true" className={`transition-transform ${showAlertes ? 'rotate-180' : ''}`}>▾</span>
            </button>
          ) : (
            <span className="text-white/90 text-sm">{verdict.alertes} {p.verdictAlertes}</span>
          )}
        </div>
        {verdict.manques.length > 0 && (
          <p className="mt-1 text-white/90 text-xs">{verdict.partiel ? `${p.verdictPartiel} : ` : ''}{texteManques}</p>
        )}
        {showAlertes && alertesActives.length > 0 && (
          <ul className="mt-2 flex flex-wrap gap-2">
            {alertesActives.map(k => (
              <li key={k}>
                {k === 'conformiteSousSeuil' && !lireConformite ? (
                  <span className="inline-flex items-center gap-1.5 bg-white/15 text-white text-xs px-2.5 py-1 rounded-full">
                    <AlertTriangle size={12} aria-hidden="true" />
                    {(p.verdictSignaux as Record<string, string>)[k] ?? k}
                  </span>
                ) : (
                <Link href={SIGNAL_HREF[k]}
                  className="inline-flex items-center gap-1.5 bg-white/15 hover:bg-white/25 text-white text-xs px-2.5 py-1 rounded-full">
                  <AlertTriangle size={12} aria-hidden="true" />
                  {(p.verdictSignaux as Record<string, string>)[k] ?? k}
                </Link>
                )}
              </li>
            ))}
          </ul>
        )}
      </div>

      {/* Dossiers de comité (PDF) — assemblage des indicateurs des modules actifs. */}
      <div className="flex items-center flex-wrap gap-2 mb-4 text-sm">
        <span className="inline-flex items-center gap-1.5 text-gray-500 dark:text-gray-400"><FileText size={15} aria-hidden="true" /> {p.comiteLabel} :</span>
        <a href={`/api/comites/pack?type=RISQUES&lang=${locale}`} className="px-2.5 py-1 rounded-lg border border-gray-300 dark:border-gray-600 text-gray-700 dark:text-gray-200 hover:bg-gray-50 dark:hover:bg-gray-800">{p.comiteRisques}</a>
        <a href={`/api/comites/pack?type=CONFORMITE&lang=${locale}`} className="px-2.5 py-1 rounded-lg border border-gray-300 dark:border-gray-600 text-gray-700 dark:text-gray-200 hover:bg-gray-50 dark:hover:bg-gray-800">{p.comiteConformite}</a>
        <a href={`/api/comites/pack?type=INCIDENTS&lang=${locale}`} className="px-2.5 py-1 rounded-lg border border-gray-300 dark:border-gray-600 text-gray-700 dark:text-gray-200 hover:bg-gray-50 dark:hover:bg-gray-800">{p.comiteIncidents}</a>
        <span className="mx-1 text-gray-300 dark:text-gray-600">|</span>
        <a href={`/api/reglementaire/rapport-controle-interne?lang=${locale}`} className="px-2.5 py-1 rounded-lg border border-gray-300 dark:border-gray-600 text-gray-700 dark:text-gray-200 hover:bg-gray-50 dark:hover:bg-gray-800">{p.rapportControleInterne} (PDF)</a>
        <a href={`/api/reglementaire/rapport-controle-interne?lang=${locale}&format=pptx`} className="px-2.5 py-1 rounded-lg border border-gray-300 dark:border-gray-600 text-gray-700 dark:text-gray-200 hover:bg-gray-50 dark:hover:bg-gray-800" title={p.rapportControleInterne}>PPTX</a>
      </div>
      <p className="text-sm text-gray-500 dark:text-gray-400 mb-5">{p.subtitle}</p>

      {/* Suivi des 4 niveaux de contrôle (N1/N2 permanent, N3 audit, N4 externe). */}
      {data.consolide.quatreNiveaux && (
        <div className="card p-4 mb-5">
          <p className="text-sm font-semibold text-gray-700 dark:text-gray-200 mb-3">{p.quatreNiveauxTitre}</p>
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            {data.consolide.quatreNiveaux.map(n => (
              <div key={n.niveau} className="rounded-lg border border-gray-200 dark:border-gray-700 p-3">
                <div className="flex items-baseline justify-between gap-2">
                  <span className="text-xs font-bold text-ebios-600 dark:text-ebios-300">{n.niveau}</span>
                  <span className="text-[11px] text-gray-400">{(p.quatreNiveauxLibelles as Record<string, string>)[n.niveau]}</span>
                </div>
                <div className="mt-1 text-2xl font-bold text-gray-800 dark:text-gray-100 tabular-nums">{n.activite}</div>
                <div className="text-[11px] text-gray-500 dark:text-gray-400">{p.quatreNiveauxActivite}</div>
                <div className="mt-1.5 flex items-center gap-3 text-xs">
                  <span className={n.attention > 0 ? 'text-amber-600 dark:text-amber-400 font-medium' : 'text-gray-400'}>{n.attention} {p.quatreNiveauxAttention}</span>
                  {n.enRetard > 0 && <span className="text-red-600 dark:text-red-400 font-medium">{n.enRetard} {p.quatreNiveauxRetard}</span>}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      <RiskFiltersBar
        filters={filters} onChange={setFilters} taxo={taxo} tr={tr}
        processus={procs} entites={entites} referentiel={referentiel} onExport={exportAs}
      />
      {filters.entiteId && <p className="-mt-3 mb-5 text-xs text-gray-500 dark:text-gray-400">{p.parEntite.noteFiltre}</p>}

      {/* Synthèse consolidée */}
      {cr.grid && (cr.grid.gravites?.length ?? 0) > 0 && (
        <div className="card p-4 mb-5">
          <h3 className="text-sm font-semibold text-gray-700 dark:text-gray-200 mb-3">{p.heatmapTitle}</h3>
          <HeatmapGridHtml grid={cr.grid} axisLabel={p.heatmapAxis} />
        </div>
      )}

      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3 mb-6">
        <Tile label={p.total} value={cr.total} href="/registre" />
        <Tile label={p.eleves} value={cr.eleve} tone="red" href="/registre?niveau=eleve" />
        <Tile label={p.moyens} value={cr.moyen} tone="amber" href="/registre?niveau=moyen" />
        <Tile label={p.faibles} value={cr.faible} tone="green" href="/registre?niveau=faible" />
        <Tile label={p.avancement} value={`${ca.tauxAvancement}%`} />
        <Tile label={p.enRetard} value={ca.enRetard} tone={ca.enRetard > 0 ? 'red' : undefined} />
      </div>

      {/* Bandeau cross-module : un groupe par module actif (3 lignes de défense) */}
      {(ci || cc || cau || cap || ck || cd) && (
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3 mb-6">
          {ci && <>
            <Tile label={p.perteNette} value={euros(ci.perteNette)} href="/incidents" />
            <Tile label={p.incidentsOuverts} value={ci.ouverts} tone={ci.ouverts > 0 ? 'amber' : undefined} href="/incidents?statut=DECLARE" />
          </>}
          {cc && <>
            <Tile label={p.tauxConformite} value={cc.tauxConformite == null ? '—' : `${cc.tauxConformite}%`} tone={cc.tauxConformite != null && cc.tauxConformite < 80 ? 'red' : undefined} href="/controles" />
            <Tile label={p.anomalies} value={cc.anomalies} tone={cc.anomalies > 0 ? 'amber' : undefined} href="/controles?vue=anomalies" />
          </>}
          {cau && <>
            <Tile label={p.constatsCritiques} value={cau.critiques} tone={cau.critiques > 0 ? 'red' : undefined} href="/audit?constat=critique" />
            <Tile label={p.recosEnRetard} value={cau.recosEnRetard} tone={cau.recosEnRetard > 0 ? 'red' : undefined} href="/audit?reco=retard" />
          </>}
          {cap && <>
            <Tile label={p.horsAppetit} value={cap.horsAppetit} tone={cap.horsAppetit > 0 ? 'red' : undefined} href="/cartographie" />
            <Tile label={p.dansAppetit} value={`${cap.dansAppetit}/${cap.evalues}`} tone="green" href="/cartographie" />
          </>}
          {ck && <>
            <Tile label={p.kriCritiques} value={ck.critique} tone={ck.critique > 0 ? 'red' : undefined} href="/kri?statut=CRITIQUE" />
            <Tile label={p.kriEnAlerte} value={ck.enAlerte} tone={ck.enAlerte > 0 ? 'amber' : undefined} href="/kri?statut=ALERTE" />
          </>}
          {cd && <>
            <Tile label={p.doraMajeurs} value={cd.majeurs} tone={cd.majeurs > 0 ? 'red' : undefined} />
            <Tile label={p.doraEvalues} value={cd.evalues} />
          </>}
        </div>
      )}

      {/* Services TIC (registre TIC) : PCI, exposition, interconnexion ; combinaisons à risque en premier. */}
      {data.consolide.servicesTic && data.consolide.servicesTic.total > 0 && (() => {
        const st = data.consolide.servicesTic
        return (
          <section aria-label={p.servicesTic} className="mb-6">
            <h2 className="mb-2 text-sm font-semibold text-gray-700 dark:text-gray-200">{p.servicesTic} <span className="font-normal text-gray-500">({st.total})</span></h2>
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              <Tile label={p.ticPciExposes} value={st.pciExposes} tone={st.pciExposes > 0 ? 'red' : undefined} href="/tiers/entites" />
              <Tile label={p.ticCritiquesViaInternet} value={st.critiquesViaInternet} tone={st.critiquesViaInternet > 0 ? 'amber' : undefined} href="/tiers/entites" />
              <Tile label={p.ticPci} value={st.pci} href="/tiers/entites" />
              <Tile label={p.ticExposes} value={st.exposesInternet} href="/tiers/entites" />
              <Tile label={p.ticViaInternet} value={st.viaInternet} />
              <Tile label={p.ticViaLs} value={st.viaLs} />
              <Tile label={p.ticAvecSi} value={st.avecSi} />
              <Tile label={p.ticNonQualifies} value={st.nonQualifies} tone={st.nonQualifies > 0 ? 'amber' : undefined} href="/tiers/entites" />
            </div>
          </section>
        )
      })()}

      {/* Suivi des projets 360 (module Projets 360) */}
      {data.consolide.projets && <div className="mb-6"><ProjetsSuivi synthese={data.consolide.projets} /></div>}

      {/* Ventilation par entité */}
      <div className="card overflow-x-auto">
        <table className="w-full text-sm">
          <thead>
            <tr className="text-left text-xs uppercase text-gray-500 dark:text-gray-400 border-b border-gray-200 dark:border-gray-700">
              <th className="px-4 py-3">{p.colOrg}</th>
              <th className="px-4 py-3">{p.colPosture}</th>
              <th className="px-4 py-3 text-right">{p.colTotal}</th>
              <th className="px-4 py-3 text-right">{p.colEleves}</th>
              <th className="px-4 py-3">{p.colPlan}</th>
              {mod.incidents && <th className="px-4 py-3 text-right">{p.colIncidents}</th>}
              {mod.controles && <th className="px-4 py-3 text-right">{p.colConformite}</th>}
              {mod.audit && <th className="px-4 py-3 text-right">{p.colConstats}</th>}
              {mod.appetit && <th className="px-4 py-3 text-right">{p.colHorsAppetit}</th>}
              {mod.kri && <th className="px-4 py-3 text-right">{p.colKri}</th>}
              {mod.reglementaire && <th className="px-4 py-3 text-right">{p.colDora}</th>}
            </tr>
          </thead>
          <tbody>
            {data.parOrg.length === 0 ? <tr><td colSpan={nbCols} className="px-4 py-6 text-center text-gray-400 italic">{p.empty}</td></tr>
              : data.parOrg.map(o => (
                <tr key={o.orgId} className="border-b border-gray-100 dark:border-gray-800">
                  <td className="px-4 py-3 font-medium text-gray-800 dark:text-gray-100">{o.orgNom}</td>
                  <td className="px-4 py-3"><PostureBar t={o.risques} /></td>
                  <td className="px-4 py-3 text-right text-gray-600 dark:text-gray-300">{o.risques.total}</td>
                  <td className="px-4 py-3 text-right">{o.risques.eleve > 0 ? <span className="text-red-600 dark:text-red-400 font-semibold">{o.risques.eleve}</span> : <span className="text-gray-400">0</span>}</td>
                  <td className={`px-4 py-3 ${progressColor(o.actions)}`}>
                    {o.actions.total === 0 ? <span className="text-gray-400">—</span> : (
                      <span>{o.actions.tauxAvancement}% · {o.actions.faits}/{o.actions.total}{o.actions.enRetard > 0 && <span className="ml-1"><AlertTriangle size={15} className="inline align-[-0.15em] mr-1 text-amber-600" aria-hidden="true" /> {o.actions.enRetard}</span>}</span>
                    )}
                  </td>
                  {mod.incidents && (
                    <td className="px-4 py-3 text-right">
                      {o.incidents && o.incidents.total > 0
                        ? <span className={o.incidents.ouverts > 0 ? 'text-amber-600 dark:text-amber-400' : 'text-gray-600 dark:text-gray-300'}>{o.incidents.ouverts}/{o.incidents.total}</span>
                        : <span className="text-gray-400">—</span>}
                    </td>
                  )}
                  {mod.controles && (
                    <td className="px-4 py-3 text-right">
                      {o.controles && o.controles.tauxConformite != null
                        ? <span className={o.controles.tauxConformite < 80 ? 'text-red-600 dark:text-red-400 font-semibold' : 'text-gray-600 dark:text-gray-300'}>{o.controles.tauxConformite}%</span>
                        : <span className="text-gray-400">—</span>}
                    </td>
                  )}
                  {mod.audit && (
                    <td className="px-4 py-3 text-right">
                      {o.audit && o.audit.critiques > 0
                        ? <span className="text-red-600 dark:text-red-400 font-semibold">{o.audit.critiques}</span>
                        : <span className="text-gray-400">{o.audit && o.audit.constats > 0 ? '0' : '—'}</span>}
                    </td>
                  )}
                  {mod.appetit && (
                    <td className="px-4 py-3 text-right">
                      {o.horsAppetit && o.horsAppetit > 0
                        ? <span className="text-red-600 dark:text-red-400 font-semibold">{o.horsAppetit}</span>
                        : <span className="text-gray-400">0</span>}
                    </td>
                  )}
                  {mod.kri && (
                    <td className="px-4 py-3 text-right">
                      {o.kriEnAlerte && o.kriEnAlerte > 0
                        ? <span className="text-amber-600 dark:text-amber-400 font-semibold">{o.kriEnAlerte}</span>
                        : <span className="text-gray-400">0</span>}
                    </td>
                  )}
                  {mod.reglementaire && (
                    <td className="px-4 py-3 text-right">
                      {o.doraMajeurs && o.doraMajeurs > 0
                        ? <span className="text-red-600 dark:text-red-400 font-semibold">{o.doraMajeurs}</span>
                        : <span className="text-gray-400">0</span>}
                    </td>
                  )}
                </tr>
              ))}
          </tbody>
        </table>
      </div>

      {/* Par entité du référentiel (sous-entités cumulées) : risques retenus, actions en retard, incidents. */}
      {data.consolide.parEntite && (
        <section aria-labelledby="pilotage-par-entite" className="card overflow-x-auto mt-5">
          <div className="px-4 pt-4">
            <h2 id="pilotage-par-entite" className="text-sm font-semibold text-gray-700 dark:text-gray-200">{p.parEntite.titre}</h2>
            <p className="text-xs text-gray-500 dark:text-gray-400 mt-0.5">{p.parEntite.aide}</p>
          </div>
          <table className="w-full text-sm mt-2">
            <thead>
              <tr className="text-left text-xs uppercase text-gray-500 dark:text-gray-400 border-b border-gray-200 dark:border-gray-700">
                <th className="px-4 py-2">{p.parEntite.entite}</th>
                <th className="px-4 py-2 text-right">{p.parEntite.risques}</th>
                <th className="px-4 py-2 text-right">{p.parEntite.eleves}</th>
                <th className="px-4 py-2 text-right">{p.parEntite.actionsEnRetard}</th>
                {mod.incidents && <th className="px-4 py-2 text-right">{p.parEntite.incidentsOuverts}</th>}
                {mod.incidents && <th className="px-4 py-2 text-right">{p.parEntite.perteNette}</th>}
              </tr>
            </thead>
            <tbody>
              {[...data.consolide.parEntite.lignes, { id: '', nom: p.parEntite.nonRattache, niveau: 0, ...data.consolide.parEntite.nonRattache }].map(l => (
                <tr key={l.id || 'aucune'} className={`border-b border-gray-100 dark:border-gray-700 ${l.id ? '' : 'italic text-gray-500'}`}>
                  <td className="px-4 py-2" style={{ paddingLeft: `${1 + l.niveau * 1.25}rem` }}>{l.nom}</td>
                  <td className="px-4 py-2 text-right tabular-nums">{l.risques.total}</td>
                  <td className={`px-4 py-2 text-right tabular-nums ${l.risques.eleve > 0 ? 'text-red-600 dark:text-red-400 font-semibold' : ''}`}>{l.risques.eleve}</td>
                  <td className={`px-4 py-2 text-right tabular-nums ${l.actionsEnRetard > 0 ? 'text-red-600 dark:text-red-400 font-semibold' : ''}`}>{l.actionsEnRetard}</td>
                  {mod.incidents && <td className="px-4 py-2 text-right tabular-nums">{l.incidents?.ouverts ?? 0}</td>}
                  {mod.incidents && <td className="px-4 py-2 text-right tabular-nums">{euros(l.incidents?.perteNette ?? 0)}</td>}
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      )}

      <p className="text-xs text-gray-400 mt-4">
        {p.links}{' '}
        <Link href="/cartographie" className="text-ebios-600 hover:underline">{t.nav.cartographie}</Link>
        {lireConformite && <>
          {' · '}
          <Link href="/conformite" className="text-ebios-600 hover:underline">{t.nav.conformite}</Link>
        </>}
      </p>
    </div>
  )
}

function Tile({ label, value, tone, href }: { label: string; value: number | string; tone?: 'red' | 'amber' | 'green'; href?: string }) {
  const color = tone === 'red' ? 'text-red-600 dark:text-red-400' : tone === 'amber' ? 'text-amber-600 dark:text-amber-400' : tone === 'green' ? 'text-green-600 dark:text-green-400' : 'text-gray-800 dark:text-gray-100'
  const inner = (
    <>
      <p className="text-xs text-gray-500 dark:text-gray-400">{label}</p>
      <p className={`text-2xl font-bold ${color}`}>{value}</p>
    </>
  )
  // Tuile cliquable : mène à la vue filtrée correspondante.
  return href
    ? <Link href={href} className="card p-3 block transition hover:ring-2 hover:ring-ebios-300 dark:hover:ring-ebios-500/40 hover:shadow-xs">{inner}</Link>
    : <div className="card p-3">{inner}</div>
}
