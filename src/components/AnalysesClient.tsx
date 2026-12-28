'use client'

import VueListeToggle, { useModeVue } from '@/components/VueListeToggle'
import { useId, useState, useRef } from 'react'
import { ATELIER_ICONS } from '@/lib/atelier-icons'
import { useRouter, useSearchParams } from 'next/navigation'
import NouvelleVersionRendue from '@/components/NouvelleVersionRendue'
import Link from 'next/link'
import { ATELIERS_META } from '@/lib/ebios-data'
import { traduirePalier } from '@/lib/risk-scale'
import { PointNiveau } from '@/components/PastilleNiveau'
import { useTranslation } from '@/lib/i18n/context'
import { useModalA11y } from '@/lib/use-modal-a11y'
import { formatDate } from '@/lib/format'
import { AlertCircle, AlertTriangle, ArrowDown, Ban, CheckCircle2, Circle, ClipboardList, Clock, Download, FileJson, FileSpreadsheet, FileText, FolderOpen, Landmark, Link2, ListFilter, Presentation, Search, Settings, ShieldCheck, Sparkles, Trash2, Trophy, Upload, VenetianMask } from 'lucide-react'
import { statutDepuisParam, type FiltreStatutAnalyse } from '@/lib/analyses-liste'
import { avancementAnalyse, cleLibelleStatut, clotureeApresApprobation, estCloturee, statutAffiche } from '@/lib/analyse-statut-affichage'
import { cleLibelleMethode, parcoursEnAteliers } from '@/lib/dashboard-statut'
import { useListePaginee } from '@/lib/use-liste-paginee'
import type { MetaPagination } from '@/lib/pagination'
import Pagination from '@/components/Pagination'
import EnTetePage from '@/components/ui/EnTetePage'
import MenuActions from '@/components/ui/MenuActions'
import ConfirmDialog from '@/components/ConfirmDialog'
import { RECOVERY_RETENTION_DAYS } from '@/lib/recovery'
import ExpressAnalyseButton from '@/components/ExpressAnalyseButton'
import NouvelleAnalyseMenu from '@/components/NouvelleAnalyseMenu'
import AnalyseImportMenu from '@/components/AnalyseImportMenu'
import HistoricImportPreview, { type HistoricPreviewSheet, type HistoricRequiredValueGap } from '@/components/HistoricImportPreview'
import HistoricImportSummaryDialog from '@/components/HistoricImportSummaryDialog'
import { checkAcraUpload, checkTabularUpload, looksLikeAcraCsv, looksLikeAcraJson } from '@/lib/import-file-format'
import { garderBrouillon, lireFichierBrouillon, type BrouillonAtelier } from '@/lib/atelier-save'
import type { HistoricImportDecision, HistoricSheetType } from '@/lib/historic-import'
import Illustration from '@/components/ui/Illustration'

type FilterValue = FiltreStatutAnalyse
/** Réponse paginée de GET /api/analyses?page=… (compteurs sur toutes les analyses visibles). */
interface AnalysesPage { analyses: any[]; pagination?: MetaPagination; synthese?: { total: number; tags: string[]; termineesSansApprobation?: number } }

type ExcelImportErrorLabels = Record<string, { title: string; likelyCauses: string; solution: string }>
type ImportErrorDetails = string | { line?: number; column?: number; snippet?: string; hint?: string }

/** Carte d'erreur d'import (Excel, JSON, CSV) : titre, cause probable, solution, et localisation quand elle existe. */
function ExcelImportError({ code, details, labels, detailLabel, hints }: { code: string; details?: ImportErrorDetails; labels: ExcelImportErrorLabels; detailLabel?: string; hints?: Record<string, string> }) {
  const message = labels[code] ?? labels.import_failed ?? labels.excel_import_invalid
  const where = typeof details === 'object' && details?.line != null && detailLabel
    ? detailLabel.replace('{line}', String(details.line)).replace('{column}', String(details.column ?? '?')).replace('{snippet}', details.snippet ?? '')
    : null
  const hint = typeof details === 'object' && details?.hint ? hints?.[details.hint] : null
  return <section role="alert" className="card mt-4 border border-red-200 bg-red-50 p-4 text-sm text-red-950 dark:border-red-500/50 dark:bg-red-950/60 dark:text-red-100">
    <h2 className="font-semibold">{message.title}</h2>
    <p className="mt-2"><span className="font-medium">{message.likelyCauses}</span></p>
    {where && <p className="mt-2 font-mono text-xs" data-testid="import-error-where">{where}</p>}
    {hint && <p className="mt-2">{hint}</p>}
    <p className="mt-2"><span className="font-medium">{message.solution}</span></p>
    {typeof details === 'string' && details && <p className="mt-2 font-mono text-xs">{details}</p>}
  </section>
}

/** 16 premiers octets d'un fichier : suffisent à reconnaître le format (signature ZIP / OLE2). */
function readHead(file: File): Promise<Uint8Array> {
  const blob = file.slice(0, 16)
  if (typeof blob.arrayBuffer === 'function') return blob.arrayBuffer().then(b => new Uint8Array(b))
  return new Promise(resolve => { const r = new FileReader(); r.onload = () => resolve(new Uint8Array(r.result as ArrayBuffer)); r.onerror = () => resolve(new Uint8Array()); r.readAsArrayBuffer(blob) })
}

/**
 * Liste des analyses — partie interactive (recherche, filtre, import, suppression).
 * Liste paginée côté SERVEUR (lot V1, GET /api/analyses?page=…) : filtres (statut, tag),
 * recherche, tri et page dans l'URL ; compteurs calculés sur toutes les analyses visibles.
 */
export default function AnalysesClient({ demo = false, projets360 = false, canCreate = true }: { demo?: boolean; projets360?: boolean; canCreate?: boolean }) {
  const { t, locale } = useTranslation()
  const router = useRouter()
  const searchParams = useSearchParams()

  const liste = useListePaginee<AnalysesPage>('/api/analyses')
  const analyses = liste.data?.analyses ?? []
  // « Importer une analyse » du menu « Nouvelle analyse » rouvre le menu d'import sur place (remontage avec ouverture).
  const [importMenuKey, setImportMenuKey] = useState(0)
  // Filtres appliqués par le serveur ; `filter` (statut) est le deep-link historique.
  const filter: FilterValue = statutDepuisParam(liste.param('filter'))
  const tagFilter = liste.param('tag')
  const setTagFilter = (tag: string) => liste.definir({ tag: tag || null })
  // Présentation : cartes détaillées (défaut) ou tableau compact, mémorisée par navigateur.
  const [modeVue, setModeVue] = useModeVue('acra-vue-analyses', 'detail')
  // Téléphone : statut et tag se déplient à la demande (toujours visibles à partir de 640 px).
  const [filtresOuverts, setFiltresOuverts] = useState(false)
  const filtresId = useId()
  const [deleting, setDeleting] = useState<string | null>(null)
  const [pendingDelete, setPendingDelete] = useState<string | null>(null)
  const importRef = useRef<HTMLInputElement>(null)
  const excelImportRef = useRef<HTMLInputElement>(null)
  const [importing, setImporting] = useState(false)
  const [loadingExample, setLoadingExample] = useState(false)
  const [excelPreview, setExcelPreview] = useState<{ filename: string; data: string; sheets: HistoricPreviewSheet[] } | null>(null)
  const [excelMissingReview, setExcelMissingReview] = useState<{ signature: string; gaps: HistoricRequiredValueGap[]; decisions: HistoricImportDecision[] } | null>(null)
  const [excelImportError, setExcelImportError] = useState<{ code: string; details?: ImportErrorDetails } | null>(null)
  // Issue #298 : fichier « saisie non enregistrée » d'un atelier → rouvert DANS l'atelier (bandeau de récupération).
  const [saisie, setSaisie] = useState<{ atelier: number | null; brouillon: BrouillonAtelier; analyseId: string } | null>(null)
  // Boîte « saisie à réimporter » : focus piégé, Échap = Annuler, focus rendu au déclencheur (audit UX B2).
  const { dialogProps: saisieDialogProps } = useModalA11y({ onClose: () => setSaisie(null), active: !!saisie })
  const [excelImportSummary, setExcelImportSummary] = useState<{ selection: { mappings: Record<string, Record<string, string | undefined>>; sheetTypes: Record<string, HistoricSheetType>; transforms: Record<string, Record<string, { mode?: 'LINES' | 'SEMICOLON' | 'PIPE'; carryForward?: boolean } | undefined>>; statusMappings: Record<string, Record<string, string>>; scoreMappings: Record<string, Record<string, Record<string, string>>>; organizationId?: string }; result: { warnings?: string[]; ateliers?: Record<string, number>; imported: number; results: Array<{ nom?: string; created?: { risks?: number; vulnerabilities?: number; measures?: number; actions?: number } }>; decisions: HistoricImportDecision[] } } | null>(null)

  // Site de démo : charge un exemple complet dans l'organisation du testeur.
  async function loadExample() {
    setLoadingExample(true)
    try {
      const res = await fetch('/api/demo/load-example', { method: 'POST' })
      const result = await res.json()
      if (!res.ok) throw new Error(result.error || 'Erreur')
      if (result.analyseId) router.push(`/analyses/${result.analyseId}`)
      else { router.refresh(); liste.recharger() }
    } catch (err: any) {
      alert(`Erreur : ${err.message}`)
      setLoadingExample(false)
    }
  }
  function handleFilterChange(value: FilterValue) {
    liste.definir({ filter: value === 'ALL' ? null : value.toLowerCase() })
  }

  async function handleImport(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0]
    if (!file) return
    setExcelImportError(null)
    // Contrôle du format AVANT lecture : un .xls, un classeur .xlsx ou un PDF reçoivent un message précis.
    const formatError = checkAcraUpload(file.name, await readHead(file))
    if (formatError) { setExcelImportError({ code: formatError }); if (importRef.current) importRef.current.value = ''; return }
    setImporting(true)
    try {
      const text = await file.text()
      const isCSV = file.name.endsWith('.csv')
      const fichierSaisie = isCSV ? null : lireFichierBrouillon(text, file.name)
      if (fichierSaisie) {
        if (fichierSaisie.analyseId && fichierSaisie.atelier) ouvrirSaisie(fichierSaisie.analyseId, fichierSaisie.atelier, fichierSaisie.brouillon)
        else setSaisie({ atelier: fichierSaisie.atelier, brouillon: fichierSaisie.brouillon, analyseId: '' })
        return
      }
      // Un CSV qui n'est pas un export ACRA (registre plat, export d'un autre outil) passe par l'assistant de mapping.
      // Idem pour un JSON de forme libre (registre d'un autre outil) : une feuille par tableau d'objets.
      if ((isCSV && !looksLikeAcraCsv(text)) || (!isCSV && !looksLikeAcraJson(text))) { setImporting(false); if (importRef.current) importRef.current.value = ''; await runPreview(file); return }
      const res = await fetch('/api/import', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ data: text, format: isCSV ? 'csv' : 'json' }),
      })
      const result = await res.json()
      if (!res.ok) { setExcelImportError({ code: result.error || 'import_failed', details: result.details }); return }
      // Recharge la page courante de la liste
      liste.recharger()
      alert(`✅ Analyse importée : "${result.nom}"`)
    } catch {
      setExcelImportError({ code: 'import_failed' })
    } finally {
      setImporting(false)
      if (importRef.current) importRef.current.value = ''
    }
  }

  /** Garde la saisie réimportée comme brouillon de l'atelier, puis l'ouvre : le bandeau propose de la renvoyer. */
  function ouvrirSaisie(analyseId: string, atelier: number, brouillon: BrouillonAtelier) {
    garderBrouillon(analyseId, atelier, brouillon)
    setSaisie(null)
    router.push(`/analyses/${analyseId}/atelier/${atelier}`)
  }

  /** Aperçu de l'assistant (classeur .xlsx ou fichier .csv) : lecture du fichier, rôles détectés, mapping suggéré. */
  async function runPreview(file: File) {
    setImporting(true)
    try {
      const buffer = await file.arrayBuffer()
      const bytes = new Uint8Array(buffer)
      let binary = ''
      bytes.forEach(byte => { binary += String.fromCharCode(byte) })
      const res = await fetch('/api/analysis-imports/preview', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ filename: file.name, data: btoa(binary) }),
      })
      const result = await res.json()
      if (!res.ok) { setExcelImportError({ code: result.error || 'excel_import_invalid', details: result.details }); return }
      setExcelPreview({ filename: file.name, data: btoa(binary), sheets: result.sheets }); setExcelMissingReview(null)
    } catch (err: any) { setExcelImportError({ code: err.message || 'excel_import_invalid' }) }
    finally { setImporting(false); if (excelImportRef.current) excelImportRef.current.value = '' }
  }

  async function handleExcelPreview(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0]
    if (!file) return
    setExcelImportError(null)
    // .xls (même renommé) : « non pris en charge, .xlsx pris en charge » avant tout envoi au serveur.
    const formatError = checkTabularUpload(file.name, await readHead(file))
    if (formatError) { setExcelImportError({ code: formatError }); if (excelImportRef.current) excelImportRef.current.value = ''; return }
    await runPreview(file)
  }

  async function confirmExcelImport(selection: { mappings: Record<string, Record<string, string | undefined>>; sheetTypes: Record<string, HistoricSheetType>; transforms: Record<string, Record<string, { mode?: 'LINES' | 'SEMICOLON' | 'PIPE'; carryForward?: boolean } | undefined>>; statusMappings: Record<string, Record<string, string>>; scoreMappings: Record<string, Record<string, Record<string, string>>>; rowOverrides: Record<string, Record<string, Record<string, string>>>; refAliases?: Record<string, Record<string, string>>; valueMaps?: Record<string, Record<string, Record<string, string>>>; organizationId?: string }): Promise<void> {
    if (!excelPreview || importing) return
    setImporting(true)
    try {
      const payload = { filename: excelPreview.filename, data: excelPreview.data, organizationId: selection.organizationId, mappings: selection.mappings, sheetTypes: selection.sheetTypes, transforms: selection.transforms, statusMappings: selection.statusMappings, scoreMappings: selection.scoreMappings, partialImport: true, rowOverrides: selection.rowOverrides, ...(selection.refAliases && Object.keys(selection.refAliases).length ? { refAliases: selection.refAliases } : {}), ...(selection.valueMaps && Object.keys(selection.valueMaps).length ? { valueMaps: selection.valueMaps } : {}) }
      const signature = JSON.stringify({ organizationId: selection.organizationId, mappings: selection.mappings, sheetTypes: selection.sheetTypes, transforms: selection.transforms, statusMappings: selection.statusMappings, scoreMappings: selection.scoreMappings, refAliases: selection.refAliases, valueMaps: selection.valueMaps })
      if (excelMissingReview?.signature !== signature) {
        const review = await fetch('/api/analysis-imports', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ...payload, dryRun: true }) })
        const reviewResult = await review.json()
        if (!review.ok) { setExcelImportError({ code: reviewResult.error || 'excel_import_invalid', details: reviewResult.details }); return }
        const gaps = Array.isArray(reviewResult.requiredValueGaps) ? reviewResult.requiredValueGaps : []
        if (gaps.length) { setExcelMissingReview({ signature, gaps, decisions: Array.isArray(reviewResult.decisions) ? reviewResult.decisions : [] }); return }
      }
      const res = await fetch('/api/analysis-imports', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload) })
      const result = await res.json()
      if (!res.ok) { setExcelImportError({ code: result.error || 'excel_import_invalid', details: result.details }); return }
      liste.recharger(); setExcelMissingReview(null)
      setExcelPreview(null)
      setExcelImportSummary({ selection, result: { imported: result.imported ?? 0, results: Array.isArray(result.results) ? result.results : [], decisions: Array.isArray(result.decisions) ? result.decisions : [], warnings: Array.isArray(result.warnings) ? result.warnings : undefined, ateliers: result.ateliers } })
    } catch { setExcelImportError({ code: 'excel_import_invalid' }) } finally { setImporting(false) }
  }

  async function confirmDeleteAnalyse(id: string) {
    setDeleting(id)
    setPendingDelete(null)
    await fetch(`/api/analyses/${id}`, { method: 'DELETE' })
    liste.recharger()
    setDeleting(null)
  }

  // Page courante déjà filtrée et triée par le serveur (tri par défaut : risque max, nb de risques, modification).
  const filtered = analyses
  const allTags = liste.data?.synthese?.tags ?? []
  const totalAnalyses = liste.data?.synthese?.total ?? 0
  const nbFiltres = (filter === 'ALL' ? 0 : 1) + (tagFilter ? 1 : 0)
  // Tri par colonne (vue liste simple) : un second clic inverse l'ordre.
  const tri = liste.param('tri')
  const ordre = liste.param('ordre') === 'desc' ? 'desc' : 'asc'
  const trierPar = (cle: string) => liste.definir({ tri: cle, ordre: tri === cle && ordre === 'asc' ? 'desc' : 'asc' })
  const enTete = (cle: string, label: string, cls: string) => (
    <th className={cls} aria-sort={tri === cle ? (ordre === 'asc' ? 'ascending' : 'descending') : undefined}>
      <button type="button" onClick={() => trierPar(cle)} className="uppercase hover:text-gray-800">{label}{tri === cle ? (ordre === 'asc' ? ' ▲' : ' ▼') : ''}</button>
    </th>
  )

  return (
    <>
      <main id="main-content" className="cadre py-8">
        <NouvelleVersionRendue />
        <EnTetePage
          titre={t.analyses.title}
          sousTitre={<>{totalAnalyses} {totalAnalyses === 1 ? t.analyses.totalLabelSg : t.analyses.totalLabel}</>}
          actions={<>
            {/* Import */}
            <input
              ref={importRef}
              type="file"
              accept=".json,.csv"
              className="hidden"
              onChange={handleImport}
              aria-label={t.a11y.importAnalysis}
            />
            <input ref={excelImportRef} type="file" accept=".xlsx,.csv,.json,.xls,.xlsm,.xlsb,.ods" className="hidden" onChange={handleExcelPreview} aria-label={t.analyses.importMenu.excelTitle} />
            <AnalyseImportMenu key={importMenuKey} defaultOpen={importMenuKey > 0 || searchParams.get('import') === '1'} disabled={importing} onAcraImport={() => importRef.current?.click()} onExcelImport={() => excelImportRef.current?.click()} labels={t.analyses.importMenu} />
            <ExpressAnalyseButton variant="button" />
            {demo && (
              <button
                onClick={loadExample}
                disabled={loadingExample}
                className="btn-secondary hidden items-center gap-2 text-sm sm:flex"
                title={t.demo.loadExampleHint}
              >
                {loadingExample ? <><Clock size={12} className="inline align-[-0.15em] mr-1" aria-hidden="true" />…</> : <><Sparkles size={12} className="inline align-[-0.15em] mr-1" aria-hidden="true" />{t.demo.loadExample}</>}
              </button>
            )}
            {canCreate && (
              <div className="basis-full sm:basis-auto">
                <NouvelleAnalyseMenu projet360={projets360} onImport={() => setImportMenuKey(k => k + 1)}
                  labels={{ trigger: t.dashboard.newAnalysis, analyse: t.dashboard.newAnalysis, projet360: t.dashboard.newProjet360, importer: t.dashboard.importAnalyse }} />
              </div>
            )}
          </>} />
        {excelPreview && <HistoricImportPreview sheets={excelPreview.sheets} importing={importing} requiredValueGaps={excelMissingReview?.gaps} reviewDecisions={excelMissingReview?.decisions} onCancel={() => { setExcelPreview(null); setExcelMissingReview(null) }} onConfirm={confirmExcelImport} labels={{ title: t.analyses.importMenu.previewTitle, confirm: t.analyses.importMenu.previewConfirm, cancel: t.analyses.importMenu.previewCancel, missing: t.analyses.importMenu.previewMissing, noSheets: t.analyses.importMenu.previewNoSheets, rows: t.analyses.importMenu.previewRows, mappingName: t.analyses.importMenu.mappingName, saveMapping: t.analyses.importMenu.saveMapping, loadMapping: t.analyses.importMenu.loadMapping, importing: t.analyses.importMenu.previewImporting, mappingLoaded: t.analyses.importMenu.previewMappingLoaded, sheetRole: t.analyses.importMenu.sheetRole, ignoreSheet: t.analyses.importMenu.ignoreSheet, summaryTitle: t.analyses.importMenu.summaryTitle, importableSheets: t.analyses.importMenu.importableSheets, ignoredSheets: t.analyses.importMenu.ignoredSheets, mappingHelpTitle: t.analyses.importMenu.mappingHelpTitle, mappingHelp: t.analyses.importMenu.mappingHelp, targetOrganization: t.historicImportTargetOrganization, warnings: t.analyses.importMenu.previewWarnings, profile: t.analyses.importMenu.previewProfile, aliasPrefix: t.analyses.importMenu.previewAliasPrefix, valueMap: { title: t.analyses.importMenu.previewValueMap.title, hint: t.analyses.importMenu.previewValueMap.hint, other: t.analyses.importMenu.previewValueMap.other, category: t.workshop.a2.cats && Object.fromEntries(Object.entries(t.workshop.a2.cats as Record<string, { label: string }>).map(([k, v]) => [k, v.label])), type: t.workshop.a3.ppTypes as Record<string, string> }, fieldLabels: { ...t.analyses.importMenu.previewFields, ...t.historicImportEmbeddedFields }, sheetTypes: t.analyses.importMenu.sheetTypes, validation: t.historicImportValidation, listTransform: t.historicImportListTransform, completion: t.historicImportMissingData }} />}
        {excelImportSummary && <HistoricImportSummaryDialog result={excelImportSummary.result} selection={excelImportSummary.selection} labels={{ ...t.historicImportSummary, fieldLabels: { ...t.analyses.importMenu.previewFields } }} onClose={() => { setExcelImportSummary(null); setExcelPreview(null); setExcelMissingReview(null) }} />}
        {excelImportError && <ExcelImportError code={excelImportError.code} details={excelImportError.details} labels={t.analyses.importMenu.importErrors} detailLabel={t.analyses.importMenu.importDetail} hints={t.analyses.importMenu.importHints} />}

        {/* Filters */}
        <div className="mb-4 flex flex-wrap items-center gap-3">
          <input
            value={liste.recherche}
            onChange={e => liste.setRecherche(e.target.value)}
            placeholder={t.analyses.searchPh}
            aria-label={t.analyses.searchPh}
            className="input text-sm max-sm:basis-full sm:w-auto sm:min-w-44 sm:max-w-xs sm:flex-1"
          />
          <button type="button" aria-expanded={filtresOuverts} aria-controls={filtresId} onClick={() => setFiltresOuverts(o => !o)}
            className="btn-secondary inline-flex min-h-11 items-center gap-2 text-sm sm:hidden">
            <ListFilter size={16} aria-hidden="true" /> {t.filtres.title}{nbFiltres > 0 && ` (${nbFiltres})`}
          </button>
          <div id={filtresId} className={`flex flex-wrap items-center gap-3 max-sm:order-last max-sm:w-full ${filtresOuverts ? '' : 'max-sm:hidden'}`}>
          <div className="grid w-full grid-cols-2 gap-1 bg-gray-100 rounded-xl p-1 sm:flex sm:w-auto sm:flex-wrap">
            {[
              { value: 'ALL',      label: t.analyses.filterAll       },
              { value: 'EN_COURS', label: t.analyses.filterActive    },
              { value: 'SOUMIS',   label: t.analyses.filterSubmitted },
              // Fusion visuelle (2026-12-18) : « Approuvées » = APPROUVE + TERMINE approuvée.
              { value: 'APPROUVE', label: t.analyses.filterApproved  },
              // TERMINE jamais approuvées (ancienne fin d'atelier) : proposé seulement s'il en existe (ou en lien profond).
              ...((liste.data?.synthese?.termineesSansApprobation ?? 0) > 0 || filter === 'TERMINE'
                ? [{ value: 'TERMINE', label: t.analyses.filterDoneUnapproved }] : []),
            ].map(f => (
              <button
                key={f.value}
                type="button"
                aria-pressed={filter === f.value}
                onClick={() => handleFilterChange(f.value as FilterValue)}
                className={`px-3 py-1.5 rounded-lg text-sm font-medium transition-colors pointer-coarse:min-h-11 ${
                  filter === f.value ? 'bg-white shadow-xs text-ebios-700' : 'text-gray-600 hover:text-gray-900'
                }`}
              >
                {f.label}
              </button>
            ))}
          </div>
          {allTags.length > 0 && (
            <select value={tagFilter} onChange={e => setTagFilter(e.target.value)}
              className="input text-sm sm:w-44" aria-label={t.analyses.tagFilterLabel}>
              <option value="">{t.analyses.tagFilterAll}</option>
              {allTags.map(tg => <option key={tg} value={tg}>{tg}</option>)}
            </select>
          )}
          </div>
          <div className="ml-auto"><VueListeToggle mode={modeVue} onChange={setModeVue} /></div>
        </div>

        {liste.loading && !liste.data ? (
          <div className="card p-12 text-center text-gray-500">{t.loading}</div>
        ) : filtered.length === 0 ? (
          <div className="card p-12 text-center">
            <Illustration id={liste.filtree ? 'V12' : 'V1'} />
            <p className="text-gray-500">{t.analyses.notFound}</p>
            <div className="mt-4 flex items-center justify-center gap-3">
              <Link href="/analyses/new" className="btn-primary inline-block">{t.analyses.createBtn}</Link>
              {demo && (
                <button onClick={loadExample} disabled={loadingExample} className="btn-secondary">
                  {loadingExample ? <><Clock size={12} className="inline align-[-0.15em] mr-1" aria-hidden="true" />…</> : <><Sparkles size={12} className="inline align-[-0.15em] mr-1" aria-hidden="true" />{t.demo.loadExample}</>}
                </button>
              )}
            </div>
          </div>
        ) : modeVue === 'liste' ? (
          <div className="card overflow-x-auto">
            <table className="w-full text-sm">
              <thead><tr className="border-b border-gray-200 text-left text-xs uppercase text-gray-600 dark:border-gray-700">
                {enTete('nom', t.analyses.colNom, 'px-3 py-2 sm:px-4')}{enTete('statut', t.analyses.colStatut, 'px-3 py-2')}
                {enTete('organisation', t.analyses.colOrganisation, 'hidden px-3 py-2 md:table-cell')}{enTete('atelier', t.analyses.workshop, 'px-3 py-2')}
                {enTete('risques', t.analyses.risks, 'px-3 py-2 text-right')}{enTete('modifie', t.analyses.modified, 'hidden px-3 py-2 sm:table-cell')}
              </tr></thead>
              <tbody>
                {filtered.map(a => (
                  <tr key={a.id} className="border-b border-gray-100 hover:bg-gray-50 dark:border-gray-800 dark:hover:bg-gray-800/50">
                    <td className="px-3 py-2 font-medium sm:px-4"><Link href={`/analyses/${a.id}`} className="text-ebios-700 wrap-break-word hover:underline">{a.nom}</Link>
                      <span className="block text-xs font-normal text-gray-600 sm:hidden">{t.analyses.modified} {formatDate(a.updatedAt, locale)}</span></td>
                    <td className="px-3 py-2 text-sm">{(t.statusLabels as Record<string, string>)[cleLibelleStatut(a.statut, !!a.approuveLe)] ?? a.statut}</td>
                    <td className="hidden px-3 py-2 text-sm text-gray-600 md:table-cell">{[a.organisation, a.secteur].filter(Boolean).join(' · ') || '—'}</td>
                    <td className="px-3 py-2 text-sm tabular-nums">{parcoursEnAteliers(a.methode) ? `${a.atelierCourant}/5` : '—'}</td>
                    <td className="px-3 py-2 text-right tabular-nums">{a._count?.risques ?? 0}</td>
                    <td className="hidden px-3 py-2 text-sm text-gray-600 sm:table-cell">{formatDate(a.updatedAt, locale)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="space-y-3">
            {filtered.map(a => {
              const _ai = Math.min(a.atelierCourant - 1, 4)
              const atelier = { ...ATELIERS_META[_ai], ...((t.ateliersMeta as any)[_ai] ?? {}) }
              const fermee = estCloturee(a.statut)
              const pct = avancementAnalyse(a.statut, a.atelierCourant)
              // Indicateurs calculés en base (lib/analyses-summary.server.ts, T13).
              const maxRisk = a.riskSummary?.maxRisk ?? 0
              const critiques = a.riskSummary?.critiques ?? 0

              // Palier le plus élevé de l'analyse (échelle de son organisation) ; rien pour le palier le plus bas.
              const pire = a.riskSummary?.pire ?? null
              const nomPire = pire ? traduirePalier(pire.label, t.niveauxRisque) : ''
              const riskBadge = !pire || pire.tier === 'faible' ? null : {
                label: <span className="inline-flex items-center gap-1.5"><PointNiveau niveau={pire} />{pire.tier === 'critique' ? `${critiques} ${(critiques === 1 ? t.dashboard.criticalScoreSg : t.dashboard.criticalScore).replace('{niveau}', nomPire)}` : `${nomPire} (${maxRisk})`}</span>,
                cls: { critique: 'bg-red-100 text-red-700', eleve: 'bg-orange-100 text-orange-700', modere: 'bg-yellow-100 text-yellow-700' }[pire.tier as 'critique' | 'eleve' | 'modere'],
                href: `/risques?niveau=${pire.tier}`,
              }

              // Mesures P1 à faire
              const mesuresP1AFaire = a.riskSummary?.p1AFaire ?? 0
              // Risques avec stratégie "à réduire" non encore traités
              const risquesReduire = a.riskSummary?.reduire ?? 0

              // Fusion visuelle (2026-12-18) : APPROUVE et TERMINE approuvée → un seul badge « Approuvée » ;
              // TERMINE jamais approuvée (ancienne fin d'atelier) garde « Terminée ».
              const statutBadge = {
                TERMINE:   { label: <><CheckCircle2 size={12} className="inline align-[-0.15em] mr-1" aria-hidden="true" />{t.analyses.doneStatus}</>,           cls: 'bg-green-100 text-green-700'   },
                APPROUVEE: { label: <><Trophy size={12} className="inline align-[-0.15em] mr-1" aria-hidden="true" />{t.statut.APPROUVE}</>,               cls: 'bg-teal-100 text-teal-700'    },
                SOUMIS:    { label: <><Upload size={12} className="inline align-[-0.15em] mr-1" aria-hidden="true" />{t.statut.SOUMIS}</>,                 cls: 'bg-blue-100 text-blue-700'    },
                EN_COURS:  { label: <><Settings size={12} className="inline align-[-0.15em] mr-1" aria-hidden="true" />{t.analyses.inProgStatus}</>,         cls: 'bg-gray-100 text-gray-700' },
                REJETE:    { label: <><Ban size={12} className="inline align-[-0.15em] mr-1" aria-hidden="true" />{t.statusLabels.REJETE}</>,             cls: 'bg-gray-100 text-gray-700' },
              }[statutAffiche(a.statut, !!a.approuveLe)] ?? { label: t.statusLabels[a.statut] ?? a.statut, cls: 'bg-gray-100 text-gray-700' }
              const cloturee = clotureeApresApprobation(a.statut, !!a.approuveLe)

              return (
                <div
                  key={a.id}
                  className="card px-4 py-3 sm:px-5 sm:py-4 hover:shadow-md transition-shadow cursor-pointer"
                  onClick={() => router.push(`/analyses/${a.id}`)}
                >
                  <div className="flex flex-col gap-3 lg:flex-row lg:items-start lg:gap-6">
                    {/* Identité : nom complet, statut, périmètre, dates */}
                    <div className="min-w-0 flex-1 space-y-1">
                      <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                        <Link href={`/analyses/${a.id}`} onClick={e => e.stopPropagation()} className="min-w-0 text-lg font-semibold text-gray-900 wrap-break-word hover:underline">{a.nom}</Link>
                        <span className={`text-sm px-2 py-0.5 rounded-full font-medium ${statutBadge.cls}`}>
                          {statutBadge.label}
                        </span>
                        {cloturee && <span className="text-sm text-gray-600">{t.analyses.closedNote}</span>}
                        {(a as any).isSocle && (
                          <span className="text-sm px-2 py-0.5 rounded-full font-medium bg-purple-100 text-purple-700">
                            <Landmark size={15} className="inline align-[-0.15em] mr-1.5" aria-hidden="true" /> {t.a11y.baselineAnalysis}
                          </span>
                        )}
                        {(a as any).socle && (
                          <span className="text-sm px-2 py-0.5 rounded-full font-medium bg-indigo-100 text-indigo-600">
                            <Link2 size={15} className="inline align-[-0.15em] mr-1.5" aria-hidden="true" /> {(a as any).socle.nom}
                          </span>
                        )}
                      </div>
                      <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-gray-600">
                        {(a.organisation || a.secteur) && <span>{[a.organisation, a.secteur].filter(Boolean).join(' · ')}</span>}
                      {Array.isArray(a.tags) && a.tags.length > 0 && (
                        <div className="flex flex-wrap gap-1">
                          {a.tags.map((tg: string) => (
                            <button key={tg} type="button" onClick={e => { e.preventDefault(); e.stopPropagation(); setTagFilter(tg) }}
                              className="min-h-6 text-sm px-2 rounded-full pointer-coarse:min-h-8 bg-ebios-50 text-ebios-700 hover:bg-ebios-100 font-medium">{tg}</button>
                          ))}
                        </div>
                      )}
                      </div>
                      <p className="flex flex-wrap gap-x-3 text-sm text-gray-600">
                        <span>{t.analyses.created} {formatDate(a.createdAt, locale)}</span>
                        <span>{t.analyses.modified} {formatDate(a.updatedAt, locale)}</span>
                      </p>
                    </div>

                    {/* Avancement, contenu et points d'attention */}
                    <div className="min-w-0 space-y-1.5 lg:w-80 lg:shrink-0">
                      {!fermee && !parcoursEnAteliers(a.methode) ? <p className="text-sm text-gray-600">{(t.methodes as Record<string, string>)[cleLibelleMethode(a.methode)]}</p> : <div className="flex items-center gap-2">
                        <div className="h-2 min-w-0 flex-1 rounded-full bg-gray-200">
                          <div className="bg-ebios-500 h-2 rounded-full" style={{ width: `${pct}%` }} />
                        </div>
                        <span className="shrink-0 text-sm text-gray-600">
                          {fermee ? null : <>{(() => { const AtIcon = ATELIER_ICONS[_ai]; return AtIcon ? <AtIcon size={13} className="inline align-[-0.15em] mr-1" aria-hidden="true" /> : null })()}{t.analyses.workshop} {a.atelierCourant}/5</>}
                        </span>
                      </div>}
                      <div className="flex flex-wrap gap-x-3 text-sm text-gray-600">
                        <span><VenetianMask size={14} className="inline align-[-0.15em] mr-1" aria-hidden="true" />{a._count.sourcesRisque} {a._count.sourcesRisque === 1 ? t.analyses.sourcesSg : t.analyses.sources}</span>
                        <span><ClipboardList size={14} className="inline align-[-0.15em] mr-1" aria-hidden="true" />{a._count.scenariosStrategiques} {a._count.scenariosStrategiques === 1 ? t.analyses.scenarioSg : t.analyses.scenarios}</span>
                        <span><AlertTriangle size={14} className="inline align-[-0.15em] mr-1" aria-hidden="true" />{a._count.risques} {a._count.risques === 1 ? t.analyses.riskSg : t.analyses.risks}</span>
                      </div>
                      {(riskBadge || risquesReduire > 0 || mesuresP1AFaire > 0) && <div className="flex flex-wrap gap-1.5">
                        {riskBadge && (
                          <Link
                            href={riskBadge.href}
                            className={`inline-flex min-h-6 items-center text-sm px-2 rounded-full font-medium pointer-coarse:min-h-8 hover:opacity-80 transition-opacity ${riskBadge.cls}`}
                            onClick={e => e.stopPropagation()}
                          >
                            {riskBadge.label}
                          </Link>
                        )}
                        {risquesReduire > 0 && (
                          <Link
                            href="/risques"
                            className="inline-flex min-h-6 items-center text-sm px-2 rounded-full font-medium pointer-coarse:min-h-8 bg-gray-100 text-gray-700 hover:opacity-80 transition-opacity"
                            onClick={e => e.stopPropagation()}
                          >
                            <ArrowDown size={13} className="inline align-[-0.15em] mr-1" aria-hidden="true" />{risquesReduire} {risquesReduire === 1 ? t.analyses.riskSg : t.analyses.risks} {t.analyses.toReduce}
                          </Link>
                        )}
                        {mesuresP1AFaire > 0 && (
                          <Link
                            href="/actions?priorite=1"
                            className="inline-flex min-h-6 items-center text-sm px-2 rounded-full font-medium pointer-coarse:min-h-8 bg-amber-100 text-amber-700 hover:opacity-80 transition-opacity"
                            onClick={e => e.stopPropagation()}
                          >
                            <ShieldCheck size={15} className="inline align-[-0.15em] mr-1.5" aria-hidden="true" /> {mesuresP1AFaire} {t.analyses.p1ToDo}
                          </Link>
                        )}
                      </div>}
                    </div>

                    <div className="flex items-center gap-2 lg:shrink-0" onClick={e => e.stopPropagation()}>
                      <Link href={`/analyses/${a.id}`} className="btn-secondary inline-flex min-h-9 items-center justify-center text-sm max-sm:flex-1 pointer-coarse:min-h-11">
                        {t.analyses.openBtn}
                      </Link>
                      {/* Export toujours disponible */}
                      <MenuActions libelle={t.analyses.exportBtn} Icone={Download} className="[&>button]:min-h-9 [&>button]:pointer-coarse:min-h-11" actions={[
                        { libelle: 'PDF', Icone: FileText, href: `/api/export/${a.id}?format=pdf&lang=${locale}`, download: true },
                        { libelle: 'Word', Icone: FileText, href: `/api/export/${a.id}?format=docx&lang=${locale}`, download: true },
                        { libelle: 'PowerPoint', Icone: Presentation, href: `/api/export/${a.id}?format=pptx&lang=${locale}`, download: true },
                        { libelle: 'Excel', Icone: FileSpreadsheet, href: `/api/export/${a.id}?format=xlsx`, download: true },
                        { libelle: 'CSV', Icone: FileSpreadsheet, href: `/api/export/${a.id}?format=csv`, download: true },
                        { libelle: 'JSON', Icone: FileJson, href: `/api/export/${a.id}?format=json`, download: true },
                      ]} />
                      <button
                        onClick={() => setPendingDelete(a.id)}
                        disabled={deleting === a.id}
                        className="inline-flex size-9 items-center justify-center text-gray-600 hover:text-red-600 hover:bg-red-50 rounded-lg transition-colors pointer-coarse:size-11"
                        title={t.delete}
                        aria-label={t.a11y.deleteAnalysis}
                      >
                        {deleting === a.id ? '…' : <Trash2 size={16} aria-hidden="true" />}
                      </button>
                    </div>
                  </div>
                </div>
              )
            })}
          </div>
        )}
        {liste.data && filtered.length > 0 && <Pagination pagination={liste.pagination} onPage={page => liste.definir({ page })} onTaille={taille => liste.definir({ taille })} />}
      </main>

      {saisie && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
          <div {...saisieDialogProps} aria-labelledby="reimport-saisie-titre" className="w-full max-w-md max-h-[calc(100dvh-2rem)] overflow-y-auto rounded-xl bg-white p-5 shadow-xl dark:bg-gray-900">
            <h2 id="reimport-saisie-titre" className="text-base font-semibold text-gray-900 dark:text-gray-100">{t.brouillonAtelier.reimportTitre}</h2>
            {saisie.atelier ? (
              <>
                <p className="mt-2 text-sm text-gray-600 dark:text-gray-300">{t.brouillonAtelier.reimportTexte.replace('{n}', String(saisie.atelier))}</p>
                <label htmlFor="reimport-saisie-analyse" className="label mt-3">{t.brouillonAtelier.reimportAnalyse}</label>
                <select id="reimport-saisie-analyse" className="input text-sm" value={saisie.analyseId} onChange={e => setSaisie({ ...saisie, analyseId: e.target.value })}>
                  <option value="">—</option>
                  {analyses.map((a: { id: string; nom: string }) => <option key={a.id} value={a.id}>{a.nom}</option>)}
                </select>
              </>
            ) : (
              <p className="mt-2 text-sm text-gray-600 dark:text-gray-300">{t.brouillonAtelier.reimportAtelierInconnu}</p>
            )}
            <div className="mt-4 flex justify-end gap-2">
              <button type="button" className="btn-secondary text-sm" onClick={() => setSaisie(null)}>{t.brouillonAtelier.reimportAnnuler}</button>
              {saisie.atelier && (
                <button type="button" className="btn-primary text-sm" disabled={!saisie.analyseId} onClick={() => { if (saisie.atelier && saisie.analyseId) ouvrirSaisie(saisie.analyseId, saisie.atelier, saisie.brouillon) }}>{t.brouillonAtelier.reimportOuvrir}</button>
              )}
            </div>
          </div>
        </div>
      )}

      {pendingDelete && (
        <ConfirmDialog
          // KO-12 (recette 2026-12-16) : suppression douce, récupérable par un administrateur (lib/recovery).
          message={t.deleteDialog.analyse.replace('{days}', String(RECOVERY_RETENTION_DAYS))}
          title={t.deleteDialog.analyseTitre}
          confirmLabel={t.deleteDialog.analyseBouton}
          variant="warning"
          onConfirm={() => confirmDeleteAnalyse(pendingDelete)}
          onCancel={() => setPendingDelete(null)}
        />
      )}
    </>
  )
}
