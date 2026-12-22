'use client'

// ─── Registre des risques (GRC, transverse) ───────────────────────────────────
//
// Registre org-wide des risques (page /registre) : niveaux inhérent/résiduel
// selon l'échelle configurée (lib/risk-scale), taxonomie, actions par risque
// (RiskActionsPanel). Colonnes triables et filtrables « façon tableur » via
// ColumnMenu (lib/table-sort + table-filter). Pendant analyse : RisquesClient.
// Liste paginée côté serveur (lot V1) : filtres, tri, recherche et page dans l'URL (lib/use-liste-paginee),
// exécutés par GET /api/risk-items?page= (lib/risk-items-liste).

import QualiteDonnee from '@/components/QualiteDonnee'
import type { BlocageDemandeValidation } from '@/lib/qualite-demande'
import RisquesViewTabs from '@/components/RisquesViewTabs'
import { AlertTriangle, Info, NotebookText, X } from 'lucide-react'
import { Fragment, useEffect, useMemo, useRef, useState } from 'react'
import { FAMILLES_RISQUE_TIC } from '@/lib/famille-risque-tic'
import { useTranslation } from '@/lib/i18n/context'
import { useModalA11y } from '@/lib/use-modal-a11y'
import { apiErrorMessage } from '@/lib/api-error'
import { taxonomieLabel, type TaxonomieNode } from '@/lib/taxonomie'
import { RISK_STATUTS } from '@/lib/risk-item'
import RiskActionsPanel, { type ActionsSummary } from '@/components/RiskActionsPanel'
import RiskTiersPanel from '@/components/RiskTiersPanel'
import PropositionsRisquesTic from '@/components/PropositionsRisquesTic'
import AutocompleteInput from '@/components/AutocompleteInput'
import { resolveScaleConfig, getRiskLevelFromSeuils, type ScaleConfig, type EchelleNiveau, type Seuil } from '@/lib/risk-scale'
import { readableTextColor } from '@/lib/contrast-color'
import ColumnMenu from '@/components/ColumnMenu'
import { nextSort, type SortState, type SortDir } from '@/lib/table-sort'
import { toggleColumnValue, onlyColumnValue, clearColumnFilter, type ColumnFilters } from '@/lib/table-filter'
import { useListePaginee } from '@/lib/use-liste-paginee'
import Pagination from '@/components/Pagination'
import type { MetaPagination } from '@/lib/pagination'
import { PREFIXE_COLONNE, lireFiltreColonne, ecrireFiltreColonne, libellesColonne, libellesDepuisCles, clesDepuisLibelles } from '@/lib/liste-colonnes'
import { COLONNES_RISQUES, lireNiveau, type SyntheseRisques } from '@/lib/risk-items-liste'
import SectorSuggestionsPanel from '@/components/SectorSuggestionsPanel'

/** Couleur (#) d'un niveau selon les seuils CONFIGURÉS (repli gris si absent). */
function niveauHex(n: number | null, seuils: Seuil[]): string | null {
  if (n == null) return null
  const h = (getRiskLevelFromSeuils(n, seuils)?.couleur ?? '').replace('#', '')
  return /^[0-9a-fA-F]{6}$/.test(h) ? `#${h}` : '#9ca3af'
}

interface Risk {
  id: string; intitule: string; taxonomieCode: string | null; familleRisqueTic?: string | null; processusId: string | null
  processusNom: string | null; entite: string | null; proprietaire: string | null; statut: string
  provenance: string
  graviteInherente: number | null; vraisemblanceInherente: number | null
  graviteResiduelle: number | null; vraisemblanceResiduelle: number | null
  niveauInherent: number | null; niveauResiduel: number | null
  actionsSummary: ActionsSummary
  calibration: { occurrences: number; perteNetteTotale: number; vraisemblanceSuggeree: number | null } | null
  controleEfficacite: { evaluees: number; tauxConformite: number | null; efficacite: string | null; vraisemblanceSuggeree: number | null } | null
  /** Qualité de la donnée golden (lot G2c-3). */
  statutQualite?: string; contestee?: boolean
  /** Audit UX B1 : demande de validation en attente et motif de masquage de la demande (API de liste). */
  validationEnAttente?: boolean; blocageDemande?: BlocageDemandeValidation | null
}
type Proc = { id: string; nom: string }
type Form = {
  intitule: string; taxonomieCode: string; familleTic: string; processusId: string; entite: string; proprietaire: string
  statut: string; gi: string; vi: string; gr: string; vr: string
}
const EMPTY: Form = { intitule: '', taxonomieCode: '', familleTic: '', processusId: '', entite: '', proprietaire: '', statut: 'IDENTIFIE', gi: '', vi: '', gr: '', vr: '' }

export default function RegistreRisques({ canEdit, canCreateProcesses = false, scaleConfig, peutVoirPropositionsTic = false }: { canEdit: boolean; canCreateProcesses?: boolean; scaleConfig?: Partial<ScaleConfig> | null; peutVoirPropositionsTic?: boolean }) {
  const { t } = useTranslation()
  const r = t.registre
  // Échelle configurée (mêmes niveaux/seuils que l'analyse) → cohérence des cotations.
  const scale = resolveScaleConfig(scaleConfig)
  const graviteLevels = [...scale.echelleGravite].sort((a, b) => a.niveau - b.niveau)
  const vraisLevels = [...scale.echelleVraisemblance].sort((a, b) => a.niveau - b.niveau)
  const liste = useListePaginee<{ risks: Risk[]; pagination?: MetaPagination; synthese?: SyntheseRisques }>('/api/risk-items')
  const risks = useMemo(() => liste.data?.risks ?? [], [liste.data])
  const synthese = liste.data?.synthese ?? null
  const loading = liste.loading && !liste.data
  // Deep-link pilotage : ?niveau=eleve|moyen|faible → pré-filtre par palier du niveau résiduel (appliqué par le serveur).
  const filtreNiveau = lireNiveau(liste.param('niveau'))
  const [taxo, setTaxo] = useState<TaxonomieNode[]>([])
  const [procs, setProcs] = useState<Proc[]>([])
  const [form, setForm] = useState<Form>(EMPTY)
  const [editId, setEditId] = useState<string | null>(null)
  const [showForm, setShowForm] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [info, setInfo] = useState<string | null>(null)
  // Formulaire en ligne (panneau non modal) : Échap le ferme comme « Annuler », focus initial dans le premier champ.
  // Le bouton d'ouverture est retiré pendant la saisie : à la fermeture, le focus revient sur le bouton ré-affiché.
  const nouveauRef = useRef<HTMLButtonElement>(null)
  const focusRetour = useRef(false)
  function fermerFormulaire() { focusRetour.current = true; setShowForm(false); setEditId(null); setError(null) }
  useEffect(() => { if (!showForm && focusRetour.current) { focusRetour.current = false; nouveauRef.current?.focus() } }, [showForm])
  const { dialogProps: formDialogProps } = useModalA11y<HTMLDivElement>({ onClose: fermerFormulaire, active: canEdit && showForm, modal: false })
  // Valeur par défaut de l'entité : la plus fréquemment saisie dans le registre.
  const defaultEntite = synthese?.entiteFrequente ?? ''
  const [expandedId, setExpandedId] = useState<string | null>(null)
  // Tri des colonnes : dans l'URL (tri, ordre), exécuté par le serveur.
  const triUrl = liste.param('tri')
  const sort: SortState | null = triUrl && triUrl !== 'defaut' ? { key: triUrl, dir: liste.param('ordre') === 'desc' ? 'desc' : 'asc' } : null
  const setSort = (s: SortState | null) => liste.definir({ tri: s?.key ?? null, ordre: s?.dir ?? null })
  const onSort = (key: string) => setSort(nextSort(sort, key))
  const onSortDir = (key: string, dir: SortDir) => setSort({ key, dir })

  const tr = useMemo(() => (key: string) => key.split('.').reduce<unknown>((o, k) => (o as Record<string, unknown>)?.[k], t) as string ?? '', [t])
  const taxoLabel = (code: string | null) => {
    if (!code) return '—'
    const node = taxo.find(n => n.code === code)
    return node ? taxonomieLabel(node, tr) : code
  }

  // Référentiels du formulaire (une fois) ; la liste elle-même est rechargée par la pagination.
  useEffect(() => {
    void Promise.all([
      fetch('/api/taxonomie').then(x => x.ok ? x.json() : { taxonomie: [] }),
      fetch('/api/processus').then(x => x.ok ? x.json() : { processus: [] }),
    ]).then(([tt, pp]) => { setTaxo(tt.taxonomie ?? []); setProcs(pp.processus ?? []) })
  }, [])
  const reload = liste.recharger

  function err(code: string) { return (r.errors as Record<string, string>)[code] ?? apiErrorMessage(code, t, code) }
  const num = (s: string) => (s ? Number(s) : null)

  async function submit() {
    if (!form.intitule.trim()) { setError(err('intitule_requis')); return }
    setBusy(true); setError(null)
    const payload = {
      intitule: form.intitule, taxonomieCode: form.taxonomieCode || null, familleRisqueTic: form.familleTic || null, processusId: form.processusId || null,
      entite: form.entite || null, proprietaire: form.proprietaire || null, statut: form.statut,
      graviteInherente: num(form.gi), vraisemblanceInherente: num(form.vi),
      graviteResiduelle: num(form.gr), vraisemblanceResiduelle: num(form.vr),
    }
    const res = await fetch(editId ? `/api/risk-items/${editId}` : '/api/risk-items', {
      method: editId ? 'PATCH' : 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload),
    })
    const data = await res.json().catch(() => ({}))
    setBusy(false)
    if (!res.ok) { setError(err(data.error ?? 'erreur')); return }
    setForm(EMPTY); setEditId(null); setShowForm(false); reload()
    setInfo(infoValidation(data))
  }
  // Double validation : l'acceptation d'un risque hors appétit attend une seconde personne habilitée (réponse 202).
  function infoValidation(data: { doubleValidation?: boolean; existante?: boolean }) {
    return data.doubleValidation ? (data.existante ? t.doubleValidation.dejaTransmise : t.doubleValidation.transmise) : null
  }

  function startEdit(x: Risk) {
    setEditId(x.id); setShowForm(true); setError(null)
    setForm({
      intitule: x.intitule, taxonomieCode: x.taxonomieCode ?? '', familleTic: x.familleRisqueTic ?? '', processusId: x.processusId ?? '',
      entite: x.entite ?? '', proprietaire: x.proprietaire ?? '', statut: x.statut,
      gi: x.graviteInherente?.toString() ?? '', vi: x.vraisemblanceInherente?.toString() ?? '',
      gr: x.graviteResiduelle?.toString() ?? '', vr: x.vraisemblanceResiduelle?.toString() ?? '',
    })
  }
  // Applique la vraisemblance suggérée par la fréquence d'incidents observée.
  // Décision explicite du risk manager : rien n'est appliqué automatiquement.
  async function appliquerSuggestion(x: Risk, source: 'incidents' | 'controles' = 'incidents') {
    const v = source === 'controles'
      ? x.controleEfficacite?.vraisemblanceSuggeree
      : x.calibration?.vraisemblanceSuggeree
    if (v == null) return
    if (!confirm(r.calibration.confirm.replace('{v}', String(v)))) return
    setError(null); setInfo(null)
    const res = await fetch(`/api/risk-items/${x.id}`, {
      method: 'PATCH', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        intitule: x.intitule, taxonomieCode: x.taxonomieCode, processusId: x.processusId,
        entite: x.entite, proprietaire: x.proprietaire, statut: x.statut,
        graviteInherente: x.graviteInherente, vraisemblanceInherente: x.vraisemblanceInherente,
        graviteResiduelle: x.graviteResiduelle, vraisemblanceResiduelle: v,
      }),
    })
    // Même traitement que l'enregistrement du formulaire : erreur (ex. cotation_residuelle_requise) ou demande transmise.
    const data = await res.json().catch(() => ({}))
    if (!res.ok) { setError(err(data.error ?? 'erreur')); return }
    setInfo(infoValidation(data))
    reload()
  }

  async function remove(id: string) {
    if (!confirm(r.confirmDelete)) return
    await fetch(`/api/risk-items/${id}`, { method: 'DELETE' }); reload()
  }

  const sel = 'px-2 py-1.5 rounded-sm border border-gray-300 dark:bg-gray-900 dark:border-gray-600 text-sm'
  const lbl = 'flex flex-col gap-1 text-xs font-medium text-gray-700 dark:text-gray-200'
  // Sélecteur de cotation : niveaux et libellés de l'ÉCHELLE CONFIGURÉE (pas 1-5 codé en dur).
  // Libellé visible associé (« Gravité (inhérent) »…) : plus de « G »/« V » seuls (audit UX C2).
  const cote = (id: string, v: string, set: (s: string) => void, levels: EchelleNiveau[], nom: string) => (
    <label htmlFor={id} className={lbl}>{nom}
      <select id={id} value={v} onChange={e => set(e.target.value)} className={`${sel} font-normal`}>
        <option value="">—</option>
        {levels.map(l => <option key={l.niveau} value={l.niveau}>{l.niveau} — {l.label}</option>)}
      </select>
    </label>
  )
  const [infoFamille, setInfoFamille] = useState(false)

  // Filtres de colonnes « façon tableur » : le serveur fournit les clés distinctes (code, nom, statut), l'écran
  // en affiche les libellés et place les clés autorisées dans l'URL (col_<colonne>).
  const libelleCol = (col: string) => (cle: string): string => {
    switch (col) {
      case 'category': return taxoLabel(cle || null)
      case 'statut': return (r.statuts as Record<string, string>)[cle] ?? cle
      default: return cle
    }
  }
  const clesCol = (col: string): string[] => synthese?.valeurs[col as (typeof COLONNES_RISQUES)[number]] ?? []
  const distinctRisk = (col: string) => libellesColonne(clesCol(col), libelleCol(col))
  const colFilters: ColumnFilters = {}
  for (const col of COLONNES_RISQUES) {
    const autorises = libellesDepuisCles(lireFiltreColonne(liste.param(PREFIXE_COLONNE + col) || null), libelleCol(col))
    if (autorises) colFilters[col] = autorises
  }
  // Plusieurs bascules dans le même geste (« Aucun ») se cumulent avant que l'URL ne soit relue.
  const filtresEnCours = useRef<ColumnFilters | null>(null)
  const setColFilters = (maj: (f: ColumnFilters) => ColumnFilters) => {
    const suivant = maj(filtresEnCours.current ?? colFilters)
    filtresEnCours.current = suivant
    queueMicrotask(() => { filtresEnCours.current = null })
    liste.definir(Object.fromEntries(COLONNES_RISQUES.map(col => [PREFIXE_COLONNE + col, ecrireFiltreColonne(clesDepuisLibelles(clesCol(col), libelleCol(col), suivant[col]))])))
  }
  const shown = risks
  const onColToggle = (key: string, value: string) => setColFilters((f) => toggleColumnValue(f, key, value, distinctRisk(key)))
  const onColOnly = (key: string, value: string) => setColFilters((f) => onlyColumnValue(f, key, value))
  const onColClear = (key: string) => setColFilters((f) => clearColumnFilter(f, key))

  return (
    <div>
      <RisquesViewTabs current="liste" />
      <div className="flex items-center justify-between mb-1">
        <h1 className="text-2xl font-bold text-gray-800 dark:text-gray-100"><NotebookText size={22} className="inline align-[-0.15em] mr-2" aria-hidden="true" /> {r.title}</h1>
        <div className="flex items-center gap-2">
          {canEdit && !showForm && <button ref={nouveauRef} onClick={() => { setForm({ ...EMPTY, entite: defaultEntite }); setEditId(null); setError(null); setShowForm(true) }} className="btn-primary text-sm">{r.newBtn}</button>}
        </div>
      </div>
      <p className="text-sm text-gray-500 dark:text-gray-400 mb-5">{r.subtitle}</p>
      {canEdit && <SectorSuggestionsPanel canCreateProcesses={canCreateProcesses} kinds={['RISK']} associer onImported={() => { void reload() }} />}
      {canEdit && <PropositionsRisquesTic peutVoir={peutVoirPropositionsTic} onValidee={() => { void reload() }} />}

      {info && <p role="status" className="mb-4 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-900 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-100">{info} <a href="/validations" className="underline">{t.doubleValidation.menu}</a></p>}
      {error && !showForm && <p role="alert" className="mb-4 text-sm text-red-600">{error}</p>}
      {canEdit && showForm && (
        <div {...formDialogProps} aria-label={editId ? r.editTitle : r.addTitle} className="card p-4 mb-5 space-y-3">
          <p className="text-sm font-semibold text-gray-700 dark:text-gray-200">{editId ? r.editTitle : r.addTitle}</p>
          {error && <p className="text-xs text-red-600">{error}</p>}
          <label htmlFor="registre-intitule" className={lbl}>{r.labelIntitule}
            <input id="registre-intitule" value={form.intitule} onChange={e => setForm(f => ({ ...f, intitule: e.target.value }))} placeholder={r.intitulePlaceholder} className={`${sel} w-full font-normal`} />
          </label>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <label htmlFor="registre-categorie" className={lbl}>{t.a11y.category}
              <select id="registre-categorie" value={form.taxonomieCode} onChange={e => setForm(f => ({ ...f, taxonomieCode: e.target.value }))} className={`${sel} font-normal`}>
                <option value="">{r.categoryNone}</option>
                {taxo.filter(n => n.actif !== false).map(n => <option key={n.code} value={n.code}>{taxonomieLabel(n, tr)}</option>)}
              </select>
            </label>
            <label htmlFor="registre-processus" className={lbl}>{t.a11y.process}
              <select id="registre-processus" value={form.processusId} onChange={e => setForm(f => ({ ...f, processusId: e.target.value }))} className={`${sel} font-normal`}>
                <option value="">{r.processNone}</option>
                {procs.map(p => <option key={p.id} value={p.id}>{p.nom}</option>)}
              </select>
            </label>
            <div className={lbl}>
              <label htmlFor="registre-entite">{t.a11y.entity}</label>
              <AutocompleteInput id="registre-entite" field="entite" value={form.entite} onChange={v => setForm(f => ({ ...f, entite: v }))} placeholder={r.entityPlaceholder} className={`${sel} font-normal`} />
            </div>
          </div>
          {/* Famille de risque TIC : axe distinct de la catégorie (lib/famille-risque-tic), facultatif. Les références
              réglementaires (texte inchangé) restent derrière l'infobulle (i) pour ne pas alourdir le formulaire (C2). */}
          <div className="flex flex-wrap items-center gap-2 text-xs text-gray-700 dark:text-gray-200">
            <label htmlFor="registre-famille-tic" className="font-medium">{r.familleTic.label}</label>
            <select id="registre-famille-tic" value={form.familleTic} onChange={e => setForm(f => ({ ...f, familleTic: e.target.value }))} className={`${sel} w-full max-w-full`}>
              <option value="">{r.familleTic.none}</option>
              {FAMILLES_RISQUE_TIC.map(c => <option key={c} value={c}>{r.familleTic.codes[c]}</option>)}
            </select>
            <button type="button" onClick={() => setInfoFamille(v => !v)} aria-expanded={infoFamille} aria-controls="registre-famille-tic-hint"
              aria-label={r.familleTic.infoBtn} title={r.familleTic.infoBtn}
              className="rounded-full p-0.5 text-gray-600 hover:text-gray-900 dark:text-gray-300 dark:hover:text-gray-100">
              <Info size={15} aria-hidden="true" />
            </button>
            {infoFamille && <p id="registre-famille-tic-hint" className="w-full text-[11px] text-gray-600 dark:text-gray-300">{r.familleTic.hint}</p>}
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-5 gap-3 items-end">
            {cote('registre-gi', form.gi, v => setForm(f => ({ ...f, gi: v })), graviteLevels, r.cotation.gi)}
            {cote('registre-vi', form.vi, v => setForm(f => ({ ...f, vi: v })), vraisLevels, r.cotation.vi)}
            {cote('registre-gr', form.gr, v => setForm(f => ({ ...f, gr: v })), graviteLevels, r.cotation.gr)}
            {cote('registre-vr', form.vr, v => setForm(f => ({ ...f, vr: v })), vraisLevels, r.cotation.vr)}
            <label htmlFor="registre-statut" className={lbl}>{r.colStatut}
              <select id="registre-statut" value={form.statut} onChange={e => setForm(f => ({ ...f, statut: e.target.value }))} className={`${sel} font-normal`}>
                {RISK_STATUTS.map(s => <option key={s} value={s}>{(r.statuts as Record<string, string>)[s] ?? s}</option>)}
              </select>
            </label>
          </div>
          <div className="flex gap-2">
            <button onClick={submit} disabled={busy} className="btn-primary text-sm disabled:opacity-50">{editId ? r.save : r.add}</button>
            <button onClick={fermerFormulaire} className="text-sm text-gray-500 hover:text-gray-700">{r.cancel}</button>
          </div>
        </div>
      )}

      <div className="mb-3">
        <input type="search" value={liste.recherche} onChange={e => liste.setRecherche(e.target.value)} placeholder={t.risques.searchPh} aria-label={t.risques.searchPh} className={`${sel} w-full sm:w-72`} />
      </div>
      {filtreNiveau && (
        <div className="mb-3 flex items-center gap-2 text-sm">
          <span className="px-2 py-0.5 rounded-full bg-ebios-100 text-ebios-800 dark:bg-ebios-500/15 dark:text-ebios-300 font-medium">
            {filtreNiveau === 'eleve' ? t.pilotage.eleves : filtreNiveau === 'moyen' ? t.pilotage.moyens : t.pilotage.faibles}
          </span>
          <button onClick={() => liste.definir({ niveau: null })} className="inline-flex items-center gap-1 text-gray-500 hover:text-gray-800 dark:hover:text-gray-200"><X size={14} /> {t.actions.clearFilters}</button>
        </div>
      )}
      <div className="card overflow-x-auto">
        <table className="w-full text-sm">
          <thead>
            <tr className="text-left text-xs uppercase text-gray-500 dark:text-gray-400 border-b border-gray-200 dark:border-gray-700">
              <ColumnMenu label={r.colIntitule} sortKey="intitule" sort={sort} onSortCycle={onSort} onSortDir={onSortDir} onSortClear={() => setSort(null)} className="px-4 py-3" />
              <ColumnMenu label={r.colCategory} sortKey="category" sort={sort} onSortCycle={onSort} onSortDir={onSortDir} onSortClear={() => setSort(null)} className="px-4 py-3"
                values={distinctRisk('category')} allowed={colFilters.category} onToggle={onColToggle} onOnly={onColOnly} onClearFilter={onColClear} />
              <ColumnMenu label={r.colProcess} sortKey="process" sort={sort} onSortCycle={onSort} onSortDir={onSortDir} onSortClear={() => setSort(null)} className="px-4 py-3"
                values={distinctRisk('process')} allowed={colFilters.process} onToggle={onColToggle} onOnly={onColOnly} onClearFilter={onColClear} />
              <ColumnMenu label={r.colInherent} sortKey="inherent" sort={sort} onSortCycle={onSort} onSortDir={onSortDir} onSortClear={() => setSort(null)} className="px-4 py-3" />
              <ColumnMenu label={r.colResidual} sortKey="residual" sort={sort} onSortCycle={onSort} onSortDir={onSortDir} onSortClear={() => setSort(null)} className="px-4 py-3" />
              <ColumnMenu label={r.colStatut} sortKey="statut" sort={sort} onSortCycle={onSort} onSortDir={onSortDir} onSortClear={() => setSort(null)} className="px-4 py-3"
                values={distinctRisk('statut')} allowed={colFilters.statut} onToggle={onColToggle} onOnly={onColOnly} onClearFilter={onColClear} />
              <ColumnMenu label={r.colActions} sortKey="actions" sort={sort} onSortCycle={onSort} onSortDir={onSortDir} onSortClear={() => setSort(null)} className="px-4 py-3" />
              {canEdit && <th className="px-4 py-3" />}
            </tr>
          </thead>
          <tbody>
            {loading ? <tr><td colSpan={8} className="px-4 py-6 text-gray-400">…</td></tr>
              : shown.length === 0 ? <tr><td colSpan={8} className="px-4 py-6 text-center text-gray-500 italic">{r.empty}</td></tr>
              : shown.map(x => (
                <Fragment key={x.id}>
                <tr className="border-b border-gray-100 dark:border-gray-800 hover:bg-gray-50 dark:hover:bg-gray-800/40">
                  <td className="px-4 py-3 font-medium text-gray-800 dark:text-gray-100">
                    {x.intitule}
                    {x.provenance !== 'MANUEL' && <span className="ml-1.5 text-[10px] px-1.5 py-0.5 rounded-sm bg-ebios-100 text-ebios-700">{x.provenance}</span>}
                    {x.entite && <span className="block text-xs text-gray-500">{x.entite}</span>}
                    <div className="mt-1 font-normal"><QualiteDonnee cibleType="RISK_ITEM" cibleId={x.id} statut={x.statutQualite} contestee={x.contestee} enValidation={x.validationEnAttente} blocageDemande={x.blocageDemande} peutDemander={canEdit} onChange={reload} /></div>
                  </td>
                  <td className="px-4 py-3 text-gray-500 dark:text-gray-400">{taxoLabel(x.taxonomieCode)}</td>
                  <td className="px-4 py-3 text-gray-500 dark:text-gray-400">{x.processusNom ?? '—'}</td>
                  <td className="px-4 py-3">{(() => { const hex = niveauHex(x.niveauInherent, scale.seuilsMatrice); return <span className="text-[11px] px-2 py-0.5 rounded-full font-medium" style={hex ? { backgroundColor: hex, color: readableTextColor(hex) } : undefined}>{x.niveauInherent ?? '—'}</span> })()}</td>
                  <td className="px-4 py-3">
                    {(() => { const hex = niveauHex(x.niveauResiduel, scale.seuilsMatrice); return <span className="text-[11px] px-2 py-0.5 rounded-full font-medium" style={hex ? { backgroundColor: hex, color: readableTextColor(hex) } : undefined}>{x.niveauResiduel ?? '—'}</span> })()}
                    {x.controleEfficacite && x.controleEfficacite.vraisemblanceSuggeree != null && x.controleEfficacite.evaluees > 0 && x.controleEfficacite.vraisemblanceSuggeree !== x.vraisemblanceResiduelle && (
                      <button
                        onClick={() => appliquerSuggestion(x, 'controles')}
                        title={r.calibration.hintControles
                          .replace('{n}', String(x.controleEfficacite.evaluees))
                          .replace('{t}', String(x.controleEfficacite.tauxConformite))
                          .replace('{v}', String(x.controleEfficacite.vraisemblanceSuggeree))}
                        className="block mt-1 text-[10px] text-ebios-600 hover:underline whitespace-nowrap"
                      >
                        {r.calibration.badgeControles.replace('{v}', String(x.controleEfficacite.vraisemblanceSuggeree))}
                      </button>
                    )}
                    {x.calibration && x.calibration.vraisemblanceSuggeree != null && x.calibration.vraisemblanceSuggeree !== x.vraisemblanceResiduelle && (
                      <button
                        onClick={() => appliquerSuggestion(x)}
                        title={r.calibration.hint
                          .replace('{n}', String(x.calibration.occurrences))
                          .replace('{v}', String(x.calibration.vraisemblanceSuggeree))}
                        className="block mt-1 text-[10px] text-ebios-600 hover:underline whitespace-nowrap"
                      >
                        {r.calibration.badge
                          .replace('{n}', String(x.calibration.occurrences))
                          .replace('{v}', String(x.calibration.vraisemblanceSuggeree))}
                      </button>
                    )}
                  </td>
                  <td className="px-4 py-3 text-xs text-gray-500 dark:text-gray-400">{(r.statuts as Record<string, string>)[x.statut] ?? x.statut}</td>
                  <td className="px-4 py-3">
                    <button onClick={() => setExpandedId(id => id === x.id ? null : x.id)} className="inline-flex items-center gap-1.5 text-xs">
                      <ProgressBadge s={x.actionsSummary} labels={r.plan} />
                      <span className="text-gray-500">{expandedId === x.id ? '▾' : '▸'}</span>
                    </button>
                  </td>
                  {canEdit && <td className="px-4 py-3 whitespace-nowrap text-right">
                    <button onClick={() => startEdit(x)} className="text-xs text-ebios-600 hover:underline mr-2">{r.edit}</button>
                    <button onClick={() => remove(x.id)} className="text-xs text-red-700 hover:underline">{r.delete}</button>
                  </td>}
                </tr>
                {expandedId === x.id && (
                  <tr className="bg-gray-50/60 dark:bg-gray-800/30">
                    <td colSpan={canEdit ? 8 : 7} className="px-4 py-4">
                      <RiskActionsPanel riskId={x.id} canEdit={canEdit} onChange={reload} />
                      <RiskTiersPanel riskId={x.id} />
                    </td>
                  </tr>
                )}
                </Fragment>
              ))}
          </tbody>
        </table>
      </div>
      <Pagination pagination={liste.pagination} onPage={page => liste.definir({ page })} onTaille={taille => liste.definir({ taille })} />
    </div>
  )
}

// Pastille de synthèse du plan d'action : taux d'avancement + alerte de retard.
function ProgressBadge({ s, labels }: { s: ActionsSummary; labels: Record<string, string> }) {
  if (s.total === 0) return <span className="text-[11px] px-2 py-0.5 rounded-full bg-gray-100 text-gray-600 dark:bg-gray-700">{labels.none}</span>
  const cls = s.enRetard > 0 ? 'bg-red-100 text-red-800 dark:bg-red-500/20 dark:text-red-300'
    : s.tauxAvancement === 100 ? 'bg-green-100 text-green-800 dark:bg-green-500/15 dark:text-green-300'
    : 'bg-amber-100 text-amber-800 dark:bg-amber-500/15 dark:text-amber-300'
  return (
    <span className={`text-[11px] px-2 py-0.5 rounded-full font-medium ${cls}`}>
      {s.tauxAvancement}% · {s.faits}/{s.total}
      {s.enRetard > 0 && <span className="ml-1"><AlertTriangle size={15} className="inline align-[-0.15em] mr-1 text-amber-600" aria-hidden="true" /> {s.enRetard}</span>}
    </span>
  )
}
