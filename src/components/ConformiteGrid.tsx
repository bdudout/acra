'use client'

// ─── Grille d'évaluation de conformité (contrôle par contrôle) ────────────────
//
// Pour chaque contrôle d'un référentiel : choix du statut (conforme / partiel /
// non conforme / n/a), commentaire, et — sur un écart — un TRAITEMENT (plan
// d'action / dérogation / acceptation), géré via TraitementPopover.
//
// Deux contextes optionnels changent le comportement des écarts :
//   • traitementCtx (socle org) : ouvre le popover pour créer/rattacher/promouvoir
//     un vrai traitement ; la grille charge alors les PlanAction rattachés au
//     contrôle (lien CONFORMITE) pour permettre l'ÉDITION EN PLACE (PlanActionEditor)
//     et le bouton « Clore l'action » (passe le contrôle conforme) ;
//   • derogationCtx (analyse) : demande rapide de dérogation sur une non-conformité.
//
// Deep-link : `?ctrl=<ref>` (ex. « Modifier » depuis /actions) → défilement +
// surlignage temporaire du contrôle visé.

import { IdCard } from 'lucide-react'
import { formatDate } from '@/lib/format'
import { useEffect, useMemo, useState, type ReactNode } from 'react'
import { useSearchParams } from 'next/navigation'
import { useTranslation } from '@/lib/i18n/context'
import { apiErrorMessage } from '@/lib/api-error'
import type { ConstatSurExigence } from '@/lib/conformite-constats'
import type { FrameworkControl } from '@/lib/frameworks-data'
import {
  CONFORMITE_STATUTS,
  CONFORMITE_TRAITEMENTS,
  conformiteStats,
  deriveNonConformites,
  type ConformiteEntry,
  type ConformiteStatut,
  type ConformiteTraitement,
} from '@/lib/conformite'
import { etatDerogation, type DerogationStatut } from '@/lib/derogation'
import { typeForEntryTag } from '@/lib/conformite-traitement'
import TraitementPopover, { type ExistingTraitement } from '@/components/TraitementPopover'
import PlanActionEditor, { type PlanActionEditValue } from '@/components/PlanActionEditor'

interface Props {
  controles: FrameworkControl[]
  entries: ConformiteEntry[]
  onChange: (entries: ConformiteEntry[]) => void
  readOnly?: boolean
  /** Contexte dérogations : permet de déroger un contrôle non-conforme depuis la
   *  grille (bouton « Déroger » + badges). La grille vérifie elle-même que la
   *  fonctionnalité est active pour l'organisation (via l'API). */
  derogationCtx?: { analyseId: string; referentiel: string }
  /** Contexte traitements réels (socle org) : choisir « plan/dérogation/acceptation »
   *  crée/rattache un vrai ConformiteTraitement (multi-exigences). */
  traitementCtx?: { orgId: string; referentiel: string; entite: string }
  /** Notifie le parent (registre) après création/rattachement d'un traitement. */
  onTraitementsChanged?: () => void
  /** Affiche le catalogue de vulnérabilités (écarts) — pertinent en analyse, pas en socle pur. */
  showVulnCatalog?: boolean
  /** Ce que constatent le contrôle permanent et l'audit, par exigence (page de conformité). */
  constats?: Map<string, ConstatSurExigence>
  /** Page dédiée (socle) : liste sans défilement interne, textes et boutons plus grands. L'atelier 1 garde la zone défilante. */
  pleineHauteur?: boolean
  /** Contenu placé entre les compteurs et la recherche (historique, registre des traitements). */
  apresStatistiques?: ReactNode
}

/** État dérogation d'un contrôle, dérivé de la liste des dérogations de l'analyse. */
type DerogEtat = 'ACTIVE' | 'EN_REVUE' | null

const STATUT_STYLE: Record<ConformiteStatut, { on: string; dot: string }> = {
  conforme:     { on: 'bg-green-700 text-white border-green-700',   dot: 'bg-green-500' },
  partiel:      { on: 'bg-amber-700 text-white border-amber-700',   dot: 'bg-amber-500' },
  non_conforme: { on: 'bg-red-600 text-white border-red-600',       dot: 'bg-red-500' },
  na:           { on: 'bg-gray-600 text-white border-gray-600',     dot: 'bg-gray-300' },
}

/**
 * Grille de conformité au référentiel (atelier 1). Affichée si la fonctionnalité
 * est activée (OrganizationConfig.conformiteActive). Les non-conformités dérivées
 * forment le catalogue de vulnérabilités (cf. lib/conformite.ts).
 */
export default function ConformiteGrid({ controles, entries, onChange, readOnly = false, derogationCtx, traitementCtx, onTraitementsChanged, showVulnCatalog = true, constats, pleineHauteur = false, apresStatistiques }: Props) {
  const { t, locale } = useTranslation()
  const [search, setSearch] = useState('')

  // Deep-link vers un contrôle précis (ex. « Modifier » d'une action de conformité
  // depuis /actions → ?ctrl=<ref>) : défilement + surlignage temporaire.
  const searchParams = useSearchParams()
  const targetCtrl = searchParams.get('ctrl')
  const [highlight, setHighlight] = useState<string | null>(null)
  useEffect(() => {
    if (!targetCtrl) return
    const el = document.getElementById(`ctrl-${targetCtrl}`)
    if (!el) return
    el.scrollIntoView({ behavior: 'smooth', block: 'center' })
    setHighlight(targetCtrl)
    const timer = setTimeout(() => setHighlight(null), 2600)
    return () => clearTimeout(timer)
  }, [targetCtrl])

  // Traitements réels (socle org) : liste chargée + popover création/rattachement.
  const [traitements, setTraitements] = useState<ExistingTraitement[]>([])
  const [popover, setPopover] = useState<{ ref: string; type: import('@/lib/conformite-traitement').TraitementType } | null>(null)
  async function reloadTraitements() {
    if (!traitementCtx) return
    const qs = `referentiel=${encodeURIComponent(traitementCtx.referentiel)}&entite=${encodeURIComponent(traitementCtx.entite)}`
    const res = await fetch(`/api/organizations/${traitementCtx.orgId}/conformite/traitements?${qs}`).then(r => r.ok ? r.json() : null).catch(() => null)
    const rows = Array.isArray(res?.traitements) ? res.traitements : []
    setTraitements(rows.map((x: { id: string; type: string; intitule: string; refs: unknown; description?: string | null; responsable?: string | null; echeance?: string | null; statut?: string; niveauRisqueMaintenu?: boolean; niveauRisque?: string | null }) => ({
      id: x.id, type: x.type, intitule: x.intitule, refs: Array.isArray(x.refs) ? x.refs as string[] : [],
      description: x.description ?? null, responsable: x.responsable ?? null,
      echeance: x.echeance ?? null, statut: x.statut, niveauRisqueMaintenu: x.niveauRisqueMaintenu, niveauRisque: x.niveauRisque ?? null,
    })))
  }
  useEffect(() => { reloadTraitements() }, [traitementCtx?.orgId, traitementCtx?.referentiel, traitementCtx?.entite]) // eslint-disable-line react-hooks/exhaustive-deps

  // Plans d'action RÉELS (PlanAction) rattachés à un contrôle de ce référentiel
  // (lien CONFORMITE) → indexés par ref, pour l'édition en place au niveau du contrôle.
  const [paByRef, setPaByRef] = useState<Map<string, PlanActionEditValue>>(new Map())
  const [editingRef, setEditingRef] = useState<string | null>(null)
  async function reloadPlanActions() {
    if (!traitementCtx) return
    const res = await fetch(`/api/organizations/${traitementCtx.orgId}/plans-actions?type=CONFORMITE&targetId=${encodeURIComponent(traitementCtx.referentiel)}`)
      .then(r => r.ok ? r.json() : null).catch(() => null)
    const plans: Array<{ id: string; titre: string; porteur: string | null; echeance: string | null; priorite: string; statut: string; liens?: { type: string; targetId: string; ref?: string | null; enAttente?: boolean }[] }> = Array.isArray(res?.plans) ? res.plans : []
    const m = new Map<string, PlanActionEditValue>()
    for (const p of plans) {
      const lien = (p.liens ?? []).find(l => l.type === 'CONFORMITE' && l.targetId === traitementCtx.referentiel && l.ref && !l.enAttente)
      if (lien?.ref && !m.has(lien.ref)) m.set(lien.ref, { id: p.id, titre: p.titre, porteur: p.porteur, echeance: p.echeance, priorite: p.priorite, statut: p.statut })
    }
    setPaByRef(m)
  }
  useEffect(() => { reloadPlanActions() }, [traitementCtx?.orgId, traitementCtx?.referentiel]) // eslint-disable-line react-hooks/exhaustive-deps
  const sLabels = t.conformite.statuts as Record<string, string>
  const d = t.derogations

  // ── Dérogations : état par contrôle + création rapide depuis la grille ──
  const [derogActive, setDerogActive] = useState(false) // feature active pour l'org ?
  const [derogByRef, setDerogByRef] = useState<Map<string, DerogEtat>>(new Map())
  const [derogFormRef, setDerogFormRef] = useState<string | null>(null) // formulaire ouvert sur ce contrôle
  const [derogMotif, setDerogMotif] = useState('')
  const [derogMesures, setDerogMesures] = useState('')
  const [derogDuree, setDerogDuree] = useState('')
  const [dureeDefaut, setDureeDefaut] = useState(180)
  const [dureeMax, setDureeMax] = useState(365)
  const [derogBusy, setDerogBusy] = useState(false)
  const [derogError, setDerogError] = useState<string | null>(null)

  async function reloadDerogations() {
    if (!derogationCtx) return
    const res = await fetch(`/api/analyses/${derogationCtx.analyseId}/derogations`)
    if (!res.ok) return
    const data = await res.json()
    setDerogActive(Boolean(data.config?.active))
    if (typeof data.config?.dureeDefautJours === 'number') setDureeDefaut(data.config.dureeDefautJours)
    if (typeof data.config?.dureeMaxJours === 'number') setDureeMax(data.config.dureeMaxJours)
    const alerte = typeof data.config?.alerteJours === 'number' ? data.config.alerteJours : 30
    const m = new Map<string, DerogEtat>()
    for (const x of (data.derogations ?? []) as { portee: string; referentiel: string | null; ref: string | null; statut: DerogationStatut; dateFin: string | null }[]) {
      if (x.portee !== 'CONTROLE' || x.referentiel !== derogationCtx.referentiel || !x.ref) continue
      const etat = etatDerogation({ statut: x.statut, dateFin: x.dateFin }, alerte)
      if (etat === 'ACTIVE' || etat === 'EXPIRE_BIENTOT') { m.set(x.ref, 'ACTIVE'); continue }
      if ((x.statut === 'DEMANDEE' || x.statut === 'DOUBLE_REGARD' || x.statut === 'VALIDATION_METIER') && m.get(x.ref) !== 'ACTIVE') m.set(x.ref, 'EN_REVUE')
    }
    setDerogByRef(m)
  }
  useEffect(() => { reloadDerogations() }, [derogationCtx?.analyseId, derogationCtx?.referentiel]) // eslint-disable-line react-hooks/exhaustive-deps

  // Demande minimale : intitulé auto-généré, seuls motif + mesures compensatoires à saisir.
  async function submitDerogation(c: FrameworkControl) {
    if (!derogationCtx) return
    setDerogBusy(true); setDerogError(null)
    const res = await fetch(`/api/analyses/${derogationCtx.analyseId}/derogations`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        portee: 'CONTROLE',
        referentiel: derogationCtx.referentiel,
        ref: c.ref,
        intitule: `${d.autoTitle} — ${c.ref} · ${c.nom}`.slice(0, 255),
        motif: derogMotif,
        mesuresCompensatoires: derogMesures,
        dureeJours: derogDuree ? Number(derogDuree) : undefined,
      }),
    })
    const data = await res.json().catch(() => ({}))
    setDerogBusy(false)
    if (!res.ok) { setDerogError((d.errors as Record<string, string>)[data.error] ?? apiErrorMessage(data.error, t, 'Erreur')); return }
    setDerogFormRef(null); setDerogMotif(''); setDerogMesures(''); setDerogDuree('')
    reloadDerogations()
  }

  const byRef = useMemo(() => {
    const m = new Map<string, ConformiteEntry>()
    for (const e of entries) m.set(e.ref, e)
    return m
  }, [entries])

  const stats = useMemo(() => conformiteStats(entries, controles.length), [entries, controles.length])
  const nonConformites = useMemo(() => deriveNonConformites(entries), [entries])

  const filtered = useMemo(() => {
    const q = search.toLowerCase().trim()
    if (!q) return controles
    return controles.filter(c =>
      c.ref.toLowerCase().includes(q) || c.nom.toLowerCase().includes(q) || (c.description ?? '').toLowerCase().includes(q)
    )
  }, [controles, search])

  function setStatut(ref: string, statut: ConformiteStatut) {
    if (readOnly) return
    const next = entries.filter(e => e.ref !== ref)
    const prev = byRef.get(ref)
    let commentaire = prev?.commentaire
    if (statut === 'na' && !commentaire?.trim()) {
      commentaire = window.prompt(t.conformite.naJustification)?.trim()
      if (!commentaire) return
    }
    const ecart = statut === 'partiel' || statut === 'non_conforme'
    next.push({
      ref, statut,
      ...(commentaire ? { commentaire } : {}),
      ...(ecart && prev?.traitement ? { traitement: prev.traitement } : {}),
    })
    onChange(next)
  }

  // Applique en un clic le constat du contrôle permanent / de l'audit : l'exigence passe en
  // « non conforme », l'origine est consignée dans le commentaire (traçabilité de la décision).
  function appliquerConstat(ref: string) {
    if (readOnly) return
    const prev = byRef.get(ref)
    const trace = t.conformiteConstats.autoComment.replace('{date}', new Date().toLocaleDateString(locale))
    const commentaire = prev?.commentaire?.trim() ? `${prev.commentaire.trim()} — ${trace}` : trace
    onChange([...entries.filter(e => e.ref !== ref), { ref, statut: 'non_conforme', commentaire, ...(prev?.traitement ? { traitement: prev.traitement } : {}) }])
  }

  function setComment(ref: string, commentaire: string) {
    if (readOnly) return
    const prev = byRef.get(ref)
    const statut = prev?.statut ?? 'non_conforme'
    if (statut === 'na' && !commentaire.trim()) return
    const ecart = statut === 'partiel' || statut === 'non_conforme'
    const next = entries.filter(e => e.ref !== ref)
    next.push({
      ref, statut,
      ...(commentaire.trim() ? { commentaire } : {}),
      ...(ecart && prev?.traitement ? { traitement: prev.traitement } : {}),
    })
    onChange(next)
  }

  // Traitement de l'écart (partiel/non conforme) : clic = sélection, re-clic = retrait.
  function setTraitement(ref: string, traitement: ConformiteTraitement) {
    if (readOnly) return
    const prev = byRef.get(ref)
    if (!prev || (prev.statut !== 'partiel' && prev.statut !== 'non_conforme')) return
    const next = entries.filter(e => e.ref !== ref)
    const nextTr = prev.traitement === traitement ? undefined : traitement
    next.push({ ...prev, ...(nextTr ? { traitement: nextTr } : {}), ...(nextTr ? {} : {}) })
    if (!nextTr) delete (next[next.length - 1] as { traitement?: unknown }).traitement
    onChange(next)
  }

  // Applique une étiquette de traitement sans bascule (après création/rattachement réel).
  function forceTraitement(ref: string, traitement: ConformiteTraitement) {
    const prev = byRef.get(ref)
    if (!prev || (prev.statut !== 'partiel' && prev.statut !== 'non_conforme')) return
    onChange([...entries.filter(e => e.ref !== ref), { ...prev, traitement }])
  }

  const plein = pleineHauteur
  const Titre = plein ? 'h2' : 'h3'
  // Pastilles de traitement : taille historique dans l'atelier, texte de 14 px et cible tactile sur la page dédiée.
  const pastille = plein ? 'inline-flex min-h-8 items-center px-3 py-1 text-sm pointer-coarse:min-h-11' : 'px-2 py-0.5 text-[11px]'
  const compteur = `rounded-lg border border-gray-200 bg-white p-3 dark:border-gray-700 dark:bg-gray-800 ${plein ? '' : 'text-center'}`
  const legende = plein ? 'text-sm text-gray-600 hyphens-auto wrap-break-word' : 'text-xs text-gray-500 dark:text-gray-400'

  return (
    <div>
      <Titre className={plein ? 'mb-1 text-xl font-semibold text-gray-900' : 'font-semibold text-gray-800 mb-1'}>{t.conformite.gridTitle}</Titre>
      <p className={`mb-3 ${plein ? 'text-base text-gray-600' : 'text-xs text-gray-500'}`}>{t.conformite.gridIntro}</p>

      {/* Statistiques */}
      <div className="grid grid-cols-3 gap-3 mb-4">
        <div className={compteur}>
          <div className="text-2xl font-bold text-ebios-700 dark:text-ebios-300">{stats.tauxConformite}%</div>
          <div className={legende}>{t.conformite.statTaux}</div>
        </div>
        <div className={compteur}>
          <div className="text-2xl font-bold text-gray-800 dark:text-gray-100">{stats.evalues}/{stats.total}</div>
          <div className={legende}>{t.conformite.statEvalues}</div>
        </div>
        <div className={compteur}>
          <div className="text-2xl font-bold text-red-600 dark:text-red-400">{nonConformites.length}</div>
          <div className={legende}>{t.conformite.statNonConf}</div>
        </div>
      </div>

      {apresStatistiques && <div className="mb-6 space-y-3">{apresStatistiques}</div>}

      <input
        type="text"
        value={search}
        onChange={e => setSearch(e.target.value)}
        placeholder={t.conformite.searchPh}
        aria-label={t.conformite.searchPh}
        className={`input w-full mb-3 ${plein ? 'text-base' : 'text-sm'}`}
      />

      {/* Grille */}
      <div className={plein ? 'space-y-2' : 'space-y-2 max-h-112 overflow-y-auto pr-1'}>
        {filtered.map(c => {
          const entry = byRef.get(c.ref)
          const showComment = entry && (entry.statut === 'partiel' || entry.statut === 'non_conforme')
          return (
            <div key={c.ref} id={`ctrl-${c.ref}`}
              className={`rounded-lg border bg-white p-3 scroll-mt-28 transition-shadow dark:bg-gray-800 ${highlight === c.ref ? 'border-ebios-400 ring-2 ring-ebios-400/60' : 'border-gray-200 dark:border-gray-700'}`}>
              <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                <div className="min-w-0">
                  <p className={`font-medium text-gray-800 dark:text-gray-100 ${plein ? 'text-base' : 'text-sm'}`}>
                    <span className={`mr-1.5 ${plein ? 'text-gray-600' : 'text-gray-500 dark:text-gray-400'}`}>{c.ref}</span><span>{c.nom}</span>
                  </p>
                  <p className="text-xs text-gray-500 dark:text-gray-400 mt-0.5 line-clamp-2">{c.description}</p>
                  {(() => {
                    const k = constats?.get(c.ref)
                    if (!k) return null
                    const cc = t.conformiteConstats
                    const tone = k.statut === 'ANOMALIE' ? 'bg-red-50 text-red-800 dark:bg-red-500/10 dark:text-red-200' : k.statut === 'CONFORME' ? 'bg-green-50 text-green-800 dark:bg-green-500/10 dark:text-green-200' : 'bg-amber-50 text-amber-800 dark:bg-amber-500/10 dark:text-amber-200'
                    return <p data-testid="constat-exigence" className={`mt-1 inline-block rounded-sm px-1.5 py-0.5 ${plein ? 'text-sm' : 'text-[11px]'} ${tone}`}>
                      {cc.statuts[k.statut as 'ANOMALIE' | 'CONFORME' | 'PARTIEL']} — {cc.detail.replace('{c}', String(k.nbControles)).replace('{a}', String(k.nbAnomaliesAudit)).replace('{q}', String(k.nbAnomaliesControle ?? 0))}
                      {k.divergent && <strong className="ml-1">· {cc.divergent}</strong>}
                      {k.divergent && !readOnly && <button type="button" className="ml-2 underline" onClick={() => appliquerConstat(c.ref)}>{cc.appliquer}</button>}
                    </p>
                  })()}
                </div>
                <div className="flex gap-1 flex-wrap sm:shrink-0 sm:justify-end">
                  {CONFORMITE_STATUTS.map(s => {
                    const active = entry?.statut === s
                    return (
                      <button
                        key={s}
                        type="button"
                        disabled={readOnly}
                        aria-pressed={active}
                        onClick={() => setStatut(c.ref, s)}
                        className={`${plein ? 'min-h-9 px-3 py-1 text-sm pointer-coarse:min-h-11' : 'px-2 py-1 text-xs'} rounded font-medium border transition-colors ${
                          active ? STATUT_STYLE[s].on : `bg-white ${plein ? 'text-gray-700' : 'text-gray-500'} border-gray-300 hover:border-gray-400 dark:bg-gray-900 dark:text-gray-300 dark:border-gray-600`
                        }`}
                      >
                        {sLabels[s] ?? s}
                      </button>
                    )
                  })}
                </div>
              </div>
              {(showComment || entry?.statut === 'na') && (
                <input
                  type="text"
                  value={entry?.commentaire ?? ''}
                  onChange={e => setComment(c.ref, e.target.value)}
                  placeholder={t.conformite.commentPh}
                  aria-label={`${c.ref} — ${t.conformite.commentPh}`}
                  disabled={readOnly}
                  className={`input w-full mt-2 ${plein ? 'text-base' : 'text-xs'}`}
                />
              )}
              {/* Traitement de l'écart : plan d'action / dérogation / acceptation de risque */}
              {showComment && (
                <div className="mt-2 flex flex-wrap items-center gap-1.5">
                  <span className={`mr-0.5 ${plein ? 'text-sm text-gray-600' : 'text-[11px] text-gray-500 dark:text-gray-400'}`}>{t.conformite.traitementLabel} :</span>
                  {CONFORMITE_TRAITEMENTS.map(tr => {
                    const active = entry?.traitement === tr
                    // En contexte socle (traitementCtx) : ouvrir le popover pour créer/rattacher un
                    // vrai traitement ; un re-clic sur l'actif retire l'étiquette. Sinon simple bascule.
                    const onClick = () => {
                      if (!traitementCtx) return setTraitement(c.ref, tr)
                      if (active) return setTraitement(c.ref, tr) // retire l'étiquette
                      // Le contrôle a déjà un plan d'action et on bascule vers un autre
                      // traitement → demander si l'action doit être close (cf. #5).
                      if (entry?.traitement === 'plan_action' && tr !== 'plan_action'
                        && !window.confirm(t.conformite.confirmChangeTraitement)) return
                      setPopover({ ref: c.ref, type: typeForEntryTag(tr) })
                    }
                    return (
                      <button key={tr} type="button" disabled={readOnly} aria-pressed={active} onClick={onClick}
                        className={`${pastille} rounded-full font-medium border transition-colors ${
                          active
                            ? 'bg-ebios-600 text-white border-ebios-600'
                            : `bg-white ${plein ? 'text-gray-700' : 'text-gray-500'} border-gray-300 hover:border-gray-400 dark:bg-gray-800 dark:text-gray-300 dark:border-gray-600`
                        }`}>
                        {(t.conformite.traitements as Record<string, string>)[tr] ?? tr}
                      </button>
                    )
                  })}
                  {/* Modifier le plan d'action rattaché à ce contrôle (édition en place). */}
                  {entry?.traitement === 'plan_action' && !readOnly && paByRef.has(c.ref) && (
                    <button type="button" onClick={() => setEditingRef(editingRef === c.ref ? null : c.ref)}
                      className={`ml-1 ${pastille} rounded-full font-medium border border-ebios-300 text-ebios-700 hover:bg-ebios-50 dark:text-ebios-300 dark:border-ebios-500/50 dark:hover:bg-ebios-500/10`}>
                      ✎ {t.conformite.editerAction}
                    </button>
                  )}
                  {/* Clore l'action : le contrôle passe conforme (l'écart est résolu). */}
                  {entry?.traitement === 'plan_action' && !readOnly && (
                    <button type="button" onClick={() => setStatut(c.ref, 'conforme')}
                      title={t.conformite.cloreActionHint}
                      className={`ml-1 ${pastille} rounded-full font-medium border border-green-600 text-green-700 hover:bg-green-50 dark:text-green-300 dark:border-green-500/50 dark:hover:bg-green-500/10`}>
                      ✓ {t.conformite.cloreAction}
                    </button>
                  )}
                  {/* Dérogation / acceptation soumise à validation (C-5) : pas encore en vigueur. */}
                  {traitementCtx && traitements.some(x => x.statut === 'EN_ATTENTE_VALIDATION' && x.refs.includes(c.ref)) && (
                    <span className={`ml-1 ${pastille} rounded-full font-medium bg-amber-100 text-amber-800 dark:bg-amber-500/15 dark:text-amber-300`}>
                      {(t.conformite.traitementStatuts as Record<string, string>).EN_ATTENTE_VALIDATION}
                    </span>
                  )}
                </div>
              )}
              {/* Éditeur en place du plan d'action rattaché à ce contrôle */}
              {traitementCtx && editingRef === c.ref && paByRef.get(c.ref) && (
                <PlanActionEditor orgId={traitementCtx.orgId} action={paByRef.get(c.ref)!}
                  onSaved={() => { setEditingRef(null); reloadPlanActions(); onTraitementsChanged?.() }}
                  onCancel={() => setEditingRef(null)} />
              )}
              {/* Popover de création / rattachement d'un traitement réel */}
              {traitementCtx && popover?.ref === c.ref && (
                <TraitementPopover
                  orgId={traitementCtx.orgId} referentiel={traitementCtx.referentiel} entite={traitementCtx.entite}
                  controlRef={c.ref} controlNom={c.nom} type={popover.type} existing={traitements}
                  onApplied={(tag) => { forceTraitement(c.ref, tag); setPopover(null); reloadTraitements(); reloadPlanActions(); onTraitementsChanged?.() }}
                  onClose={() => setPopover(null)}
                />
              )}
              {/* Dérogation : badge d'état, ou demande rapide sur une non-conformité */}
              {derogationCtx && derogActive && showComment && (() => {
                const etat = derogByRef.get(c.ref) ?? null
                if (etat === 'ACTIVE') return (
                  <span className="inline-block mt-2 text-[11px] px-2 py-0.5 rounded-full font-medium bg-cyan-100 text-cyan-800 dark:bg-cyan-500/15 dark:text-cyan-300">
                    <IdCard size={15} className="inline align-[-0.15em] mr-1.5" aria-hidden="true" /> {sLabels.deroge ?? 'Dérogé'}
                  </span>
                )
                if (etat === 'EN_REVUE') return (
                  <span className="inline-block mt-2 text-[11px] px-2 py-0.5 rounded-full font-medium bg-amber-100 text-amber-800 dark:bg-amber-500/15 dark:text-amber-300">
                    <IdCard size={15} className="inline align-[-0.15em] mr-1.5" aria-hidden="true" /> {d.filterReview}
                  </span>
                )
                if (readOnly) return null
                if (derogFormRef !== c.ref) return (
                  <button type="button" onClick={() => { setDerogFormRef(c.ref); setDerogError(null) }}
                    className="mt-2 text-xs text-cyan-700 dark:text-cyan-300 hover:underline font-medium">
                    <IdCard size={15} className="inline align-[-0.15em] mr-1.5" aria-hidden="true" /> {d.derogerBtn}
                  </button>
                )
                return (
                  <div className="mt-2 space-y-1.5 p-2.5 rounded-lg bg-cyan-50/60 border border-cyan-200 dark:bg-cyan-500/10 dark:border-cyan-500/40">
                    {derogError && <p className="text-xs text-red-600">{derogError}</p>}
                    <label className="block text-xs text-gray-600 dark:text-gray-300">
                      <span className="block mb-1 font-medium">{d.motif}</span>
                      <textarea value={derogMotif} onChange={e => setDerogMotif(e.target.value)}
                        placeholder={d.motifPlaceholder} rows={2} className="input w-full text-xs" />
                    </label>
                    <label className="block text-xs text-gray-600 dark:text-gray-300">
                      <span className="block mb-1 font-medium">{d.mesuresCompensatoires}</span>
                      <textarea value={derogMesures} onChange={e => setDerogMesures(e.target.value)}
                        placeholder={d.mesuresPlaceholder} rows={2} className="input w-full text-xs" />
                    </label>
                    <div className="flex items-center gap-2 flex-wrap text-xs text-gray-600 dark:text-gray-300">
                      <span className="font-medium">{d.dureeLabel}</span>
                      <input type="number" min={1} max={dureeMax} value={derogDuree}
                        onChange={e => setDerogDuree(e.target.value)}
                        placeholder={String(dureeDefaut)} className="input w-24 text-xs" />
                      <span className="text-gray-500 dark:text-gray-400">{d.dureeMaxHint?.replace('{max}', String(dureeMax))}</span>
                      {(() => { const j = Number(derogDuree || dureeDefaut); return j > 0 ? <span className="ml-1">→ {d.dateFinLabel} : <strong className="text-gray-800 dark:text-gray-100">{formatDate(new Date(Date.now() + j * 86400000).toISOString(), locale)}</strong></span> : null })()}
                    </div>
                    <div className="flex gap-2">
                      <button type="button" disabled={derogBusy} onClick={() => submitDerogation(c)}
                        className="text-xs px-2.5 py-1 rounded-sm bg-cyan-700 hover:bg-cyan-800 text-white font-medium disabled:opacity-50">
                        {d.submit}
                      </button>
                      <button type="button" onClick={() => setDerogFormRef(null)}
                        className="text-xs px-2.5 py-1 rounded-sm text-gray-500 hover:text-gray-700">
                        {d.cancel}
                      </button>
                    </div>
                  </div>
                )
              })()}
            </div>
          )
        })}
      </div>

      {/* Catalogue de vulnérabilités (non-conformités) — masqué hors contexte d'analyse
          (ex. éditeur de socle org : conformité pure, sans lien ateliers 3/4). */}
      {showVulnCatalog && (
      <div className="mt-5 p-4 rounded-lg bg-red-50 border border-red-100">
        <p className="text-sm font-semibold text-red-800 mb-1">{t.conformite.catalogueTitle}</p>
        <p className="text-xs text-gray-500 mb-2">{t.conformite.catalogueIntro}</p>
        {nonConformites.length === 0 ? (
          <p className="text-sm text-gray-500">{t.conformite.catalogueEmpty}</p>
        ) : (
          <ul className="space-y-1">
            {nonConformites.map(nc => {
              const ctl = controles.find(c => c.ref === nc.ref)
              return (
                <li key={nc.ref} className="text-sm text-gray-700 flex gap-2">
                  <span className={`mt-1.5 h-2 w-2 rounded-full shrink-0 ${STATUT_STYLE[nc.statut].dot}`} />
                  <span>
                    <span className="text-gray-500 dark:text-gray-400 mr-1">{nc.ref}</span>
                    {ctl?.nom ?? nc.ref}
                    {nc.commentaire && <span className="text-gray-500"> — {nc.commentaire}</span>}
                  </span>
                </li>
              )
            })}
          </ul>
        )}
      </div>
      )}
    </div>
  )
}
