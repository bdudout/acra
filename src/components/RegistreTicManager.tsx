'use client'

// ─── Registre des arrangements TIC (DORA) ─────────────────────────────────────
//
// Registre d'information DORA des prestataires TIC : arrangements contractuels,
// prestataire, pays, criticité (critique / importante / non critique),
// questionnaire de qualification (lib/tic-questionnaire) et export réglementaire
// (registre-tic). Lien avec les tiers (lib/tiers-tic-link).

import QualiteDonnee from '@/components/QualiteDonnee'
import type { BlocageDemandeValidation } from '@/lib/qualite-demande'
import { Plus, Download, Trash2, Pencil, AlertTriangle, ClipboardCheck, ChevronDown, Link2, Workflow } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { useTranslation } from '@/lib/i18n/context'
import { apiErrorMessage } from '@/lib/api-error'
import ConfirmDialog from '@/components/ConfirmDialog'
import EnTetePage from '@/components/ui/EnTetePage'
import { useFocusFormulaire } from '@/lib/use-focus-formulaire'
import TicContractImportPanel from '@/components/TicContractImportPanel'
import { QUESTIONNAIRE_TIC, REPONSES_TIC, type ReponseQuestion, type ReponseTic } from '@/lib/tic-questionnaire'
import Illustration from '@/components/ui/Illustration'

const TYPES = ['HEBERGEMENT', 'CLOUD', 'LOGICIEL', 'RESEAU', 'SECURITE', 'DONNEES', 'SUPPORT', 'AUTRE'] as const
const CRITICITES = ['CRITIQUE', 'IMPORTANTE', 'NON_CRITIQUE'] as const

interface EcoResume { menace: number; zone: string; critique: boolean; occurrences: number }
interface QualifVerdict { total: number; repondu: number; pertinents: number; conformes: number; ecarts: string[]; score: number; complet: boolean }
interface Arrangement {
  id: string; reference: string; prestataireNom: string; identifiant: string | null; pays: string | null
  typeService: string; fonctionSupportee: string | null; criticite: string
  dateDebut: string | null; dateFin: string | null; paysDonnees: string | null; sousTraitance: boolean
  strategieSortie?: string | null; prestataireAlternatif?: string | null; strategieSortieTesteeLe?: string | null
  champsManquants: string[]
  tierId?: string | null
  ecosysteme?: EcoResume | null
  qualification?: QualifVerdict
  questionnaire?: ReponseQuestion[]
  /** Qualité de la donnée golden (lot G2c-3). */
  statutQualite?: string; contestee?: boolean
  /** Audit UX B1 : demande de validation en attente et motif de masquage de la demande (API de liste). */
  validationEnAttente?: boolean; blocageDemande?: BlocageDemandeValidation | null
}

const ZONE_BADGE: Record<string, string> = {
  danger: 'bg-red-100 text-red-800 dark:bg-red-500/20 dark:text-red-300',
  controle: 'bg-amber-100 text-amber-800 dark:bg-amber-500/15 dark:text-amber-300',
  veille: 'bg-gray-100 text-gray-600 dark:bg-gray-700 dark:text-gray-300',
}
const scoreTone = (s: number) => s >= 80 ? 'text-green-700 dark:text-green-400' : s >= 50 ? 'text-amber-700 dark:text-amber-400' : 'text-red-700 dark:text-red-400'
interface Synthese { arrangements: number; prestataires: number; critiques: number; sousTraitance: number; concentrationTop: { prestataire: string; part: number } | null; expirentBientot: number }
interface Completude { total: number; complets: number; incomplets: number; taux: number }

const CRIT_BADGE: Record<string, string> = {
  CRITIQUE: 'bg-red-100 text-red-800 dark:bg-red-500/20 dark:text-red-300',
  IMPORTANTE: 'bg-amber-100 text-amber-800 dark:bg-amber-500/15 dark:text-amber-300',
  NON_CRITIQUE: 'bg-gray-100 text-gray-600 dark:bg-gray-700 dark:text-gray-300',
}

const boutonIcone = 'inline-flex size-8 items-center justify-center rounded-lg text-gray-600 hover:bg-gray-100 pointer-coarse:size-11 dark:text-gray-300 dark:hover:bg-gray-700'

const emptyForm = {
  reference: '', prestataireNom: '', identifiant: '', pays: '', typeService: 'CLOUD',
  fonctionSupportee: '', criticite: 'NON_CRITIQUE', dateDebut: '', dateFin: '', paysDonnees: '', sousTraitance: false, tierId: '',
  strategieSortie: '', prestataireAlternatif: '', strategieSortieTesteeLe: '',
}

export default function RegistreTicManager({ canManage, peutDemanderQualite = false }: { canManage: boolean; peutDemanderQualite?: boolean }) {
  const { t, locale } = useTranslation()
  const r = t.registreTic
  const [data, setData] = useState<{ arrangements: Arrangement[]; synthese: Synthese; completude: Completude; tiersOptions: { id: string; nom: string; lei: string | null; pays: string | null }[] } | null>(null)
  const [loading, setLoading] = useState(true)
  const [showForm, setShowForm] = useState(false)
  const [showImport, setShowImport] = useState(false)
  const [editing, setEditing] = useState<string | null>(null)
  const [form, setForm] = useState({ ...emptyForm })
  const [err, setErr] = useState<string | null>(null)
  // KO-D1 (recette v2) : l'échec d'enregistrement s'affiche près du bouton d'envoi (et reçoit le focus), saisie conservée.
  const [formErr, setFormErr] = useState<string | null>(null)
  const formErrRef = useRef<HTMLDivElement>(null)
  useEffect(() => { if (formErr) formErrRef.current?.focus() }, [formErr])
  const formRef = useFocusFormulaire<HTMLFormElement>(showForm ? editing ?? 'nouveau' : null)
  const [confirmDel, setConfirmDel] = useState<string | null>(null)

  async function reload() {
    const d = await fetch('/api/reglementaire/registre-tic').then(x => x.ok ? x.json() : null).catch(() => null)
    setData({
      arrangements: d?.arrangements ?? [],
      synthese: d?.synthese ?? { arrangements: 0, prestataires: 0, critiques: 0, sousTraitance: 0, concentrationTop: null, expirentBientot: 0 },
      completude: d?.completude ?? { total: 0, complets: 0, incomplets: 0, taux: 1 },
      tiersOptions: d?.tiersOptions ?? [],
    })
    setLoading(false)
  }
  useEffect(() => { reload() }, [])
  // Lien « donnée à valider » d'une édition bloquée (/registre-tic#contrat-<id>) : défilement vers la ligne une fois chargée.
  useEffect(() => {
    const h = typeof window !== 'undefined' ? window.location.hash : ''
    if (!data || !h.startsWith('#contrat-')) return
    document.getElementById(decodeURIComponent(h.slice(1)))?.scrollIntoView({ block: 'center' })
  }, [data])

  // Codes propres au registre d'abord : « conflit_concurrent » a ailleurs un autre texte.
  const messageErreur = (code: unknown) => (typeof code === 'string' && Object.hasOwn(r.erreurs, code) ? r.erreurs[code as keyof typeof r.erreurs] : apiErrorMessage(code, t, r.erreurGenerique))

  function openCreate() { setEditing(null); setForm({ ...emptyForm }); setErr(null); setFormErr(null); setShowForm(true) }
  function openEdit(a: Arrangement) {
    setEditing(a.id)
    setForm({
      reference: a.reference, prestataireNom: a.prestataireNom, identifiant: a.identifiant ?? '', pays: a.pays ?? '',
      typeService: a.typeService, fonctionSupportee: a.fonctionSupportee ?? '', criticite: a.criticite,
      dateDebut: a.dateDebut ? a.dateDebut.slice(0, 10) : '', dateFin: a.dateFin ? a.dateFin.slice(0, 10) : '',
      paysDonnees: a.paysDonnees ?? '', sousTraitance: a.sousTraitance, tierId: a.tierId ?? '',
      strategieSortie: a.strategieSortie ?? '', prestataireAlternatif: a.prestataireAlternatif ?? '', strategieSortieTesteeLe: a.strategieSortieTesteeLe ? a.strategieSortieTesteeLe.slice(0, 10) : '',
    })
    setErr(null); setFormErr(null); setShowForm(true)
  }

  async function save(e: React.FormEvent) {
    e.preventDefault()
    setFormErr(null)
    const url = editing ? `/api/reglementaire/registre-tic/${editing}` : '/api/reglementaire/registre-tic'
    const res = await fetch(url, { method: editing ? 'PATCH' : 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ...form, tierId: form.tierId || null }) })
    if (!res.ok) {
      const d = await res.json().catch(() => ({}))
      setFormErr(d.error === 'reference_requise' || d.error === 'prestataire_requis' ? r.errorRequired : messageErreur(d.error))
      return
    }
    // Double validation : abaisser la criticité d'un contrat critique ou important attend une seconde personne habilitée.
    if (res.status === 202) {
      const d = await res.json().catch(() => ({}))
      if (d.doubleValidation) setInfo(d.existante ? t.doubleValidation.dejaTransmise : t.doubleValidation.transmise)
    }
    setShowForm(false); reload()
  }
  const [info, setInfo] = useState<string | null>(null)
  async function del(id: string) {
    setInfo(null); setErr(null)
    const res = await fetch(`/api/reglementaire/registre-tic/${id}`, { method: 'DELETE' })
    const d = await res.json().catch(() => ({}))
    setConfirmDel(null); reload()
    // Double validation : la suppression d'un contrat critique ou important attend une seconde personne habilitée.
    if (res.status === 202 && d.doubleValidation) setInfo(d.existante ? t.doubleValidation.dejaTransmise : t.doubleValidation.transmise)
    else if (!res.ok) setErr(messageErreur(d.error))
  }

  // Questionnaire de qualification (due diligence DORA art. 28) : dépliage + édition inline.
  const [openQ, setOpenQ] = useState<string | null>(null)
  const [qDraft, setQDraft] = useState<Record<string, { reponse: string; commentaire: string }>>({})
  const [qBusy, setQBusy] = useState(false)
  function toggleQ(a: Arrangement) {
    if (openQ === a.id) { setOpenQ(null); return }
    const draft: Record<string, { reponse: string; commentaire: string }> = {}
    for (const rep of a.questionnaire ?? []) draft[rep.id] = { reponse: rep.reponse, commentaire: rep.commentaire ?? '' }
    setQDraft(draft); setOpenQ(a.id)
  }
  async function saveQuestionnaire(a: Arrangement) {
    setQBusy(true); setErr(null)
    const questionnaire: ReponseQuestion[] = QUESTIONNAIRE_TIC
      .filter(q => qDraft[q.id]?.reponse)
      .map(q => ({ id: q.id, reponse: qDraft[q.id].reponse as ReponseTic, ...(qDraft[q.id].commentaire.trim() ? { commentaire: qDraft[q.id].commentaire.trim() } : {}) }))
    // PATCH = remplacement : renvoyer les champs existants + le questionnaire édité.
    const body = {
      reference: a.reference, prestataireNom: a.prestataireNom, identifiant: a.identifiant, pays: a.pays,
      typeService: a.typeService, fonctionSupportee: a.fonctionSupportee, criticite: a.criticite,
      dateDebut: a.dateDebut, dateFin: a.dateFin, paysDonnees: a.paysDonnees, sousTraitance: a.sousTraitance,
      questionnaire,
    }
    const res = await fetch(`/api/reglementaire/registre-tic/${a.id}`, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
    setQBusy(false)
    if (!res.ok) { const d = await res.json().catch(() => ({})); setErr(messageErreur(d.error)); return }
    setOpenQ(null); reload()
  }

  const inputCls = 'w-full px-3 py-2 text-base border border-gray-300 dark:border-gray-600 rounded-lg bg-white dark:bg-gray-800 text-gray-900 dark:text-gray-100 focus:ring-2 focus:ring-ebios-500'

  if (loading) return <div className="py-12 text-center text-gray-600 dark:text-gray-300">{t.loading}</div>
  const { arrangements, synthese, completude } = data!

  const kpi = (label: string, value: string | number, tone = 'text-gray-900 dark:text-gray-100', detail?: string) => (
    <div className="card p-4">
      <div className={`text-2xl font-bold ${tone} tabular-nums`}>{value}</div>
      <div className="mt-0.5 text-sm leading-snug text-gray-600 dark:text-gray-300">{label}</div>
      {detail && <div className="mt-0.5 text-sm font-medium text-gray-900 wrap-break-word dark:text-gray-100">{detail}</div>}
    </div>
  )
  const champs = r.champ as Record<string, string>
  const libelleChamp = (c: string) => champs[c === 'prestataireNom' ? 'prestataire' : c] ?? c
  // Sous 1024 px, chaque contrat devient une carte : les rôles ARIA gardent la structure de tableau.
  const cellule = 'block py-1 lg:table-cell lg:px-3 lg:py-3'
  const intitule = (texte: string) => <span className="mr-1 text-gray-600 lg:hidden dark:text-gray-300">{texte} :</span>
  const colonnes = [r.champ.reference, r.champ.prestataire, r.champ.criticite, r.qualif.col, r.champ.dateFin, r.kpi.completude]

  return (
    <div className="space-y-6">
      <EnTetePage titre={r.title} sousTitre={r.subtitle} actions={
        <div className="flex flex-wrap items-center gap-2">
          {/* eslint-disable-next-line @next/next/no-html-link-for-pages -- téléchargement servi par une route API, pas une page */}
          <a href="/api/reglementaire/registre-tic?format=csv" className="btn-secondary inline-flex items-center gap-1.5 text-sm">
            <Download size={16} aria-hidden="true" /> {r.export}
          </a>
          {canManage && (
            <button type="button" onClick={() => setShowImport(v => !v)} aria-expanded={showImport} className="btn-secondary text-sm">
              {t.ticImport.open}
            </button>
          )}
          {canManage && (
            <button type="button" onClick={openCreate} className="btn-primary inline-flex items-center gap-1.5 text-sm">
              <Plus size={16} aria-hidden="true" /> {r.add}
            </button>
          )}
        </div>
      } />

      {showImport && canManage && <TicContractImportPanel onImported={reload} />}

      {!canManage && (
        <div className="bg-gray-50 dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-xl px-4 py-3 text-sm text-gray-600 dark:text-gray-300">
          {r.readOnly}
        </div>
      )}

      {/* KPI */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
        {kpi(r.kpi.arrangements, synthese.arrangements)}
        {kpi(r.kpi.prestataires, synthese.prestataires)}
        {kpi(r.kpi.critiques, synthese.critiques)}
        {kpi(r.kpi.concentration, synthese.concentrationTop ? `${Math.round(synthese.concentrationTop.part * 100)}%` : '—', undefined, synthese.concentrationTop?.prestataire)}
        {kpi(r.kpi.expirent, synthese.expirentBientot, synthese.expirentBientot > 0 ? 'text-amber-700 dark:text-amber-400' : undefined)}
        {/* Registre vide : pas de « 100 % » trompeur (audit UX C8). */}
        {completude.total === 0 ? kpi(r.kpi.completude, '—')
          : kpi(r.kpi.completude, `${Math.round(completude.taux * 100)}%`)}
      </div>

      {info && <p role="status" className="mb-4 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-900 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-100">{info} <a href="/validations" className="underline">{t.doubleValidation.menu}</a></p>}
      {err && <div role="alert" className="bg-red-50 dark:bg-red-500/10 border border-red-200 dark:border-red-500/30 text-red-700 dark:text-red-300 rounded-lg px-3 py-2 text-sm"><AlertTriangle size={14} className="inline align-[-0.15em] mr-1" aria-hidden="true" /> {err}</div>}
      {/* Formulaire */}
      {showForm && canManage && (
        <form ref={formRef} onSubmit={save} className="card scroll-mt-28 space-y-4 p-4 sm:p-6">
          <p className="text-sm text-gray-600 dark:text-gray-300"><span aria-hidden="true" className="text-red-700 dark:text-red-300">*</span> {r.champObligatoire}</p>
          <div className="grid gap-4 sm:grid-cols-2">
            <label className="block"><span className="text-sm text-gray-700 dark:text-gray-300">{r.champ.reference}<span aria-hidden="true" className="ml-0.5 text-red-700 dark:text-red-300">*</span></span>
              <input className={`mt-1 ${inputCls}`} value={form.reference} onChange={e => setForm({ ...form, reference: e.target.value })} required /></label>
            <label className="block"><span className="text-sm text-gray-700 dark:text-gray-300">{r.champ.prestataire}<span aria-hidden="true" className="ml-0.5 text-red-700 dark:text-red-300">*</span></span>
              <input className={`mt-1 ${inputCls}`} value={form.prestataireNom} onChange={e => setForm({ ...form, prestataireNom: e.target.value })} required /></label>
            <label className="block sm:col-span-2"><span className="text-sm text-gray-700 dark:text-gray-300">{r.tierChamp}</span>
              <select aria-label={r.tierChamp} className={`mt-1 ${inputCls}`} value={form.tierId} onChange={e => {
                // Choisir une identité préremplit nom, LEI et pays SEULEMENT s'ils sont vides (jamais d'écrasement d'une saisie).
                const chosen = (data?.tiersOptions ?? []).find(o => o.id === e.target.value)
                setForm(f => ({ ...f, tierId: e.target.value, ...(chosen ? { prestataireNom: f.prestataireNom || chosen.nom, identifiant: f.identifiant || (chosen.lei ?? ''), pays: f.pays || (chosen.pays ?? '') } : {}) }))
              }}>
                <option value="">{r.tierNone}</option>
                {(data?.tiersOptions ?? []).map(o => <option key={o.id} value={o.id}>{o.nom}</option>)}
              </select></label>
            <label className="block"><span className="text-sm text-gray-700 dark:text-gray-300">{r.champ.identifiant}</span>
              <input className={`mt-1 ${inputCls}`} value={form.identifiant} onChange={e => setForm({ ...form, identifiant: e.target.value })} placeholder="LEI" /></label>
            <label className="block"><span className="text-sm text-gray-700 dark:text-gray-300">{r.champ.pays}</span>
              <input className={`mt-1 ${inputCls}`} value={form.pays} onChange={e => setForm({ ...form, pays: e.target.value })} placeholder={t.tierIdentity.formCountryPh} maxLength={2} /></label>
            <label className="block"><span className="text-sm text-gray-700 dark:text-gray-300">{r.champ.typeService}</span>
              <select className={`mt-1 ${inputCls}`} value={form.typeService} onChange={e => setForm({ ...form, typeService: e.target.value })}>
                {TYPES.map(ty => <option key={ty} value={ty}>{r.typeOpt[ty]}</option>)}
              </select></label>
            <label className="block"><span className="text-sm text-gray-700 dark:text-gray-300">{r.champ.criticite}</span>
              <select className={`mt-1 ${inputCls}`} value={form.criticite} onChange={e => setForm({ ...form, criticite: e.target.value })}>
                {CRITICITES.map(c => <option key={c} value={c}>{r.criticiteOpt[c]}</option>)}
              </select></label>
            <label className="block sm:col-span-2"><span className="text-sm text-gray-700 dark:text-gray-300">{r.champ.fonctionSupportee}</span>
              <input className={`mt-1 ${inputCls}`} value={form.fonctionSupportee} onChange={e => setForm({ ...form, fonctionSupportee: e.target.value })} /></label>
            <label className="block"><span className="text-sm text-gray-700 dark:text-gray-300">{r.champ.dateDebut}</span>
              <input type="date" className={`mt-1 ${inputCls}`} value={form.dateDebut} onChange={e => setForm({ ...form, dateDebut: e.target.value })} /></label>
            <label className="block"><span className="text-sm text-gray-700 dark:text-gray-300">{r.champ.dateFin}</span>
              <input type="date" className={`mt-1 ${inputCls}`} value={form.dateFin} onChange={e => setForm({ ...form, dateFin: e.target.value })} /></label>
            <label className="block"><span className="text-sm text-gray-700 dark:text-gray-300">{r.champ.paysDonnees}</span>
              <input className={`mt-1 ${inputCls}`} value={form.paysDonnees} onChange={e => setForm({ ...form, paysDonnees: e.target.value })} placeholder={t.tierIdentity.formCountryPh} maxLength={2} /></label>
            <label className="flex items-center gap-2 mt-6"><input type="checkbox" checked={form.sousTraitance} onChange={e => setForm({ ...form, sousTraitance: e.target.checked })} />
              <span className="text-sm text-gray-700 dark:text-gray-300">{r.champ.sousTraitance}</span></label>
            {/* Stratégie de sortie (DORA art. 28 § 8) : exigée pour une fonction critique ou importante. */}
            <label className="block sm:col-span-2"><span className="text-sm text-gray-700 dark:text-gray-300">{r.champ.strategieSortie}</span>
              <textarea className={`mt-1 ${inputCls}`} rows={2} maxLength={4000} value={form.strategieSortie} onChange={e => setForm({ ...form, strategieSortie: e.target.value })} placeholder={r.champ.strategieSortieAide} /></label>
            <label className="block"><span className="text-sm text-gray-700 dark:text-gray-300">{r.champ.prestataireAlternatif}</span>
              <input className={`mt-1 ${inputCls}`} maxLength={200} value={form.prestataireAlternatif} onChange={e => setForm({ ...form, prestataireAlternatif: e.target.value })} /></label>
            <label className="block"><span className="text-sm text-gray-700 dark:text-gray-300">{r.champ.strategieSortieTesteeLe}</span>
              <input type="date" className={`mt-1 ${inputCls}`} value={form.strategieSortieTesteeLe} onChange={e => setForm({ ...form, strategieSortieTesteeLe: e.target.value })} /></label>
          </div>
          {formErr && <div ref={formErrRef} tabIndex={-1} role="alert" className="bg-red-50 dark:bg-red-500/10 border border-red-200 dark:border-red-500/30 text-red-700 dark:text-red-300 rounded-lg px-3 py-2 text-sm"><AlertTriangle size={14} className="inline align-[-0.15em] mr-1" aria-hidden="true" /> {formErr}</div>}
          <div className="flex gap-2">
            <button type="submit" className="btn-primary text-sm">{t.save}</button>
            <button type="button" onClick={() => setShowForm(false)} className="btn-secondary text-sm">{t.cancel}</button>
          </div>
        </form>
      )}

      {/* Tableau */}
      {arrangements.length === 0 ? (
        <div className="card p-10 text-center text-base text-gray-600 dark:text-gray-300"><Illustration id="V17" />{r.empty}</div>
      ) : (
        <div className="card">
          <table role="table" aria-label={r.title} className="block w-full text-sm lg:table">
            <thead role="rowgroup" className="hidden border-b border-gray-200 text-left text-gray-600 lg:table-header-group dark:border-gray-700 dark:text-gray-300">
              <tr role="row">
                {colonnes.map(c => <th key={c} role="columnheader" scope="col" className="px-3 py-2 font-medium">{c}</th>)}
                {canManage && <th role="columnheader" scope="col" className="px-3 py-2"><span className="sr-only">{t.edit}</span></th>}
              </tr>
            </thead>
            <tbody role="rowgroup" className="block divide-y divide-gray-200 lg:table-row-group dark:divide-gray-700">
              {arrangements.flatMap(a => [
                <tr key={a.id} id={`contrat-${a.id}`} role="row" className="block scroll-mt-28 p-4 align-top target:bg-amber-50 lg:table-row lg:p-0 dark:target:bg-amber-900/20">
                  <td role="cell" className={cellule}>
                    <span className="text-base font-medium text-gray-900 wrap-break-word dark:text-gray-100">{a.reference}</span>
                    <div className="mt-1"><QualiteDonnee cibleType="CONTRAT_TIC" cibleId={a.id} statut={a.statutQualite} contestee={a.contestee} enValidation={a.validationEnAttente} blocageDemande={a.blocageDemande} peutDemander={peutDemanderQualite} onChange={() => { void reload() }} /></div>
                  </td>
                  {/* Type de service, présence dans l'écosystème et liens : en texte sous le prestataire, sans colonne dédiée. */}
                  <td role="cell" className={`${cellule} text-gray-600 dark:text-gray-300`}>
                    <p className="text-base text-gray-900 wrap-break-word dark:text-gray-100">{a.prestataireNom}</p>
                    <p>
                      {r.typeOpt[a.typeService as keyof typeof r.typeOpt] ?? a.typeService}{' · '}
                      {a.ecosysteme ? (
                        <span title={`${r.qualif.ecoMenace} : ${a.ecosysteme.menace.toLocaleString(locale, { minimumFractionDigits: 1, maximumFractionDigits: 1 })}`}>
                          {r.qualif.colEco} : <span className={`rounded-full px-2 py-0.5 font-medium ${ZONE_BADGE[a.ecosysteme.zone] ?? ZONE_BADGE.veille}`}>{(r.qualif.ecoZones as Record<string, string>)[a.ecosysteme.zone] ?? a.ecosysteme.zone}</span>
                          {a.ecosysteme.critique && ` · ${r.qualif.ecoCritique}`}
                        </span>
                      ) : <span title={r.qualif.ecoAbsentHint}>{r.qualif.ecoAbsent}</span>}
                    </p>
                    {a.tierId && <p className="flex items-center gap-1"><Link2 size={14} className="shrink-0" aria-hidden="true" /><span>{r.tierLinked}</span></p>}
                    {a.sousTraitance && <p className="flex items-center gap-1"><Workflow size={14} className="shrink-0" aria-hidden="true" /><span>{r.champ.sousTraitance}</span></p>}
                  </td>
                  <td role="cell" className={cellule}>{intitule(r.champ.criticite)}<span className={`inline-block whitespace-nowrap rounded-full px-2 py-0.5 font-medium ${CRIT_BADGE[a.criticite] ?? CRIT_BADGE.NON_CRITIQUE}`}>{r.criticiteOpt[a.criticite as keyof typeof r.criticiteOpt] ?? a.criticite}</span></td>
                  <td role="cell" className={cellule}>
                    {intitule(r.qualif.col)}
                    <button type="button" onClick={() => toggleQ(a)} className="inline-flex min-h-6 items-center gap-1 whitespace-nowrap hover:underline pointer-coarse:min-h-11" aria-expanded={openQ === a.id}>
                      {a.qualification && a.qualification.repondu > 0
                        ? <span className={`font-semibold ${scoreTone(a.qualification.score)}`}>{a.qualification.score}%<span className="font-normal text-gray-600 dark:text-gray-300"> · {a.qualification.repondu}/{a.qualification.total}</span></span>
                        : <span className="text-ebios-700 dark:text-ebios-300">{r.qualif.evaluer}</span>}
                      <ChevronDown size={14} aria-hidden="true" className={`text-gray-600 dark:text-gray-300 ${openQ === a.id ? 'rotate-180' : ''}`} />
                    </button>
                  </td>
                  <td role="cell" className={`${cellule} whitespace-nowrap tabular-nums text-gray-700 dark:text-gray-200`}>{intitule(r.champ.dateFin)}{a.dateFin ? <span>{new Date(a.dateFin).toLocaleDateString(locale, { timeZone: 'UTC' })}</span> : '—'}</td>
                  <td role="cell" className={cellule}>
                    {intitule(r.kpi.completude)}
                    {a.champsManquants.length === 0
                      ? <span className="font-medium text-green-700 dark:text-green-400">{r.complet}</span>
                      : <>
                          <span className="font-medium text-amber-700 dark:text-amber-400">{r.incomplet} ({a.champsManquants.length})</span>
                          <span className="block text-gray-600 dark:text-gray-300"><span className="sr-only">{r.manque} : </span>{a.champsManquants.map(libelleChamp).join(', ')}</span>
                        </>}
                  </td>
                  {canManage && (
                    <td role="cell" className={`${cellule} whitespace-nowrap lg:text-right`}>
                      <button type="button" onClick={() => openEdit(a)} title={t.edit} className={`${boutonIcone} hover:text-ebios-700 dark:hover:text-ebios-300`} aria-label={`${t.edit} — ${a.reference}`}><Pencil size={16} aria-hidden="true" /></button>
                      <button type="button" onClick={() => setConfirmDel(a.id)} title={t.delete} className={`${boutonIcone} hover:text-red-700 dark:hover:text-red-300`} aria-label={`${t.delete} — ${a.reference}`}><Trash2 size={16} aria-hidden="true" /></button>
                    </td>
                  )}
                </tr>,
                openQ === a.id && (
                  <tr key={a.id + '-q'} role="row" className="block bg-gray-50 lg:table-row dark:bg-gray-800/40">
                    <td role="cell" colSpan={canManage ? 7 : 6} className="block p-4 lg:table-cell">
                      <p className="mb-2 flex text-base font-semibold text-gray-900 dark:text-gray-100 items-center gap-1.5">
                        <ClipboardCheck size={14} aria-hidden="true" /> {r.qualif.title}
                      </p>
                      <div className="space-y-1.5">
                        {QUESTIONNAIRE_TIC.map(q => (
                          <div key={q.id} className="grid grid-cols-1 sm:grid-cols-[1fr_auto] gap-2 items-center border-b border-gray-100 dark:border-gray-700 pb-1.5">
                            <span className="text-sm text-gray-700 dark:text-gray-200">{q.question}</span>
                            <div className="flex flex-wrap items-center gap-2">
                              <select aria-label={q.question} value={qDraft[q.id]?.reponse ?? ''} disabled={!canManage}
                                onChange={e => setQDraft(d => ({ ...d, [q.id]: { reponse: e.target.value, commentaire: d[q.id]?.commentaire ?? '' } }))}
                                className="min-h-9 text-sm px-2 py-1 rounded-sm border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-900 text-gray-800 dark:text-gray-100">
                                <option value="">{r.qualif.reponses.VIDE}</option>
                                {REPONSES_TIC.map(rep => <option key={rep} value={rep}>{(r.qualif.reponses as Record<string, string>)[rep]}</option>)}
                              </select>
                              <input type="text" aria-label={`${r.qualif.commentaire} — ${q.question}`} value={qDraft[q.id]?.commentaire ?? ''} disabled={!canManage}
                                onChange={e => setQDraft(d => ({ ...d, [q.id]: { reponse: d[q.id]?.reponse ?? '', commentaire: e.target.value } }))}
                                placeholder={r.qualif.commentaire}
                                className="min-h-9 text-sm px-2 py-1 rounded-sm border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-900 text-gray-800 dark:text-gray-100 min-w-0 flex-1 sm:w-52 sm:flex-none" />
                            </div>
                          </div>
                        ))}
                      </div>
                      {canManage && (
                        <div className="flex gap-2 mt-3">
                          <button onClick={() => saveQuestionnaire(a)} disabled={qBusy} className="btn-primary text-sm disabled:opacity-50">{r.qualif.save}</button>
                          <button onClick={() => setOpenQ(null)} className="btn-secondary text-sm">{t.cancel}</button>
                        </div>
                      )}
                    </td>
                  </tr>
                ),
              ]).flat().filter(Boolean)}
            </tbody>
          </table>
        </div>
      )}

      {confirmDel && (
        <ConfirmDialog
          message={r.deleteConfirm}
          confirmLabel={t.delete}
          onConfirm={() => del(confirmDel)}
          onCancel={() => setConfirmDel(null)}
        />
      )}
    </div>
  )
}
