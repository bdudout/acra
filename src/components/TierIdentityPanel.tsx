'use client'

// ─── Entités de tiers (page /tiers/entites et Configuration › Tiers) ─────────
// Une entité = une personne morale. Liste des entités de l'organisation avec leur couverture (cyber / TIC) ; un clic sur une
// entité ouvre sa fiche dans un volet, hors du tableau : ses liens (graphe services tiers ↔ entité ↔ contrats) et permet de rattacher services tiers et contrats.
// Import depuis les services tiers des analyses et file de rapprochement des arrangements TIC non rattachés : candidats
// proposés avec leur raison, lien posé seulement au clic, jamais automatiquement.

import { Fragment, useCallback, useEffect, useRef, useState } from 'react'
import { AlertTriangle } from 'lucide-react'
import TierImportPanel from '@/components/TierImportPanel'
import TierUsageImportPanel from '@/components/TierUsageImportPanel'
import { useTranslation } from '@/lib/i18n/context'
import { certainMatches, findTierCandidates } from '@/lib/tier-identity'
import TierDetailPanel from '@/components/TierDetailPanel'
import ImportServicesTiers from '@/components/tiers/ImportServicesTiers'
import EntiteLiens from '@/components/tiers/EntiteLiens'
import VoletDetail from '@/components/ui/VoletDetail'
import ConfirmDialog from '@/components/ConfirmDialog'
import type { ServiceTiers } from '@/lib/services-tiers'
import Recherche from '@/components/ui/Recherche'
import { normalizeTierName } from '@/lib/tiers'
import Illustration from '@/components/ui/Illustration'

type Candidate = { tierId: string; nom: string; reason: 'LEI' | 'NAME' | 'ALIAS'; strength: 'STRONG' | 'WEAK' }
type Niveau = { menace: number; zone: string; evalues: number } | null
type Concentration = { usagesCritiques: number; processusCritiques: number; exposesCritiques?: number }
// Lot T2 : évaluation des usages (pire niveau, concentration) ; détail par organisation pour une tête de groupe.
type EvaluationTier = { pire: Niveau; concentration: Concentration; groupe?: { pire: Niveau; concentration: Concentration; parOrganisation: { organizationId: string; organisation: string; synthese: Niveau; usages: number }[] } }
type TierRow = { id: string; nom: string; lei: string | null; aliases?: string[]; pays: string | null; analysesCount: number; arrangements: { id: string; reference: string }[]; coverage: 'CYBER_ONLY' | 'TIC_ONLY' | 'CYBER_AND_TIC' | 'UNUSED'; evaluation?: EvaluationTier; exposeInternet?: boolean; perimetrePci?: boolean }
type Unlinked = { id: string; reference: string; prestataireNom: string; lei: string | null; candidates: Candidate[] }
type Proposal = { arrangementId: string; reference: string; prestataireNom: string; ownerNom: string }
type Registry = { active: boolean; canManage?: boolean; isAdmin?: boolean; orgId?: string; tiers: TierRow[]; unlinkedArrangements: Unlinked[]; proposals?: Proposal[] }
type MergePreview = { ok: boolean; error?: string; source: { id: string; nom: string }; target: { id: string; nom: string }; groupAdmin?: boolean; counts: { arrangements: number; parties: number; services: number; usages: number; organizations?: number } }
type Duplicate = { payload: { nom: string; lei?: string | null; pays?: string; linkArrangementIds?: string[]; linkPartieIds?: string[] }; candidates: Candidate[] }

const send = (url: string, method: string, body: object) => fetch(url, { method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
const post = (url: string, body: object) => send(url, 'POST', body)

/** `sansTitre` : sur la page dédiée (/tiers/entites), qui porte déjà le titre et l'explication.
 *  `ouvrir` : tiers dont la fiche est ouverte d'emblée (lien d'une relance ou d'« À traiter », `?tier=`). */
export default function TierIdentityPanel({ sansTitre = false, ouvrir }: { sansTitre?: boolean; ouvrir?: string } = {}) {
  const { t, locale } = useTranslation()
  const ZONE_BADGE: Record<string, string> = { danger: 'bg-red-100 text-red-800 dark:bg-red-500/20 dark:text-red-200', controle: 'bg-amber-100 text-amber-800 dark:bg-amber-500/15 dark:text-amber-200', veille: 'bg-green-100 text-green-800 dark:bg-green-500/15 dark:text-green-200' }
  const zoneNom: Record<string, string> = { danger: t.workshop.a3.radar.zoneDanger, controle: t.workshop.a3.radar.zoneControle, veille: t.workshop.a3.radar.zoneVeille }
  const niveauTexte = (n: { menace: number; zone: string }) => `${n.menace.toLocaleString(locale, { maximumFractionDigits: 2 })} — ${zoneNom[n.zone] ?? n.zone}`
  const c = t.tierIdentity
  const [data, setData] = useState<Registry | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [duplicate, setDuplicate] = useState<Duplicate | null>(null)
  const [form, setForm] = useState({ nom: '', lei: '', pays: '' })
  const [open, setOpen] = useState<string | null>(ouvrir ?? null)
  // Filtre : tiers dont au moins un usage de l'organisation est exposé à Internet.
  const [seulsExposes, setSeulsExposes] = useState(false)
  const [seulsPci, setSeulsPci] = useState(false)
  const [recherche, setRecherche] = useState('')
  const [mergeFrom, setMergeFrom] = useState<string | null>(null)
  const [mergeTarget, setMergeTarget] = useState('')
  const [mergePreview, setMergePreview] = useState<MergePreview | null>(null)
  // Fiche ouverte : saisie non enregistrée (TierDetailPanel la signale) et confirmation avant de la perdre.
  const saisieEnCours = useRef(false)
  const [confirmeFermeture, setConfirmeFermeture] = useState(false)
  const signalerSaisie = useCallback((enCours: boolean) => { saisieEnCours.current = enCours }, [])
  const [services, setServices] = useState<ServiceTiers[]>([])
  const [info, setInfo] = useState<string | null>(null)

  const load = useCallback(async () => {
    try { const res = await fetch('/api/tier-registry', { cache: 'no-store' }); if (res.ok) setData(await res.json() as Registry) } catch { /* lecture indisponible : panneau masqué */ }
    try { const res = await fetch('/api/tier-registry/services-tiers', { cache: 'no-store' }); if (res.ok) setServices(((await res.json()) as { services?: ServiceTiers[] }).services ?? []) } catch { /* services tiers indisponibles */ }
  }, [])
  useEffect(() => { void load() }, [load])
  // À la fermeture, retour au tiers dans la liste. useModalA11y rend déjà le focus au bouton qui a ouvert la fiche ;
  // ouverte par un lien (`?tier=`), elle n'en a pas.
  const dernier = useRef<string | null>(null)
  useEffect(() => {
    if (open) { dernier.current = open; return }
    if (dernier.current && document.activeElement === document.body) document.getElementById(`entite-${dernier.current}`)?.focus()
    dernier.current = null
  }, [open])

  if (!data?.active) return null
  const canManage = data.canManage === true
  const q = normalizeTierName(recherche)
  const visibles = data.tiers.filter(tier => (!seulsExposes || tier.exposeInternet) && (!seulsPci || tier.perimetrePci)
    && (!q || [tier.nom, tier.lei ?? '', ...(tier.aliases ?? [])].some(x => normalizeTierName(x).includes(q))))
  const reasonLabel = (r: Candidate['reason']) => c.reasons[r]
  const errorText = (code: string) => (c.errors as Record<string, string>)[code] ?? c.errors.failed

  async function create(payload: Duplicate['payload'], confirmNew = false) {
    setBusy(true); setError(null)
    try {
      const res = await post('/api/tier-registry', { ...payload, ...(confirmNew ? { confirmNew: true } : {}) })
      const body = await res.json().catch(() => ({}))
      if (res.status === 409 && body.error === 'possible_duplicate') { setDuplicate({ payload, candidates: body.candidates ?? [] }); return }
      if (!res.ok) { setError(errorText(body.error)); return }
      setDuplicate(null); setForm({ nom: '', lei: '', pays: '' }); await load()
    } catch { setError(c.errors.failed) }
    finally { setBusy(false) }
  }
  async function decide(arrangementId: string, decision: 'CONFIRM' | 'REJECT') {
    if (!data?.orgId) return
    setBusy(true); setError(null)
    try {
      const res = await send(`/api/tiers/contracts/${arrangementId}/beneficiaries/${data.orgId}`, 'PATCH', { decision })
      if (!res.ok) { setError(errorText((await res.json().catch(() => ({}))).error)); return }
      await load()
    } catch { setError(c.errors.failed) }
    finally { setBusy(false) }
  }
  async function previewMerge(sourceId: string, targetId: string) {
    setMergeTarget(targetId); setMergePreview(null); setError(null)
    if (!targetId) return
    try {
      const res = await fetch(`/api/tier-registry/merge?sourceId=${encodeURIComponent(sourceId)}&targetId=${encodeURIComponent(targetId)}`, { cache: 'no-store' })
      const body = await res.json().catch(() => ({}))
      if (!res.ok) { setError(errorText(body.error)); return }
      setMergePreview(body as MergePreview)
    } catch { setError(c.errors.failed) }
  }
  // Audit UX A1 : à l'ouverture de « Fusionner », le doublon détecté (même LEI, nom ou alias équivalent) est pré-sélectionné
  // comme cible et son aperçu chargé ; l'utilisateur confirme ou choisit une autre entité.
  function ouvrirFusion(tier: TierRow) {
    setMergeTarget(''); setMergePreview(null)
    if (mergeFrom === tier.id) { setMergeFrom(null); return }
    setMergeFrom(tier.id)
    const autres = (data?.tiers ?? []).filter(x => x.id !== tier.id).map(x => ({ id: x.id, nom: x.nom, lei: x.lei, aliases: [] }))
    const doublon = findTierCandidates({ nom: tier.nom, lei: tier.lei }, autres)[0]
    if (doublon) void previewMerge(tier.id, doublon.tierId)
  }
  async function confirmMerge() {
    if (!mergeFrom || !mergeTarget) return
    setBusy(true); setError(null)
    try {
      const res = await send('/api/tier-registry/merge', 'POST', { sourceId: mergeFrom, targetId: mergeTarget })
      if (!res.ok) { const code = (await res.json().catch(() => ({}))).error as string; setError((c.mergeBlocked as Record<string, string>)[code] ?? errorText(code)); return }
      setMergeFrom(null); setMergeTarget(''); setMergePreview(null); setOpen(null); await load()
    } catch { setError(c.errors.failed) }
    finally { setBusy(false) }
  }
  async function linkCertain(matches: { arrangementId: string; tierId: string }[]) {
    setBusy(true); setError(null)
    try {
      for (const m of matches) {
        const res = await post('/api/tier-registry/link', m)
        if (!res.ok) { setError(errorText((await res.json().catch(() => ({}))).error)); break }
      }
      await load()
    } catch { setError(c.errors.failed) }
    finally { setBusy(false) }
  }
  // Services tiers (parties prenantes des analyses) rattachés à une entité, ou détachés (tierId null).
  async function rattacher(partieIds: string[], tierId: string | null) {
    if (!partieIds.length) return
    setBusy(true); setError(null); setInfo(null)
    try {
      const res = await post('/api/tier-registry/services-tiers', { partieIds, tierId })
      const body = await res.json().catch(() => ({}))
      if (!res.ok) { setError(errorText(body.error)); return }
      if (body.ignored > 0) setInfo(c.ignores.replace('{n}', String(body.ignored)))
      await load()
    } catch { setError(c.errors.failed) }
    finally { setBusy(false) }
  }
  async function link(arrangementId: string, tierId: string | null) {
    setBusy(true); setError(null)
    try {
      const res = await post('/api/tier-registry/link', { arrangementId, tierId })
      if (!res.ok) { setError(errorText((await res.json().catch(() => ({}))).error)); return }
      await load()
    } catch { setError(c.errors.failed) }
    finally { setBusy(false) }
  }

  const fiche = open ? data.tiers.find(x => x.id === open) : undefined
  function fermerFiche() {
    if (saisieEnCours.current) { setConfirmeFermeture(true); return }
    setOpen(null)
  }
  // Dans le volet quand une fiche est ouverte : derrière, le message ne serait ni vu ni lu.
  const messages = <>
      {info && <p role="status" className="rounded-sm border border-amber-300 bg-amber-50 p-2 text-sm text-amber-900 dark:border-amber-700 dark:bg-amber-950/40 dark:text-amber-100">{info}</p>}
      {error && <p role="alert" className="rounded-sm border border-red-300 bg-red-50 p-2 text-sm text-red-900 dark:border-red-700 dark:bg-red-950/40 dark:text-red-100">{error}</p>}
  </>
  const basculer = (id: string) => { if (open === id) fermerFiche(); else setOpen(id) }
  const enTete = 'px-3 py-2 font-medium'
  // Sous 768 px, chaque ligne devient une carte : les rôles ARIA gardent la structure de tableau.
  const cellule = 'block px-3 py-1 xl:table-cell xl:py-3 xl:align-top'
  const intitule = (texte: string) => <span className="mr-1 text-gray-600 xl:hidden dark:text-gray-300">{texte} :</span>

  return (
    <>
    <section className="card mb-6 space-y-6 p-4 sm:p-6" aria-label={c.title}>
      {!sansTitre && (
        <div>
          <h2 className="text-xl font-semibold text-gray-900 dark:text-gray-100">{c.title}</h2>
          <p className="text-sm text-gray-600 dark:text-gray-300">{c.hint}</p>
        </div>
      )}
      {!fiche && messages}
      {duplicate && (
        <div role="alert" className="rounded-sm border border-amber-300 bg-amber-50 p-3 text-sm text-amber-950 dark:border-amber-700 dark:bg-amber-950/30 dark:text-amber-100">
          <p className="font-medium">{c.duplicateTitle}</p>
          <ul className="mt-1 list-disc pl-5">{duplicate.candidates.map(x => <li key={x.tierId}>{x.nom} — {reasonLabel(x.reason)}</li>)}</ul>
          <div className="mt-2 flex gap-2">
            <button type="button" className="btn-secondary text-sm" disabled={busy} onClick={() => void create(duplicate.payload, true)}>{c.createAnyway}</button>
            <button type="button" className="btn-secondary text-sm" onClick={() => setDuplicate(null)}>{c.cancel}</button>
          </div>
        </div>
      )}

      {(data.proposals?.length ?? 0) > 0 && (
        <div className="rounded-sm border border-blue-200 bg-blue-50 p-3 dark:border-blue-800 dark:bg-blue-950/30">
          <h3 className="text-xl font-semibold text-blue-950 dark:text-blue-100">{c.proposalsTitle}</h3>
          <p className="text-sm text-blue-900 dark:text-blue-200">{c.proposalsHint}</p>
          <ul className="mt-2 space-y-2">
            {data.proposals!.map(p => (
              <li key={p.arrangementId} className="flex flex-wrap items-center gap-2 text-sm text-blue-950 dark:text-blue-100">
                <span><span className="font-medium">{p.reference}</span> — {p.prestataireNom} <span className="text-sm">({c.proposedBy.replace('{name}', p.ownerNom)})</span></span>
                {data.isAdmin && (
                  <span className="flex gap-2">
                    <button type="button" className="btn-primary text-sm" disabled={busy} onClick={() => void decide(p.arrangementId, 'CONFIRM')}>{c.confirm}</button>
                    <button type="button" className="btn-secondary text-sm" disabled={busy} onClick={() => void decide(p.arrangementId, 'REJECT')}>{c.reject}</button>
                  </span>
                )}
              </li>
            ))}
          </ul>
        </div>
      )}

      {canManage && (
        <details className="mb-2" open={data.tiers.length === 0 || undefined}>
          <summary className="cursor-pointer text-sm font-medium text-ebios-700 dark:text-ebios-300">{t.tierImport.ouvrir}</summary>
          <div className="mt-2"><TierImportPanel onImported={() => void load()} /></div>
        </details>
      )}

      {canManage && (
        <details className="mb-2">
          <summary className="cursor-pointer text-sm text-gray-700 dark:text-gray-200">{t.usageImport.ouvrir}</summary>
          <div className="mt-2"><TierUsageImportPanel onImported={() => void load()} /></div>
        </details>
      )}

      {canManage && (
        <form className="grid gap-2 sm:grid-cols-[2fr_2fr_1fr_auto] sm:items-end" onSubmit={e => { e.preventDefault(); if (form.nom.trim()) void create({ nom: form.nom, lei: form.lei || null, ...(form.pays ? { pays: form.pays } : {}) }) }}>
          <label className="text-sm font-medium text-gray-700 dark:text-gray-200">{c.formName}
            <input aria-label={c.formName} className="input mt-1 block w-full text-sm" value={form.nom} onChange={e => setForm(f => ({ ...f, nom: e.target.value }))} maxLength={200} />
          </label>
          <label className="text-sm font-medium text-gray-700 dark:text-gray-200">{c.formLei}
            <input aria-label={c.formLei} className="input mt-1 block w-full text-sm" value={form.lei} onChange={e => setForm(f => ({ ...f, lei: e.target.value }))} maxLength={24} />
          </label>
          <label className="text-sm font-medium text-gray-700 dark:text-gray-200">{c.formCountry}
            <input aria-label={c.formCountry} className="input mt-1 block w-full text-sm" value={form.pays} onChange={e => setForm(f => ({ ...f, pays: e.target.value.toUpperCase() }))} maxLength={2} placeholder={c.formCountryPh} />
          </label>
          <button type="submit" className="btn-primary text-sm" disabled={busy || !form.nom.trim()}>{c.create}</button>
        </form>
      )}

      {data.tiers.length === 0
        ? <div className="py-6 text-center text-base text-gray-600 dark:text-gray-300"><Illustration id="V19" />{c.empty}</div>
        : (
          <div>
            {/* Lot T2 : export Excel des évaluations d'usages (organisation, ou groupe pour une tête de groupe). */}
            <div className="mb-3 flex flex-wrap items-center gap-x-4 gap-y-2">
              <Recherche valeur={recherche} onChange={setRecherche} label={t.search} />
              <label className="inline-flex min-h-6 items-center gap-1.5 text-sm text-gray-700 pointer-coarse:min-h-11 dark:text-gray-200"><input type="checkbox" checked={seulsExposes} onChange={e => setSeulsExposes(e.target.checked)} />{c.filtreExposes}</label>
              <label className="inline-flex min-h-6 items-center gap-1.5 text-sm text-gray-700 pointer-coarse:min-h-11 dark:text-gray-200"><input type="checkbox" checked={seulsPci} onChange={e => setSeulsPci(e.target.checked)} />{c.filtrePci}</label>
              <a href={`/api/tier-registry/export?lang=${locale}`} download className="btn-secondary text-sm sm:ml-auto">{t.tierEval.exporter}</a>
            </div>
            <table role="table" aria-label={c.title} className="block w-full text-sm xl:table">
              <thead role="rowgroup" className="hidden text-left text-sm text-gray-600 xl:table-header-group dark:text-gray-300"><tr role="row">{[c.colName, c.colCoverage, c.colArrangements, c.colAnalyses, t.tierEval.colNiveau, t.tierEval.colConcentration].map(x => <th key={x} role="columnheader" scope="col" className={enTete}>{x}</th>)}<th role="columnheader" scope="col" className={enTete}><span className="sr-only">{c.offersAndUsages}</span></th></tr></thead>
              <tbody role="rowgroup" className="block xl:table-row-group">{visibles.map(tier => (
                <Fragment key={tier.id}>
                  <tr role="row" className="block border-t border-gray-200 py-3 xl:table-row xl:py-0 dark:border-gray-800">
                    <td role="cell" className={`${cellule} font-medium text-gray-900 dark:text-gray-100`}>
                      <button type="button" id={`entite-${tier.id}`} className="min-h-6 text-left text-base text-ebios-700 wrap-break-word hover:underline pointer-coarse:min-h-11 dark:text-ebios-300" aria-haspopup="dialog" aria-expanded={open === tier.id} aria-label={c.ouvrir.replace('{name}', tier.nom)} onClick={() => basculer(tier.id)}>{tier.nom}</button>
                      {tier.pays && <span className="block text-sm font-normal text-gray-600 dark:text-gray-300">{tier.pays}</span>}
                      {tier.lei && <span className="block text-sm font-normal text-gray-600 dark:text-gray-300">{c.colLei} <span className="font-mono break-all">{tier.lei}</span></span>}
                    </td>
                    <td role="cell" className={cellule}>{intitule(c.colCoverage)}<span className="inline-block rounded-full bg-gray-100 px-2 py-0.5 text-sm text-gray-800 xl:whitespace-nowrap dark:bg-gray-800 dark:text-gray-100">{c.coverage[tier.coverage]}</span></td>
                    <td role="cell" className={`${cellule} text-gray-700 dark:text-gray-200`}>{intitule(c.colArrangements)}{tier.arrangements.map(a => a.reference).join(', ') || '—'}</td>
                    <td role="cell" className={`${cellule} text-gray-700 dark:text-gray-200`}>{intitule(c.colAnalyses)}{tier.analysesCount}</td>
                    <td role="cell" className={cellule}>
                      {intitule(t.tierEval.colNiveau)}
                      {tier.evaluation?.pire ? <span className={`inline-block rounded-full px-2 py-0.5 whitespace-nowrap ${ZONE_BADGE[tier.evaluation.pire.zone]}`}>{niveauTexte(tier.evaluation.pire)}</span> : <span className="text-gray-600 dark:text-gray-300">{t.tierEval.nonEvalue}</span>}
                      {tier.evaluation?.groupe && (
                        <details className="mt-1">
                          <summary className="cursor-pointer text-sm text-ebios-700 dark:text-ebios-300">{t.tierEval.groupe.replace('{niveau}', tier.evaluation.groupe.pire ? niveauTexte(tier.evaluation.groupe.pire) : t.tierEval.nonEvalue)}</summary>
                          <ul className="mt-1 space-y-1" aria-label={t.tierEval.parOrganisation.replace('{name}', tier.nom)}>
                            {tier.evaluation.groupe.parOrganisation.map(o => (
                              <li key={o.organizationId} className="text-sm text-gray-700 dark:text-gray-200">{o.organisation} : {o.synthese ? <span className={`rounded-full px-1.5 py-0.5 ${ZONE_BADGE[o.synthese.zone]}`}>{niveauTexte(o.synthese)}</span> : t.tierEval.nonEvalue} <span className="text-gray-600 dark:text-gray-300">({t.tierEval.nbUsages.replace('{n}', String(o.usages))})</span></li>
                            ))}
                          </ul>
                        </details>
                      )}
                    </td>
                    <td role="cell" className={`${cellule} text-gray-700 dark:text-gray-200`}>{intitule(t.tierEval.colConcentration)}<span>{tier.evaluation ? t.tierEval.concentration.replace('{u}', String(tier.evaluation.concentration.usagesCritiques)).replace('{p}', String(tier.evaluation.concentration.processusCritiques)) + ((tier.evaluation.concentration.exposesCritiques ?? 0) > 0 ? t.tierEval.concentrationExposes.replace('{e}', String(tier.evaluation.concentration.exposesCritiques)) : '') : '—'}</span></td>
                    <td role="cell" className={`${cellule} xl:text-right`}>
                      <div className="flex flex-wrap gap-2 xl:justify-end xl:flex-nowrap">
                        {canManage && data.tiers.length > 1 && <button type="button" className="btn-secondary text-sm whitespace-nowrap" aria-expanded={mergeFrom === tier.id} aria-label={`${c.merge} — ${tier.nom}`} onClick={() => ouvrirFusion(tier)}>{c.merge}</button>}
                        <button type="button" className="btn-secondary text-sm whitespace-nowrap" aria-haspopup="dialog" aria-expanded={open === tier.id} aria-label={`${c.offersAndUsages} — ${tier.nom}`} onClick={() => basculer(tier.id)}>{c.offersAndUsages}</button>
                      </div>
                    </td>
                  </tr>
                  {mergeFrom === tier.id && (
                    <tr role="row" className="block xl:table-row"><td role="cell" colSpan={7} className="block px-2 pb-3 xl:table-cell">
                      <div className="rounded-sm border border-amber-200 bg-amber-50 p-3 text-sm text-amber-950 dark:border-amber-800 dark:bg-amber-950/30 dark:text-amber-100">
                        <p>{c.mergeHint.replace('{name}', tier.nom)}</p>
                        <label className="mt-2 block text-sm font-medium">{c.mergeInto}
                          <select aria-label={c.mergeInto} className="input mt-1 block w-full text-sm sm:w-80" value={mergeTarget} onChange={e => void previewMerge(tier.id, e.target.value)}>
                            <option value="">—</option>{data.tiers.filter(x => x.id !== tier.id).map(x => <option key={x.id} value={x.id}>{x.nom}</option>)}
                          </select>
                        </label>
                        {mergePreview && (
                          <div data-testid="merge-preview" className="mt-2 text-sm">
                            {mergePreview.ok && mergePreview.groupAdmin && (mergePreview.counts.organizations ?? 0) > 0 && <p role="status" className="mb-1 font-medium">{c.mergeGroup.replace('{n}', String(mergePreview.counts.organizations))}</p>}
                            {mergePreview.ok
                              ? <p>{c.mergeMoves.replace('{arr}', String(mergePreview.counts.arrangements)).replace('{pp}', String(mergePreview.counts.parties)).replace('{svc}', String(mergePreview.counts.services)).replace('{use}', String(mergePreview.counts.usages))}</p>
                              : <p role="alert">{(c.mergeBlocked as Record<string, string>)[mergePreview.error ?? ''] ?? c.errors.failed}</p>}
                          </div>
                        )}
                        {mergePreview?.ok && <div className="mt-2 flex gap-2"><button type="button" className="btn-primary text-sm" disabled={busy} onClick={() => void confirmMerge()}>{c.mergeConfirm}</button><button type="button" className="btn-secondary text-sm" onClick={() => setMergeFrom(null)}>{c.cancel}</button></div>}
                      </div>
                    </td></tr>
                  )}
                </Fragment>))}</tbody>
            </table>
            {visibles.length === 0 && <p role="status" className="py-4 text-center text-sm text-gray-600 dark:text-gray-300">{t.auditInterne.filtreAucun}</p>}
          </div>
        )}

      {services.length > 0 && (
        <ImportServicesTiers services={services} canManage={canManage} busy={busy}
          onRattacher={(ids, tierId) => void rattacher(ids, tierId)}
          onCreer={sv => void create({ nom: sv.nom, linkPartieIds: sv.aRattacher })} />
      )}

      {data.unlinkedArrangements.length > 0 && (
        <div>
          <h3 className="text-xl font-semibold text-gray-900 dark:text-gray-100">{c.toLinkTitle.replace('{n}', String(data.unlinkedArrangements.length))}</h3>
          <p className="text-sm text-gray-600 dark:text-gray-300">{c.toLinkHint}</p>
          {canManage && certainMatches(data.unlinkedArrangements).length > 0 && (
            <button type="button" className="btn-secondary mt-2 text-sm" disabled={busy} onClick={() => void linkCertain(certainMatches(data.unlinkedArrangements))}>{c.linkCertain.replace('{n}', String(certainMatches(data.unlinkedArrangements).length))}</button>
          )}
          <ul className="mt-2 space-y-2">
            {data.unlinkedArrangements.map(a => (
              <li key={a.id} className="rounded-sm border border-gray-200 p-2 text-sm dark:border-gray-700">
                <p className="text-gray-900 dark:text-gray-100"><span className="font-medium">{a.reference}</span> — {a.prestataireNom}{a.lei && <span className="ml-2 font-mono text-sm text-gray-500">{a.lei}</span>}</p>
                {canManage && (
                  <div className="mt-1 flex flex-wrap items-center gap-2">
                    {a.candidates.map(x => (
                      <span key={x.tierId} className="inline-flex items-center gap-1">
                        <button type="button" className="btn-secondary text-sm" disabled={busy} onClick={() => void link(a.id, x.tierId)}>{c.linkTo.replace('{name}', x.nom)}</button>
                        <span className="text-sm text-gray-500">({reasonLabel(x.reason)})</span>
                      </span>
                    ))}
                    <button type="button" className="btn-secondary text-sm" disabled={busy} onClick={() => void create({ nom: a.prestataireNom, lei: a.lei, linkArrangementIds: [a.id] })}>{c.createFrom}</button>
                  </div>
                )}
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
    {fiche && (
      <VoletDetail key={fiche.id} largeur="large" titre={fiche.nom} onClose={fermerFiche}
        sousTitre={[c.coverage[fiche.coverage], fiche.pays, fiche.lei && `${c.colLei} ${fiche.lei}`].filter(Boolean).join(' · ')}>
        <div className="space-y-6">
          {messages}
          <EntiteLiens tier={fiche} services={services} contrats={fiche.arrangements} contratsLibres={data.unlinkedArrangements}
            canManage={canManage} busy={busy} onRattacher={(ids, tierId) => void rattacher(ids, tierId)} onContrat={(id, tierId) => void link(id, tierId)} />
          <TierDetailPanel tierId={fiche.id} onChange={() => void load()} onSaisie={signalerSaisie} />
        </div>
        {confirmeFermeture && (
          <ConfirmDialog title={c.quitterTitre} message={c.quitterTexte} confirmLabel={c.quitterOk} variant="warning" icon={<AlertTriangle size={24} aria-hidden="true" />}
            onCancel={() => setConfirmeFermeture(false)} onConfirm={() => { setConfirmeFermeture(false); setOpen(null) }} />
        )}
      </VoletDetail>
    )}
    </>
  )
}
