'use client'

// ─── Registre des dérogations (vue transverse) ────────────────────────────────
//
// Registre org-wide des dérogations : filtres par état/statut et actions de
// workflow inline (avis RSSI, double regard, validation, clôture, révocation),
// mêmes gardes RBAC que DerogationsPanel (lib/derogation). Cf. page /derogations.

import { X, ChevronDown, Check, Ban, Pencil, Undo2 } from 'lucide-react'
import { useEffect, useMemo, useState, type ReactNode } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useTranslation } from '@/lib/i18n/context'
import { useModalA11y } from '@/lib/use-modal-a11y'
import { apiErrorMessage } from '@/lib/api-error'
import { formatDate } from '@/lib/format'
import EnTetePage from '@/components/ui/EnTetePage'
import AutocompleteInput from '@/components/AutocompleteInput'
import ExampleChips from '@/components/ExampleChips'
import { isAdminRole, type UserRole } from '@/lib/permissions'
import Pagination from '@/components/Pagination'
import { useListePaginee } from '@/lib/use-liste-paginee'
import type { MetaPagination } from '@/lib/pagination'
import {
  FILTRE_REGISTRE_DEFAUT, ajusterCompteurs, etatLigne, filtreApresCreation, lireFiltreRegistre,
  type CompteursRegistre, type FiltreRegistre, type RegistreRow,
} from '@/lib/derogations-registre'
import {
  joursAvantExpiration,
  canAvisRssiDerogation, canDoubleRegardDerogation, canValiderDerogation, canCloturerDerogation, canRevoquerDerogation, canModifierDerogation, canRetirerDerogation,
  type DerogationEtat, type DerogationStatut,
} from '@/lib/derogation'
import Illustration from '@/components/ui/Illustration'

export type { RegistreRow } from '@/lib/derogations-registre'

interface DerogDetail {
  id: string; statut: string; portee: string; referentiel: string | null; ref: string | null; intitule: string
  motif: string; mesuresCompensatoires: string; dateDebut: string | null; dateFin: string | null
  demandeurId: string; avisRssiPar: string | null; avisRssiLe: string | null
  avisRssiFavorable: boolean | null; avisRssiCommentaire: string | null; avisRssiReserves?: string | null
  retireeLe?: string | null; retraitMotif?: string | null
  valideePar: string | null; valideeLe: string | null; rejetMotif: string | null; clotureCommentaire: string | null
  createdAt: string
}

const BADGE: Record<DerogationEtat, string> = {
  DEMANDEE: 'bg-amber-100 text-amber-800 dark:bg-amber-500/15 dark:text-amber-300',
  DOUBLE_REGARD: 'bg-orange-100 text-orange-800 dark:bg-orange-500/15 dark:text-orange-300',
  VALIDATION_METIER: 'bg-blue-100 text-blue-800 dark:bg-blue-500/15 dark:text-blue-300',
  ACTIVE: 'bg-green-100 text-green-800 dark:bg-green-500/15 dark:text-green-300',
  EXPIRE_BIENTOT: 'bg-amber-100 text-amber-800 dark:bg-amber-500/20 dark:text-amber-200',
  EXPIREE: 'bg-red-100 text-red-800 dark:bg-red-500/20 dark:text-red-300',
  REJETEE: 'bg-gray-200 text-gray-700 dark:bg-gray-600/40 dark:text-gray-300',
  CLOTUREE: 'bg-slate-200 text-slate-700 dark:bg-slate-600/40 dark:text-slate-200',
  REVOQUEE: 'bg-gray-200 text-gray-700 dark:bg-gray-600/40 dark:text-gray-300',
  RETIREE: 'bg-gray-200 text-gray-700 dark:bg-gray-600/40 dark:text-gray-300',
}

// Cellule du tableau : bloc sous 768 px (carte), cellule au-delà ; l'intitulé de colonne n'est écrit que dans la carte.
const cellule = 'block px-4 py-1 md:table-cell md:py-3 md:align-top'
const intituleMobile = (texte: string) => <span className="mr-1 text-gray-600 md:hidden">{texte} :</span>

/** Réponse paginée du registre (GET /api/derogations?page=…). */
interface RegistrePage { rows: RegistreRow[]; pagination?: MetaPagination; synthese?: { total: number; compteurs: CompteursRegistre } }
// Paramètres par défaut (stables) de la liste paginée.
const DEFAUTS_LISTE = { filtre: FILTRE_REGISTRE_DEFAUT }

export default function DerogationsRegistre({ locale, canCreate = false, dureeDefaut = 180, dureeMax = 365, userId = '', userRole = 'ANALYSTE', secondeLigneActive = true, petiteStructure = false, indicateurs }: { locale: string; /** Indicateurs de suivi, affichés sous le titre de la page. */ indicateurs?: ReactNode; canCreate?: boolean; dureeDefaut?: number; dureeMax?: number; userId?: string; userRole?: UserRole; secondeLigneActive?: boolean; petiteStructure?: boolean }) {
  const { t } = useTranslation()
  const d = t.derogations
  const router = useRouter()
  // Registre paginé côté serveur (lot V1) : filtre, recherche, tri et page dans l'URL.
  const liste = useListePaginee<RegistrePage>('/api/derogations', DEFAUTS_LISTE)
  const filtre: FiltreRegistre = lireFiltreRegistre(liste.param('filtre'))
  const [creating, setCreating] = useState(false)
  // Boîte de création : focus piégé, Échap = fermer (comme « × » et le voile), focus rendu au bouton (audit UX B2).
  const { dialogProps: creationDialogProps } = useModalA11y({ onClose: () => setCreating(false), active: creating && canCreate })
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  // Vue détail / actions de workflow.
  const [openId, setOpenId] = useState<string | null>(null)
  const [detail, setDetail] = useState<DerogDetail | null>(null)
  const [detailLoading, setDetailLoading] = useState(false)
  const [actionBusy, setActionBusy] = useState(false)
  const [actionComment, setActionComment] = useState('')
  const [actionError, setActionError] = useState<string | null>(null)
  // Modification de la demande par son demandeur (avant tout avis RSSI).
  const [editForm, setEditForm] = useState<{ intitule: string; motif: string; mesures: string } | null>(null)
  // Mise à jour EN PLACE après une action (plus de rechargement complet qui refermait
  // les lignes ouvertes) : copie locale des lignes + message de confirmation.
  const [localRows, setLocalRows] = useState<RegistreRow[]>([])
  const [compteurs, setCompteurs] = useState<CompteursRegistre | null>(null)
  // Nouvelle page reçue du serveur → copie locale (ajustement d'état pendant le rendu, sans effet).
  const [pageVue, setPageVue] = useState<RegistrePage | null>(null)
  if (liste.data && liste.data !== pageVue) {
    setPageVue(liste.data); setLocalRows(liste.data.rows ?? []); setCompteurs(liste.data.synthese?.compteurs ?? null)
  }
  const [actionOk, setActionOk] = useState<string | null>(null)

  const sessionUser = useMemo(() => ({ id: userId, role: userRole }), [userId, userRole])

  async function toggleRow(id: string) {
    setActionError(null); setActionComment(''); setEditForm(null); setActionOk(null)
    if (openId === id) { setOpenId(null); setDetail(null); return }
    setOpenId(id); setDetail(null); setDetailLoading(true)
    try {
      const r = await fetch(`/api/derogations/${id}`)
      setDetail(r.ok ? await r.json() : null)
    } catch { setDetail(null) } finally { setDetailLoading(false) }
  }

  async function doAction(action: string, extra: Record<string, unknown> = {}) {
    if (!openId) return
    setActionBusy(true); setActionError(null)
    const res = await fetch(`/api/derogations/${openId}`, {
      method: 'PATCH', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action, ...extra }),
    })
    setActionBusy(false)
    if (!res.ok) { const j = await res.json().catch(() => ({})); setActionError(apiErrorMessage(j.error, t, 'Erreur')); return }
    const updated = await res.json().catch(() => null) as { statut?: string; intitule?: string; dateFin?: string | null } | null
    const id = openId
    if (updated) {
      const avant = localRows.find(r => r.id === id)
      const apres = avant && { ...avant, statut: updated.statut ?? avant.statut, intitule: updated.intitule ?? avant.intitule, dateFin: updated.dateFin ?? null }
      if (avant && apres) {
        setLocalRows(prev => prev.map(r => r.id === id ? apres : r))
        // Compteurs des filtres ajustés en place (calculés par le serveur sur tout le registre).
        setCompteurs(c => (c ? ajusterCompteurs(c, avant, apres) : c))
      }
    }
    setActionComment(''); setEditForm(null)
    // La ligne reste ouverte : on recharge seulement son détail pour montrer le résultat.
    try {
      const r = await fetch(`/api/derogations/${id}`)
      const fresh = r?.ok ? await r.json() : null
      if (fresh) setDetail(fresh)
    } catch { /* le statut local est déjà à jour */ }
    setActionOk(d.detail.actionSaved)
  }
  const [form, setForm] = useState({ referentiel: '', ref: '', intitule: '', motif: '', mesures: '', dureeJours: '' })
  const [refs, setRefs] = useState<{ code: string; nom: string }[]>([])
  const [exigences, setExigences] = useState<{ ref: string; nom: string }[]>([])

  // Référentiels de l'org (pour choisir une mesure de référentiel existant).
  useEffect(() => {
    if (!creating) return
    fetch('/api/referentiels').then(r => r.ok ? r.json() : null).then(dd => {
      // Ne proposer que les référentiels ACTIFS (les désactivés pour l'org sont exclus).
      if (Array.isArray(dd?.referentiels)) setRefs(dd.referentiels.filter((x: { actif?: boolean }) => x.actif !== false).map((x: { code: string; nom: string }) => ({ code: x.code, nom: x.nom })))
    }).catch(() => { /* repli texte libre */ })
  }, [creating])

  // À l'ouverture, pré-remplir la durée avec la valeur par défaut de l'org.
  useEffect(() => { if (creating) setForm(f => (f.dureeJours ? f : { ...f, dureeJours: String(dureeDefaut) })) }, [creating, dureeDefaut])
  // Date de fin calculée = aujourd'hui + durée (jours).
  const dureeSaisie = Number(form.dureeJours || dureeDefaut)
  const dateFinCalc = dureeSaisie > 0 ? formatDate(new Date(Date.now() + dureeSaisie * 86400000).toISOString(), locale) : null

  useEffect(() => {
    if (!form.referentiel || !refs.some(r => r.code === form.referentiel)) { setExigences([]); return }
    fetch(`/api/referentiels/exigences?code=${encodeURIComponent(form.referentiel)}`).then(r => r.ok ? r.json() : null).then(dd => {
      if (Array.isArray(dd?.exigences)) setExigences(dd.exigences.map((e: { ref: string; nom: string }) => ({ ref: e.ref, nom: e.nom })))
    }).catch(() => setExigences([]))
  }, [form.referentiel, refs])

  async function submitCreate() {
    setBusy(true); setError(null)
    const res = await fetch('/api/derogations', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ portee: 'CONTROLE', referentiel: form.referentiel, ref: form.ref, intitule: form.intitule, motif: form.motif, mesuresCompensatoires: form.mesures, dureeJours: form.dureeJours ? Number(form.dureeJours) : undefined }),
    })
    const data = await res.json().catch(() => ({}))
    setBusy(false)
    if (!res.ok) { setError((d.errors as Record<string, string>)[data.error] ?? apiErrorMessage(data.error, t, 'Erreur')); return }
    setCreating(false); setForm({ referentiel: '', ref: '', intitule: '', motif: '', mesures: '', dureeJours: '' })
    // La demande envoyée doit être visible : bascule sur l'onglet qui la contient (« En revue »), KO-R9-7.
    const cible = filtreApresCreation(filtre, { statut: typeof data.statut === 'string' ? data.statut : '', dateFin: data.dateFin ?? null })
    if (cible !== filtre) { setOpenId(null); setDetail(null); liste.definir({ filtre: cible }) }
    liste.recharger()
    router.refresh()
  }

  // Lignes de la page (filtrées par le serveur). La ligne ouverte reste affichée même si l'action la
  // fait sortir du filtre courant : elle n'est retirée qu'au prochain chargement de la page.
  const filtered = useMemo(() => localRows.map(r => ({
    ...r,
    etat: etatLigne(r) as DerogationEtat,
    jours: joursAvantExpiration(r.dateFin),
  })), [localRows])
  const count = (f: FiltreRegistre) => compteurs?.[f] ?? 0
  const tri = liste.param('tri')
  const ordre = liste.param('ordre') === 'desc' ? 'desc' : 'asc'
  const trierPar = (cle: string) => liste.definir({ tri: cle, ordre: tri === cle && ordre === 'asc' ? 'desc' : 'asc' })
  const sens = (cle: string): 'ascending' | 'descending' | undefined => (tri === cle ? (ordre === 'asc' ? 'ascending' : 'descending') : undefined)
  const enTete = (cle: string, label: string) => (
    <th role="columnheader" className="px-4 py-2 font-medium md:py-3" aria-sort={sens(cle)}>
      <button type="button" onClick={() => trierPar(cle)} className="min-h-6 font-medium hover:text-gray-900 pointer-coarse:min-h-11">
        {label}{tri === cle ? (ordre === 'asc' ? ' ▲' : ' ▼') : ''}
      </button>
    </th>
  )

  const filtres: { key: FiltreRegistre; label: string }[] = [
    { key: 'EN_COURS_EXP', label: `${d.filterCurrentExpired} (${count('EN_COURS_EXP')})` },
    { key: 'EN_COURS', label: `${d.filterCurrent} (${count('EN_COURS')})` },
    { key: 'EXPIREES', label: `${d.filterExpired} (${count('EXPIREES')})` },
    { key: 'EN_REVUE', label: `${d.filterReview} (${count('EN_REVUE')})` },
    { key: 'CLOTUREES', label: `${d.filterClosed} (${count('CLOTUREES')})` },
  ]

  return (
    <div>
      <EnTetePage titre={d.title} sousTitre={d.subtitle} actions={canCreate && (
        <button onClick={() => setCreating(v => !v)} className="btn-primary text-sm">
          {creating ? d.cancel : `+ ${d.newBtn}`}
        </button>
      )} />
      {indicateurs}

      {error && !creating && <div role="alert" className="mb-3 p-2 rounded-sm bg-red-50 border border-red-200 text-sm text-red-700 dark:bg-red-500/10 dark:text-red-300">{error}</div>}

      {/* Création d'une dérogation autonome (niveau organisation) — MODALE, ne pousse plus le tableau. */}
      {creating && canCreate && (
        <div className="fixed inset-0 z-40 flex items-start justify-center overflow-y-auto bg-black/40 p-4 sm:p-8" {...creationDialogProps} aria-label={d.newBtn} onClick={() => setCreating(false)}>
          <div className="card p-5 space-y-4 w-full max-w-2xl mt-8" onClick={e => e.stopPropagation()}>
            <div className="flex items-start justify-between gap-3">
              <h2 className="text-xl font-semibold text-gray-900">{d.newBtn}</h2>
              <button onClick={() => setCreating(false)} className="inline-flex size-9 shrink-0 items-center justify-center rounded-lg text-gray-700 hover:bg-gray-100 pointer-coarse:size-11" aria-label={d.cancel}><X size={18} /></button>
            </div>
            <p className="text-sm text-gray-600">{d.orgLevelHint}</p>
            {error && <div role="alert" className="p-2 rounded-sm bg-red-50 border border-red-200 text-sm text-red-700 dark:bg-red-500/10 dark:text-red-300">{error}</div>}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <label className="block min-w-0 text-sm text-gray-600">
                <span className="block mb-1 font-medium">{d.referentiel}</span>
                {refs.length > 0 ? (
                  <select value={form.referentiel} onChange={e => setForm(f => ({ ...f, referentiel: e.target.value, ref: '' }))} className="w-full min-w-0 px-2 py-1 rounded-sm border border-gray-300 dark:bg-gray-900 dark:border-gray-600 text-sm">
                    <option value="">{d.referentiel}…</option>
                    {refs.map(r => <option key={r.code} value={r.code}>{r.nom}</option>)}
                  </select>
                ) : (
                  <input value={form.referentiel} onChange={e => setForm(f => ({ ...f, referentiel: e.target.value }))} placeholder={d.referentiel} className="w-full min-w-0 px-2 py-1 rounded-sm border border-gray-300 dark:bg-gray-900 dark:border-gray-600 text-sm" />
                )}
              </label>
              <label className="block min-w-0 text-sm text-gray-600">
                <span className="block mb-1 font-medium">{d.controle}</span>
                {exigences.length > 0 ? (
                  <select value={form.ref}
                    onChange={e => { const ex = exigences.find(x => x.ref === e.target.value); setForm(f => ({ ...f, ref: e.target.value, intitule: f.intitule || (ex ? `[${ex.ref}] ${ex.nom}` : f.intitule) })) }}
                    className="w-full min-w-0 px-2 py-1 rounded-sm border border-gray-300 dark:bg-gray-900 dark:border-gray-600 text-sm">
                    <option value="">{d.controle}…</option>
                    {exigences.map(ex => <option key={ex.ref} value={ex.ref}>[{ex.ref}] {ex.nom}</option>)}
                  </select>
                ) : (
                  <input value={form.ref} onChange={e => setForm(f => ({ ...f, ref: e.target.value }))} placeholder={d.controle} className="w-full min-w-0 px-2 py-1 rounded-sm border border-gray-300 dark:bg-gray-900 dark:border-gray-600 text-sm" />
                )}
              </label>
            </div>
            <label className="block text-sm text-gray-600">
              <span className="block mb-1 font-medium">{d.intitule}</span>
              <AutocompleteInput field="mesure" lang={locale} value={form.intitule} onChange={v => setForm(f => ({ ...f, intitule: v }))}
                placeholder={d.intitulePlaceholder} className="w-full px-2 py-1 rounded-sm border border-gray-300 dark:bg-gray-900 dark:border-gray-600 text-sm" />
            </label>
            <ExampleChips items={d.examples.map((e, i) => ({ id: String(i), label: e.label }))}
              onPick={id => { const e = d.examples[Number(id)]; if (e) setForm(f => ({ ...f, motif: e.motif, mesures: e.mesures })) }} />
            <label className="block text-sm text-gray-600">
              <span className="block mb-1 font-medium">{d.motif}</span>
              <textarea value={form.motif} onChange={e => setForm(f => ({ ...f, motif: e.target.value }))} placeholder={d.motifPlaceholder} rows={2} className="w-full px-2 py-1 rounded-sm border border-gray-300 dark:bg-gray-900 dark:border-gray-600 text-sm" />
            </label>
            <label className="block text-sm text-gray-600">
              <span className="block mb-1 font-medium">{d.mesuresCompensatoires}</span>
              <textarea value={form.mesures} onChange={e => setForm(f => ({ ...f, mesures: e.target.value }))} placeholder={d.mesuresPlaceholder} rows={2} className="w-full px-2 py-1 rounded-sm border border-gray-300 dark:bg-gray-900 dark:border-gray-600 text-sm" />
            </label>
            <div className="flex items-center gap-2 flex-wrap text-sm text-gray-600">
              <span className="font-medium">{d.dureeLabel}</span>
              <input type="number" min={1} max={dureeMax} value={form.dureeJours}
                onChange={e => setForm(f => ({ ...f, dureeJours: e.target.value }))}
                placeholder={String(dureeDefaut)} className="w-24 px-2 py-1 rounded-sm border border-gray-300 dark:bg-gray-900 dark:border-gray-600 text-sm" />
              <span className="text-gray-600">{d.dureeMaxHint?.replace('{max}', String(dureeMax))}</span>
              {dateFinCalc && <span className="ml-1">→ {d.dateFinLabel} : <strong className="text-gray-800 dark:text-gray-100">{dateFinCalc}</strong></span>}
            </div>
            <div className="flex gap-2 pt-1">
              <button onClick={submitCreate} disabled={busy} className="btn-primary text-sm disabled:opacity-50">{d.submit}</button>
              <button onClick={() => setCreating(false)} className="btn-secondary text-sm">{d.cancel}</button>
            </div>
          </div>
        </div>
      )}

      <div className="flex flex-wrap gap-2 mb-4 items-center">
        {filtres.map(f => (
          <button key={f.key} onClick={() => { setOpenId(null); setDetail(null); liste.definir({ filtre: f.key }) }} aria-pressed={filtre === f.key}
            className={`min-h-9 text-sm px-3 py-1 rounded-full pointer-coarse:min-h-11 font-medium transition-colors ${filtre === f.key ? 'bg-ebios-600 text-white' : 'bg-white text-gray-700 border border-gray-300'}`}>
            {f.label}
          </button>
        ))}
        <input value={liste.recherche} onChange={e => liste.setRecherche(e.target.value)} placeholder={t.search} aria-label={t.search}
          className="min-h-9 w-full px-3 py-1 rounded-lg sm:ml-auto sm:w-64 pointer-coarse:min-h-11 border border-gray-300 dark:bg-gray-900 dark:border-gray-600 text-sm" />
      </div>

      <div className="card md:overflow-x-auto">
        {/* Sous 768 px, chaque ligne devient une carte ; les tris restent au-dessus. */}
        <table role="table" className="block w-full text-sm md:table">
          <thead role="rowgroup" className="block md:table-header-group">
            <tr role="row" className="flex flex-wrap border-b border-gray-200 text-left text-gray-600 md:table-row">
              {enTete('intitule', d.intitule)}
              {enTete('analyse', d.colAnalyse)}
              <th role="columnheader" className="hidden px-4 py-3 font-medium md:table-cell">{d.portee}</th>
              {enTete('etat', d.colEtat)}
              {enTete('echeance', d.colEcheance)}
            </tr>
          </thead>
          <tbody role="rowgroup" className="block md:table-row-group">
            {liste.loading && !liste.data ? (
              <tr><td colSpan={5} className="px-4 py-6 text-gray-600">{t.loading}</td></tr>
            ) : filtered.length === 0 ? (
              <tr><td colSpan={5} className="px-4 py-6 text-center text-gray-600"><Illustration id={liste.filtree ? 'V12' : 'V5'} />{d.registreVide}</td></tr>
            ) : filtered.flatMap(r => [
              <tr key={r.id} role="row" onClick={() => toggleRow(r.id)}
                className="block cursor-pointer border-b border-gray-200 py-3 hover:bg-gray-50 md:table-row md:py-0">
                <td role="cell" className={`${cellule} font-medium text-gray-900`}>
                  <button type="button" aria-expanded={openId === r.id} onClick={e => { e.stopPropagation(); void toggleRow(r.id) }} className="inline-flex min-h-6 items-start gap-1.5 text-left text-base pointer-coarse:min-h-11">
                    <ChevronDown size={16} aria-hidden="true" className={`mt-1 shrink-0 text-gray-600 transition-transform ${openId === r.id ? 'rotate-180' : ''}`} />
                    {r.intitule}
                  </button>
                </td>
                <td role="cell" className={cellule} onClick={e => e.stopPropagation()}>
                  {intituleMobile(d.colAnalyse)}{r.analyseId && r.analyseLisible === false
                    // Valideur sans lecture de l'analyse (EN_COURS, règle n° 63) : nom seul, lecture minimale (C-1).
                    ? <span className="text-gray-600" title={d.analyseNonLisible}>{r.analyseNom}</span>
                    : r.analyseId
                    ? <Link href={`/analyses/${r.analyseId}`} className="text-ebios-600 dark:text-ebios-300 hover:underline">{r.analyseNom}</Link>
                    : <span className="text-gray-600 italic">{d.orgLevel}</span>}
                </td>
                <td role="cell" className={`${cellule} text-gray-600`}>
                  {intituleMobile(d.portee)}{(d.portees as Record<string, string>)[r.portee] ?? r.portee}
                  {r.referentiel && <span className="block text-sm">{r.referentiel}{r.ref && ` · ${r.ref}`}</span>}
                </td>
                <td role="cell" className={cellule}>
                  {intituleMobile(d.colEtat)}<span className={`inline-block text-sm px-2 py-0.5 rounded-full font-medium whitespace-nowrap ${BADGE[r.etat]}`}>
                    {(d.statuts as Record<string, string>)[r.etat] ?? r.etat}
                  </span>
                </td>
                <td role="cell" className={`${cellule} text-gray-600 md:whitespace-nowrap`}>
                  {intituleMobile(d.colEcheance)}{r.dateFin ? (
                    <>
                      {formatDate(r.dateFin, locale)}
                      {r.etat === 'EXPIRE_BIENTOT' && <span className="block text-sm font-medium text-amber-700">{d.expiresIn.replace('{n}', String(r.jours))}</span>}
                      {r.etat === 'EXPIREE' && <span className="block text-sm font-medium text-red-700">{d.expiredSince.replace('{n}', String(-r.jours))}</span>}
                    </>
                  ) : '—'}
                </td>
              </tr>,
              openId === r.id && (
                <tr key={r.id + '-detail'} role="row" className="block border-b border-gray-200 bg-gray-50 md:table-row">
                  <td role="cell" colSpan={5} className="block px-4 py-4 md:table-cell">
                    {detailLoading ? <p className="text-sm text-gray-600">{t.loading}</p> : !detail ? <p className="text-sm text-gray-600">{d.detail.loadError}</p> : (
                      <div className="space-y-3 max-w-4xl">
                        <div className="grid sm:grid-cols-2 gap-3 text-sm">
                          <div>
                            <div className="text-sm font-semibold text-gray-600 mb-0.5">{d.detail.motif}</div>
                            <p className="text-gray-800 dark:text-gray-100 whitespace-pre-wrap">{detail.motif || '—'}</p>
                          </div>
                          <div>
                            <div className="text-sm font-semibold text-gray-600 mb-0.5">{d.detail.mesures}</div>
                            <p className="text-gray-800 dark:text-gray-100 whitespace-pre-wrap">{detail.mesuresCompensatoires || '—'}</p>
                          </div>
                        </div>
                        <div className="flex flex-wrap gap-x-6 gap-y-1 text-sm text-gray-600">
                          <span>{d.detail.demandeLe} {formatDate(detail.createdAt, locale)}</span>
                          {detail.dateDebut && <span>{d.detail.debut} {formatDate(detail.dateDebut, locale)}</span>}
                          {detail.dateFin && <span>{d.detail.fin} {formatDate(detail.dateFin, locale)}</span>}
                        </div>
                        {detail.avisRssiPar && (
                          <div className={`text-sm rounded-lg border px-3 py-2 ${detail.avisRssiReserves ? 'border-amber-200 bg-amber-50 text-amber-900 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-200' : detail.avisRssiFavorable ? 'border-green-200 bg-green-50 text-green-800 dark:border-green-500/30 dark:bg-green-500/10 dark:text-green-300' : 'border-red-200 bg-red-50 text-red-800 dark:border-red-500/30 dark:bg-red-500/10 dark:text-red-300'}`}>
                            <span className="font-semibold">{detail.avisRssiReserves ? d.detail.avisFavorableReserves : detail.avisRssiFavorable ? d.detail.avisFavorable : d.detail.avisDefavorable}</span>
                            {detail.avisRssiCommentaire && <span> — {detail.avisRssiCommentaire}</span>}
                            {detail.avisRssiReserves && <p className="mt-1 whitespace-pre-wrap"><span className="font-semibold">{d.detail.reserves} :</span> {detail.avisRssiReserves}</p>}
                          </div>
                        )}
                        {detail.retireeLe && <p className="text-sm text-gray-600">{d.detail.retireeLe} {formatDate(detail.retireeLe, locale)}{detail.retraitMotif && ` — ${detail.retraitMotif}`}</p>}
                        {detail.rejetMotif && <p className="text-sm text-red-700 dark:text-red-300">{d.detail.motifRejet} {detail.rejetMotif}</p>}

                        {actionOk && <p role="status" className="text-sm font-medium text-green-700 dark:text-green-300">{actionOk}</p>}
                        {(() => {
                          const rbac = { statut: detail.statut as DerogationStatut, demandeurId: detail.demandeurId, avisRssiPar: detail.avisRssiPar }
                          const st = detail.statut
                          const peutEditer = detail.demandeurId === userId || isAdminRole(userRole)
                          const avis = st === 'DEMANDEE' && canAvisRssiDerogation(sessionUser, rbac, { petiteStructure })
                          const dbl = st === 'DOUBLE_REGARD' && canDoubleRegardDerogation(sessionUser, rbac, { petiteStructure })
                          const valid = st === 'VALIDATION_METIER' && canValiderDerogation(sessionUser, rbac, { secondeLigneActive })
                          const cloture = st === 'ACTIVE' && canCloturerDerogation(sessionUser, rbac, peutEditer)
                          const revoque = st === 'ACTIVE' && canRevoquerDerogation(sessionUser, rbac)
                          const modifier = canModifierDerogation(sessionUser, rbac)
                          const retirer = canRetirerDerogation(sessionUser, rbac)
                          const needsComment = avis || dbl || valid || revoque || retirer
                          const hasActions = avis || dbl || valid || cloture || revoque || modifier || retirer
                          if (!hasActions) return <p className="text-sm text-gray-600 italic">{d.detail.aucuneAction}</p>
                          return (
                            <div className="space-y-2 pt-1 border-t border-gray-200 dark:border-gray-700">
                              {actionError && <p role="alert" className="text-sm text-red-700">{actionError}</p>}
                              {(modifier || retirer) && !editForm && (
                                <div className="flex flex-wrap items-center gap-2 rounded-lg border border-ebios-200 bg-ebios-50/60 px-3 py-2 dark:border-ebios-900/50 dark:bg-ebios-900/10">
                                  <span className="text-sm font-medium text-ebios-800 dark:text-ebios-200">{d.detail.votreDemande}</span>
                                  {modifier && <button disabled={actionBusy} onClick={() => setEditForm({ intitule: detail.intitule, motif: detail.motif, mesures: detail.mesuresCompensatoires })} className="btn-secondary text-sm inline-flex items-center gap-1.5 disabled:opacity-50"><Pencil size={13} aria-hidden="true" />{d.detail.modifierBtn}</button>}
                                  {retirer && <button disabled={actionBusy} onClick={() => { if (window.confirm(d.detail.retraitConfirm)) doAction('RETIRER', { commentaire: actionComment || undefined }) }} className="min-h-9 text-sm px-3 py-1.5 rounded-lg pointer-coarse:min-h-11 border border-amber-300 bg-white text-amber-800 hover:bg-amber-50 dark:bg-gray-900 inline-flex items-center gap-1.5 disabled:opacity-50"><Undo2 size={13} aria-hidden="true" />{d.detail.retirerBtn}</button>}
                                </div>
                              )}
                              {needsComment && (
                                <textarea aria-label={d.detail.commentairePlaceholder} value={actionComment} onChange={e => setActionComment(e.target.value)} rows={2}
                                  placeholder={d.detail.commentairePlaceholder}
                                  className="w-full text-sm px-3 py-2 rounded-lg border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-900 text-gray-800 dark:text-gray-100" />
                              )}
                              <div className="flex flex-wrap gap-2">
                                {avis && <>
                                  <button disabled={actionBusy} onClick={() => doAction('AVIS_RSSI', { favorable: true })} className="btn-primary text-sm inline-flex items-center gap-1.5 disabled:opacity-50"><Check size={13} aria-hidden="true" /> {d.detail.avisFavorableBtn}</button>
                                  <button disabled={actionBusy || !actionComment.trim()} title={d.detail.reservesHint} onClick={() => doAction('AVIS_RSSI', { favorable: true, reserves: actionComment })} className="min-h-9 text-sm px-3 py-1.5 rounded-lg pointer-coarse:min-h-11 border border-amber-300 text-amber-800 hover:bg-amber-50 disabled:opacity-50 inline-flex items-center gap-1.5"><Check size={13} aria-hidden="true" /> {d.detail.avisReservesBtn}</button>
                                  <button disabled={actionBusy || !actionComment.trim()} onClick={() => doAction('AVIS_RSSI', { favorable: false, commentaire: actionComment })} className="min-h-9 text-sm px-3 py-1.5 rounded-lg pointer-coarse:min-h-11 border border-red-300 text-red-700 hover:bg-red-50 disabled:opacity-50 inline-flex items-center gap-1.5"><Ban size={13} aria-hidden="true" /> {d.detail.avisDefavorableBtn}</button>
                                </>}
                                {dbl && <>
                                  <button disabled={actionBusy} onClick={() => doAction('DOUBLE_REGARD', { favorable: true })} className="btn-primary text-sm inline-flex items-center gap-1.5 disabled:opacity-50"><Check size={13} aria-hidden="true" /> {d.detail.validerBtn}</button>
                                  <button disabled={actionBusy || !actionComment.trim()} onClick={() => doAction('DOUBLE_REGARD', { favorable: false, commentaire: actionComment })} className="min-h-9 text-sm px-3 py-1.5 rounded-lg pointer-coarse:min-h-11 border border-red-300 text-red-700 hover:bg-red-50 disabled:opacity-50 inline-flex items-center gap-1.5"><Ban size={13} aria-hidden="true" /> {d.detail.rejeterBtn}</button>
                                </>}
                                {valid && <>
                                  <button disabled={actionBusy} onClick={() => doAction('VALIDER')} className="btn-primary text-sm inline-flex items-center gap-1.5 disabled:opacity-50"><Check size={13} aria-hidden="true" /> {d.detail.validerBtn}</button>
                                  <button disabled={actionBusy || !actionComment.trim()} onClick={() => doAction('REJETER', { commentaire: actionComment })} className="min-h-9 text-sm px-3 py-1.5 rounded-lg pointer-coarse:min-h-11 border border-red-300 text-red-700 hover:bg-red-50 disabled:opacity-50 inline-flex items-center gap-1.5"><Ban size={13} aria-hidden="true" /> {d.detail.rejeterBtn}</button>
                                </>}
                                {cloture && <button disabled={actionBusy} onClick={() => doAction('CLOTURER', { commentaire: actionComment || undefined })} className="min-h-9 text-sm px-3 py-1.5 rounded-lg pointer-coarse:min-h-11 border border-gray-300 dark:border-gray-600 text-gray-700 dark:text-gray-200 hover:bg-gray-100 dark:hover:bg-gray-800 disabled:opacity-50">{d.detail.cloturerBtn}</button>}
                                {revoque && <button disabled={actionBusy || !actionComment.trim()} onClick={() => doAction('REVOQUER', { commentaire: actionComment })} className="min-h-9 text-sm px-3 py-1.5 rounded-lg pointer-coarse:min-h-11 border border-red-300 text-red-700 hover:bg-red-50 disabled:opacity-50">{d.detail.revoquerBtn}</button>}
                              </div>
                              {modifier && editForm && (
                                <div className="space-y-2 pt-2">
                                  <input aria-label={d.intitule} value={editForm.intitule} onChange={e => setEditForm(f => f && ({ ...f, intitule: e.target.value }))} className="w-full text-sm px-3 py-1.5 rounded-lg border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-900" />
                                  <textarea aria-label={d.motif} value={editForm.motif} rows={2} onChange={e => setEditForm(f => f && ({ ...f, motif: e.target.value }))} className="w-full text-sm px-3 py-1.5 rounded-lg border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-900" />
                                  <textarea aria-label={d.mesuresCompensatoires} value={editForm.mesures} rows={2} onChange={e => setEditForm(f => f && ({ ...f, mesures: e.target.value }))} className="w-full text-sm px-3 py-1.5 rounded-lg border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-900" />
                                  <div className="flex gap-2">
                                    <button disabled={actionBusy} onClick={() => doAction('MODIFIER', { intitule: editForm.intitule, motif: editForm.motif, mesuresCompensatoires: editForm.mesures })} className="btn-primary text-sm disabled:opacity-50">{d.detail.enregistrerBtn}</button>
                                    <button disabled={actionBusy} onClick={() => setEditForm(null)} className="min-h-9 text-sm px-3 py-1.5 rounded-lg pointer-coarse:min-h-11 border border-gray-300 dark:border-gray-600">{d.cancel}</button>
                                  </div>
                                </div>
                              )}
                            </div>
                          )
                        })()}
                      </div>
                    )}
                  </td>
                </tr>
              ),
            ])}
          </tbody>
        </table>
      </div>
      <Pagination pagination={liste.pagination} onPage={page => liste.definir({ page })} onTaille={taille => liste.definir({ taille })} />
    </div>
  )
}
