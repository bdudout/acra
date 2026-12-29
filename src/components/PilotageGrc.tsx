'use client'

// ─── Cockpit de pilotage GRC ──────────────────────────────────────────────────
//
// Tableau de bord GRC (page /pilotage) destiné au management : heatmap des
// risques (HeatmapGridHtml), synthèses risques/actions, verdicts du dispositif
// et des signaux actifs (lib/comite-pack), filtrables (lib/risk-filters).
// Pendant « cyber » : cockpit /dashboard. Vue pensée mobile-first.

import { AlertTriangle, ChevronDown, Download, FileText, Gauge, Presentation } from 'lucide-react'
import { useEffect, useId, useMemo, useState, type ReactNode } from 'react'
import Link from 'next/link'
import NouvelleAnalyseMenu from '@/components/NouvelleAnalyseMenu'
import EnTetePage from '@/components/ui/EnTetePage'
import MenuActions from '@/components/ui/MenuActions'
import { useTranslation } from '@/lib/i18n/context'
import { type TaxonomieNode } from '@/lib/taxonomie'
import { activeFilterCount, distinctEntites, filtersToQuery } from '@/lib/risk-filters'
import { verdictDispositif, verdictSignauxActifs, type VerdictSignalKey } from '@/lib/comite-pack'
import HeatmapGridHtml from '@/components/HeatmapGridHtml'
import type { HeatGrid } from '@/lib/carto-export'
import { useFiltresUrl } from '@/lib/use-filtres-url'
import { couleurPalier, PointNiveau } from '@/components/PastilleNiveau'
import { libelleNiveauxHauts, traduirePalier, type NiveauDeRisque } from '@/lib/risk-scale'
import type { RiskTotals as Totaux } from '@/lib/grc-rollup'
import RiskFiltersBar from '@/components/RiskFiltersBar'
import { useReferentielEntites } from '@/lib/use-referentiel-entites'
import ProjetsSuivi from '@/components/ProjetsSuivi'
import type { ProjetsSynthese } from '@/lib/projet360'
import type { SyntheseUsagesTic } from '@/lib/tier-offers'
import Illustration from '@/components/ui/Illustration'

type RiskTotals = Totaux & { grid?: HeatGrid }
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

// Barre de répartition des paliers (du plus haut au plus bas, puis non coté) ; chaque part est décrite en texte.
function PostureBar({ t: totals, nonCotes, trad }: { t: RiskTotals; nonCotes: string; trad: Record<string, string> }) {
  const segs = [
    ...[...totals.niveaux].reverse().map(n => ({ n: n.nombre, fond: couleurPalier(n), nom: traduirePalier(n.label, trad) })),
    { n: totals.nonCote, fond: '#9ca3af', nom: nonCotes },
  ].filter(x => x.n > 0)
  const tot = totals.total || 1
  return (
    <div role="img" aria-label={segs.map(x => `${x.nom} : ${x.n}`).join(', ')} className="flex h-2 w-28 rounded-full overflow-hidden bg-gray-100 dark:bg-gray-700">
      {segs.map((x, i) => <div key={i} style={{ width: `${(x.n / tot) * 100}%`, backgroundColor: x.fond }} title={`${x.nom} : ${x.n}`} />)}
    </div>
  )
}

function progressColor(s: ActionsSummary): string {
  if (s.enRetard > 0) return 'text-red-700 dark:text-red-300'
  if (s.total > 0 && s.tauxAvancement === 100) return 'text-green-700 dark:text-green-300'
  return 'text-gray-600 dark:text-gray-300'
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

  if (loading) return <p className="text-gray-600 dark:text-gray-300">…</p>
  if (!data?.active) return <p className="text-gray-600 dark:text-gray-300">{p.inactive}</p>

  const cr = data.consolide.risques
  // Paliers hauts réunis (« Majeur / Critique » par défaut) : colonnes de comparaison entre organisations, entités et projets.
  const hauts = libelleNiveauxHauts(cr.niveaux, t.niveauxRisque)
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
// Niveau global : pastille teintée avec son libellé (plus de bandeau plein).
  const verdictTon = verdict.niveau === 'ELEVE' ? 'bg-red-100 text-red-800' : verdict.niveau === 'MODERE' ? 'bg-amber-100 text-amber-800' : verdict.niveau === 'NON_EVALUABLE' ? 'bg-gray-100 text-gray-700' : 'bg-green-100 text-green-800'
  const texteManques = verdict.manques.map(m => (m.cle === 'risquesNonCotes' ? p.verdictManques.risquesNonCotes.replace('{n}', String(m.n)) : p.verdictManques[m.cle])).join(' · ')
  // Lien profond de chaque signal d'alerte vers la vue filtrée correspondante.
  const SIGNAL_HREF: Record<VerdictSignalKey, string> = {
    constatsCritiques: '/audit?constat=critique',
    doraMajeurs: '/incidents',
    kriCritique: '/kri?statut=critique',
    regulateurEchues: '/reglementaire/suivi-regulateur',
    incidentsAQualifier: '/incidents',
    horsAppetit: '/cartographie',
    conformiteSousSeuil: '/controles', // mesure les contrôles permanents
    actionsEnRetard: '/plans-actions?statut=EN_RETARD',
  }

  return (
    <div>
      <EnTetePage
        titre={p.title}
        sousTitre={<>{p.subtitle} <span className="whitespace-nowrap">{p.scope.replace('{n}', String(data.orgCount))}</span></>}
        actions={<>
          {/* Dossiers de comité et rapports : assemblage des indicateurs des modules actifs. */}
          <MenuActions libelle={t.nav.exporter} Icone={Download} actions={[
            mod.ras && { libelle: p.exportRas, Icone: FileText, href: `/api/appetit/ras?lang=${locale}` },
            { libelle: `${p.comiteLabel} — ${p.comiteRisques} (PDF)`, Icone: FileText, href: `/api/comites/pack?type=RISQUES&lang=${locale}` },
            { libelle: `${p.comiteLabel} — ${p.comiteConformite} (PDF)`, Icone: FileText, href: `/api/comites/pack?type=CONFORMITE&lang=${locale}` },
            { libelle: `${p.comiteLabel} — ${p.comiteIncidents} (PDF)`, Icone: FileText, href: `/api/comites/pack?type=INCIDENTS&lang=${locale}` },
            { libelle: `${p.rapportControleInterne} (PDF)`, Icone: FileText, href: `/api/reglementaire/rapport-controle-interne?lang=${locale}` },
            { libelle: `${p.rapportControleInterne} (PPTX)`, Icone: Presentation, href: `/api/reglementaire/rapport-controle-interne?lang=${locale}&format=pptx` },
          ]} />
          {canCreateAnalyse && (
            <NouvelleAnalyseMenu projet360={projets360}
              labels={{ trigger: t.dashboard.newAnalysis, analyse: t.dashboard.newAnalysis, projet360: t.dashboard.newProjet360, importer: t.dashboard.importAnalyse }} />
          )}
          {/* Dernier dans la page, à gauche des boutons sur grand écran : ils restent alignés au bord. */}
          <Illustration id="B1" className="h-[84px] w-28 max-sm:hidden! lg:order-first" />
        </>}
      />

      {/* Verdict global — l'essentiel en un coup d'œil (#136). Le nombre de points
          d'alerte est cliquable : il détaille LESQUELS + lien vers la vue. */}
      <div className="card mb-5 px-4 py-3">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
          <Gauge size={20} className="text-gray-600 dark:text-gray-300" aria-hidden="true" />
          <span className="font-semibold text-gray-900 dark:text-gray-100">{p.verdictTitle} :</span>
          <span className={`rounded-full px-3 py-0.5 font-bold ${verdictTon}`}>{(p.verdictNiveaux as Record<string, string>)[verdict.niveau]}</span>
          {alertesActives.length > 0 ? (
            <button type="button" onClick={() => setShowAlertes(v => !v)} aria-expanded={showAlertes}
              className="inline-flex min-h-6 items-center gap-1 text-sm font-medium text-ebios-700 underline underline-offset-2 pointer-coarse:min-h-11">
              {verdict.alertes} {p.verdictAlertes}
              <ChevronDown size={14} aria-hidden="true" className={showAlertes ? 'rotate-180' : ''} />
            </button>
          ) : (
            <span className="text-sm text-gray-600 dark:text-gray-300">{verdict.alertes} {p.verdictAlertes}</span>
          )}
        </div>
        {verdict.manques.length > 0 && (
          <p className="mt-1 text-sm text-gray-600 dark:text-gray-300">{verdict.partiel ? `${p.verdictPartiel} : ` : ''}{texteManques}</p>
        )}
        {showAlertes && alertesActives.length > 0 && (
          <ul className="mt-2 flex flex-wrap gap-2">
            {alertesActives.map(k => (
              <li key={k}>
                <Link href={SIGNAL_HREF[k]}
                  className="inline-flex min-h-8 items-center gap-1.5 rounded-full border border-gray-300 px-3 text-sm text-gray-700 hover:bg-gray-50 pointer-coarse:min-h-11">
                  <AlertTriangle size={14} className="text-amber-700" aria-hidden="true" />
                  {(p.verdictSignaux as Record<string, string>)[k] ?? k}
                </Link>
              </li>
            ))}
          </ul>
        )}
      </div>

      <RiskFiltersBar
        filters={filters} onChange={setFilters} taxo={taxo} tr={tr}
        processus={procs} entites={entites} referentiel={referentiel} niveaux={cr.niveaux} onExport={exportAs}
      />
      {filters.entiteId && <p className="-mt-2 mb-5 text-sm text-gray-600 dark:text-gray-300">{p.parEntite.noteFiltre}</p>}

      {/* Exposition : matrice résiduelle et comptes de risques côte à côte */}
      <div className="mb-6 grid items-stretch gap-6 lg:grid-cols-2">
        {cr.grid && (cr.grid.gravites?.length ?? 0) > 0 && (
          <div className="card p-4 sm:p-5">
            <h2 className="mb-3 text-xl font-semibold text-gray-900 dark:text-gray-100">{p.heatmapTitle}</h2>
            <HeatmapGridHtml grid={cr.grid} axisLabel={p.heatmapAxis} />
          </div>
        )}
        <Groupe titre={p.total}>
          <Indicateur label={p.total} value={cr.total} href="/registre" />
          {[...cr.niveaux].reverse().map(n => <Indicateur key={n.rang} label={traduirePalier(n.label, t.niveauxRisque)} niveau={n} value={n.nombre} href={`/registre?niveau=${n.rang}`} />)}
          <Indicateur label={p.avancement} value={`${ca.tauxAvancement}%`} />
          <Indicateur label={p.enRetard} value={ca.enRetard} tone={ca.enRetard > 0 ? 'red' : undefined} />
        </Groupe>
      </div>

      {/* Indicateurs par domaine : un groupe par module actif (3 lignes de défense) */}
      {(ci || cc || cau || cap || ck || cd) && (
        <div className="mb-6 grid items-start gap-6 sm:grid-cols-2 lg:grid-cols-3">
          {(ci || cd) && (
            <Groupe titre={t.nav.incidents}>
              {ci && <>
                <Indicateur label={p.perteNette} value={euros(ci.perteNette)} href="/incidents" />
                <Indicateur label={p.incidentsOuverts} value={ci.ouverts} tone={ci.ouverts > 0 ? 'amber' : undefined} href="/incidents?statut=OUVERTS" />
              </>}
              {cd && <>
                <Indicateur label={p.doraMajeurs} value={cd.majeurs} tone={cd.majeurs > 0 ? 'red' : undefined} />
                <Indicateur label={p.doraEvalues} value={cd.evalues} />
              </>}
            </Groupe>
          )}
          {cap && (
            <Groupe titre={t.nav.appetence}>
              <Indicateur label={p.horsAppetit} value={cap.horsAppetit} tone={cap.horsAppetit > 0 ? 'red' : undefined} href="/cartographie" />
              <Indicateur label={p.dansAppetit} value={`${cap.dansAppetit}/${cap.evalues}`} href="/cartographie" />
            </Groupe>
          )}
          {ck && (
            <Groupe titre={t.nav.kri}>
              <Indicateur label={p.kriCritiques} value={ck.critique} tone={ck.critique > 0 ? 'red' : undefined} href="/kri?statut=CRITIQUE" />
              <Indicateur label={p.kriEnAlerte} value={ck.enAlerte} tone={ck.enAlerte > 0 ? 'amber' : undefined} href="/kri?statut=ALERTE" />
            </Groupe>
          )}
          {cc && (
            <Groupe titre={t.nav.controles}>
              <Indicateur label={p.tauxConformite} value={cc.tauxConformite == null ? '—' : `${cc.tauxConformite}%`} tone={cc.tauxConformite != null && cc.tauxConformite < 80 ? 'red' : undefined} href="/controles" />
              <Indicateur label={p.anomalies} value={cc.anomalies} tone={cc.anomalies > 0 ? 'amber' : undefined} href="/controles?vue=anomalies" />
            </Groupe>
          )}
          {cau && (
            <Groupe titre={t.nav.audit}>
              <Indicateur label={p.constatsCritiques} value={cau.critiques} tone={cau.critiques > 0 ? 'red' : undefined} href="/audit?constat=critique" />
              <Indicateur label={p.recosEnRetard} value={cau.recosEnRetard} tone={cau.recosEnRetard > 0 ? 'red' : undefined} href="/audit?reco=retard" />
            </Groupe>
          )}
        </div>
      )}

      {/* Suivi des 4 niveaux de contrôle (N1/N2 permanent, N3 audit, N4 externe). */}
      {data.consolide.quatreNiveaux && (
        <div className="card p-4 mb-6">
          <h2 className="mb-3 text-xl font-semibold text-gray-900 dark:text-gray-100">{p.quatreNiveauxTitre}</h2>
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            {data.consolide.quatreNiveaux.map(n => (
              <div key={n.niveau} className="rounded-lg border border-gray-200 dark:border-gray-700 p-3">
                <div className="flex items-baseline justify-between gap-2">
                  <span className="text-sm font-bold text-ebios-600 dark:text-ebios-300">{n.niveau}</span>
                  <span className="text-sm text-gray-600 dark:text-gray-300">{(p.quatreNiveauxLibelles as Record<string, string>)[n.niveau]}</span>
                </div>
                <div className="mt-1 text-2xl font-bold text-gray-800 dark:text-gray-100 tabular-nums">{n.activite}</div>
                <div className="text-sm text-gray-600 dark:text-gray-300">{p.quatreNiveauxActivite}</div>
                <div className="mt-1.5 flex items-center gap-3 text-sm">
                  <span className={n.attention > 0 ? 'text-amber-700 dark:text-amber-300 font-medium' : 'text-gray-600 dark:text-gray-300'}>{n.attention} {p.quatreNiveauxAttention}</span>
                  {n.enRetard > 0 && <span className="text-red-700 dark:text-red-300 font-medium">{n.enRetard} {p.quatreNiveauxRetard}</span>}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Services TIC (registre TIC) : PCI, exposition, interconnexion ; combinaisons à risque en premier. */}
      {data.consolide.servicesTic && data.consolide.servicesTic.total > 0 && (() => {
        const st = data.consolide.servicesTic
        return (
          <section aria-label={p.servicesTic} className="card mb-6 p-4 sm:p-5">
            <h2 className="mb-2 text-xl font-semibold text-gray-900 dark:text-gray-100">{p.servicesTic} <span className="font-normal text-gray-600 dark:text-gray-300">({st.total})</span></h2>
            <ul className="grid gap-x-8 sm:grid-cols-2">
              <Indicateur label={p.ticPciExposes} value={st.pciExposes} tone={st.pciExposes > 0 ? 'red' : undefined} href="/tiers/entites" />
              <Indicateur label={p.ticCritiquesViaInternet} value={st.critiquesViaInternet} tone={st.critiquesViaInternet > 0 ? 'amber' : undefined} href="/tiers/entites" />
              <Indicateur label={p.ticPci} value={st.pci} href="/tiers/entites" />
              <Indicateur label={p.ticExposes} value={st.exposesInternet} href="/tiers/entites" />
              <Indicateur label={p.ticViaInternet} value={st.viaInternet} />
              <Indicateur label={p.ticViaLs} value={st.viaLs} />
              <Indicateur label={p.ticAvecSi} value={st.avecSi} />
              <Indicateur label={p.ticNonQualifies} value={st.nonQualifies} tone={st.nonQualifies > 0 ? 'amber' : undefined} href="/tiers/entites" />
            </ul>
          </section>
        )
      })()}

      {/* Suivi des projets 360 (module Projets 360) */}
      {data.consolide.projets && <div className="mb-6"><ProjetsSuivi synthese={data.consolide.projets} niveauxHauts={hauts} /></div>}

      {/* Ventilation par entité */}
      <div role="region" aria-label={`${p.colOrg} : ${p.colPosture}, ${p.colPlan}`} tabIndex={0} className="card overflow-x-auto">
        <table className="w-full text-sm">
          <thead>
            <tr className="text-left text-xs text-gray-600 dark:text-gray-300 border-b border-gray-200 dark:border-gray-700">
              <th className="sticky left-0 z-10 bg-white dark:bg-gray-800 px-4 py-3">{p.colOrg}</th>
              <th className="px-4 py-3">{p.colPosture}</th>
              <th className="px-4 py-3 text-right">{p.colTotal}</th>
              <th className="px-4 py-3 text-right">{hauts}</th>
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
            {data.parOrg.length === 0 ? <tr><td colSpan={nbCols} className="px-4 py-6 text-center text-base text-gray-600 dark:text-gray-300"><Illustration id={activeFilterCount(filters) > 0 ? 'V12' : 'V26'} />{p.empty}</td></tr>
              : data.parOrg.map(o => (
                <tr key={o.orgId} className="border-b border-gray-100 dark:border-gray-800">
                  <td className="sticky left-0 z-10 bg-white dark:bg-gray-800 px-4 py-3 font-medium text-gray-800 dark:text-gray-100">{o.orgNom}</td>
                  <td className="px-4 py-3"><PostureBar t={o.risques} nonCotes={t.cartographie.nonCotes} trad={t.niveauxRisque} /></td>
                  <td className="px-4 py-3 text-right text-gray-600 dark:text-gray-300">{o.risques.total}</td>
                  <td className="px-4 py-3 text-right">{o.risques.eleve > 0 ? <span className="text-red-700 dark:text-red-300 font-semibold">{o.risques.eleve}</span> : <span className="text-gray-600 dark:text-gray-300">0</span>}</td>
                  <td className={`px-4 py-3 ${progressColor(o.actions)}`}>
                    {o.actions.total === 0 ? <span className="text-gray-600 dark:text-gray-300">—</span> : (
                      <span>{o.actions.tauxAvancement}% · {o.actions.faits}/{o.actions.total}{o.actions.enRetard > 0 && <span className="ml-1"><AlertTriangle size={15} className="inline align-[-0.15em] mr-1 text-amber-600" aria-hidden="true" /> {o.actions.enRetard}</span>}</span>
                    )}
                  </td>
                  {mod.incidents && (
                    <td className="px-4 py-3 text-right">
                      {o.incidents && o.incidents.total > 0
                        ? <span className={o.incidents.ouverts > 0 ? 'text-amber-700 dark:text-amber-300' : 'text-gray-600 dark:text-gray-300'}>{o.incidents.ouverts}/{o.incidents.total}</span>
                        : <span className="text-gray-600 dark:text-gray-300">—</span>}
                    </td>
                  )}
                  {mod.controles && (
                    <td className="px-4 py-3 text-right">
                      {o.controles && o.controles.tauxConformite != null
                        ? <span className={o.controles.tauxConformite < 80 ? 'text-red-700 dark:text-red-300 font-semibold' : 'text-gray-600 dark:text-gray-300'}>{o.controles.tauxConformite}%</span>
                        : <span className="text-gray-600 dark:text-gray-300">—</span>}
                    </td>
                  )}
                  {mod.audit && (
                    <td className="px-4 py-3 text-right">
                      {o.audit && o.audit.critiques > 0
                        ? <span className="text-red-700 dark:text-red-300 font-semibold">{o.audit.critiques}</span>
                        : <span className="text-gray-600 dark:text-gray-300">{o.audit && o.audit.constats > 0 ? '0' : '—'}</span>}
                    </td>
                  )}
                  {mod.appetit && (
                    <td className="px-4 py-3 text-right">
                      {o.horsAppetit && o.horsAppetit > 0
                        ? <span className="text-red-700 dark:text-red-300 font-semibold">{o.horsAppetit}</span>
                        : <span className="text-gray-600 dark:text-gray-300">0</span>}
                    </td>
                  )}
                  {mod.kri && (
                    <td className="px-4 py-3 text-right">
                      {o.kriEnAlerte && o.kriEnAlerte > 0
                        ? <span className="text-amber-700 dark:text-amber-300 font-semibold">{o.kriEnAlerte}</span>
                        : <span className="text-gray-600 dark:text-gray-300">0</span>}
                    </td>
                  )}
                  {mod.reglementaire && (
                    <td className="px-4 py-3 text-right">
                      {o.doraMajeurs && o.doraMajeurs > 0
                        ? <span className="text-red-700 dark:text-red-300 font-semibold">{o.doraMajeurs}</span>
                        : <span className="text-gray-600 dark:text-gray-300">0</span>}
                    </td>
                  )}
                </tr>
              ))}
          </tbody>
        </table>
      </div>

      {/* Par entité du référentiel (sous-entités cumulées) : risques retenus, actions en retard, incidents. */}
      {data.consolide.parEntite && (
        <section aria-labelledby="pilotage-par-entite" tabIndex={0} className="card overflow-x-auto mt-5">
          <div className="px-4 pt-4">
            <h2 id="pilotage-par-entite" className="text-xl font-semibold text-gray-900 dark:text-gray-100">{p.parEntite.titre}</h2>
            <p className="mt-0.5 text-sm text-gray-600 dark:text-gray-300">{p.parEntite.aide}</p>
          </div>
          <table className="w-full text-sm mt-2">
            <thead>
              <tr className="text-left text-xs text-gray-600 dark:text-gray-300 border-b border-gray-200 dark:border-gray-700">
                <th className="sticky left-0 z-10 bg-white dark:bg-gray-800 px-4 py-2">{p.parEntite.entite}</th>
                <th className="px-4 py-2 text-right">{p.parEntite.risques}</th>
                <th className="px-4 py-2 text-right">{hauts}</th>
                <th className="px-4 py-2 text-right">{p.parEntite.actionsEnRetard}</th>
                {mod.incidents && <th className="px-4 py-2 text-right">{p.parEntite.incidentsOuverts}</th>}
                {mod.incidents && <th className="px-4 py-2 text-right">{p.parEntite.perteNette}</th>}
              </tr>
            </thead>
            <tbody>
              {[...data.consolide.parEntite.lignes, { id: '', nom: p.parEntite.nonRattache, niveau: 0, ...data.consolide.parEntite.nonRattache }].map(l => (
                <tr key={l.id || 'aucune'} className={`border-b border-gray-100 dark:border-gray-700 ${l.id ? '' : 'italic text-gray-600 dark:text-gray-300'}`}>
                  <td className="sticky left-0 z-10 bg-white dark:bg-gray-800 px-4 py-2" style={{ paddingLeft: `${1 + l.niveau * 1.25}rem` }}>{l.nom}</td>
                  <td className="px-4 py-2 text-right tabular-nums">{l.risques.total}</td>
                  <td className={`px-4 py-2 text-right tabular-nums ${l.risques.eleve > 0 ? 'text-red-700 dark:text-red-300 font-semibold' : ''}`}>{l.risques.eleve}</td>
                  <td className={`px-4 py-2 text-right tabular-nums ${l.actionsEnRetard > 0 ? 'text-red-700 dark:text-red-300 font-semibold' : ''}`}>{l.actionsEnRetard}</td>
                  {mod.incidents && <td className="px-4 py-2 text-right tabular-nums">{l.incidents?.ouverts ?? 0}</td>}
                  {mod.incidents && <td className="px-4 py-2 text-right tabular-nums">{euros(l.incidents?.perteNette ?? 0)}</td>}
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      )}

      <p className="mt-4 text-sm text-gray-600 dark:text-gray-300">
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

/** Un domaine : son nom et ses indicateurs, un par ligne. */
function Groupe({ titre, children }: { titre: string; children: ReactNode }) {
  const id = useId()
  return (
    <section aria-labelledby={id} className="card p-4 sm:p-5">
      <h2 id={id} className="mb-1 text-xl font-semibold text-gray-900 dark:text-gray-100">{titre}</h2>
      <ul>{children}</ul>
    </section>
  )
}

/** Libellé à gauche, valeur à droite ; couleur seulement si la valeur appelle une action. Cliquable : mène à la vue filtrée correspondante. */
function Indicateur({ label, value, tone, href, niveau }: { label: string; value: number | string; tone?: 'red' | 'amber'; href?: string; niveau?: NiveauDeRisque }) {
  const color = tone === 'red' ? 'text-red-700 dark:text-red-300' : tone === 'amber' ? 'text-amber-700 dark:text-amber-300' : 'text-gray-900 dark:text-gray-100'
  const cls = 'flex min-h-10 items-center justify-between gap-3 px-1 py-1 pointer-coarse:min-h-11'
  const inner = (
    <>
      <span className="inline-flex items-center gap-1.5 text-sm text-gray-700 dark:text-gray-200">{niveau && <PointNiveau niveau={niveau} />}{label}</span>{' '}
      <span className={`shrink-0 text-xl font-bold tabular-nums ${color}`}>{value}</span>
    </>
  )
  return (
    <li className="border-b border-gray-200 last:border-b-0 dark:border-gray-700">
      {href ? <Link href={href} className={`${cls} rounded-lg hover:bg-gray-50 [&>span:first-child]:text-ebios-700`}>{inner}</Link> : <div className={cls}>{inner}</div>}
    </li>
  )
}
