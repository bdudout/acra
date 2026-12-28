'use client'

// ─── Cartographie des processus ───────────────────────────────────────────────
//
// Arbre des processus métier (buildProcessusTree) avec criticité DORA et
// objectifs de continuité RTO/RPO (lib/processus-dora). Support des scénarios
// (biens supports, DORA). CRUD via /api/.../processus.
// La liste vient d'abord ; le formulaire s'ouvre à la demande (d'office si la liste est vide). Sous 1024 px, une carte par
// processus (tableau-cartes).

import QualiteDonnee from '@/components/QualiteDonnee'
import type { BlocageDemandeValidation } from '@/lib/qualite-demande'
import EnTetePage from '@/components/ui/EnTetePage'
import MenuActions from '@/components/ui/MenuActions'
import { CARTES } from '@/components/tableau-cartes'
import { useModalA11y } from '@/lib/use-modal-a11y'
import { Fragment, useEffect, useMemo, useRef, useState } from 'react'
import { useTranslation } from '@/lib/i18n/context'
import { apiErrorMessage } from '@/lib/api-error'
import { buildProcessusTree, type ProcessusTree } from '@/lib/processus'
import { CRITICITES_DORA, formatDuree, type CriticiteDora } from '@/lib/processus-dora'
import SectorSuggestionsPanel from '@/components/SectorSuggestionsPanel'
import ProcessusImportPanel from '@/components/ProcessusImportPanel'
import RevuePeriodiqueChamp from '@/components/RevuePeriodiqueChamp'
import { champsManquantsProcessus } from '@/lib/processus-completude'
import Illustration from '@/components/ui/Illustration'

interface Processus {
  id: string; parentId: string | null; nom: string; description: string | null
  proprietaire: string | null; criticite: number | null
  criticiteDora: string | null; rtoMinutes: number | null; rpoMinutes: number | null; toleranceImpactMinutes?: number | null
  ordre: number; actif: boolean
  // Revue périodique du BIA (lib/revues).
  derniereRevue?: string | null; createdAt?: string
  /** Qualité de la donnée golden (lot G2c-3). */
  statutQualite?: string; contestee?: boolean
  /** Audit UX B1 : demande de validation en attente et motif de masquage de la demande (API de liste). */
  validationEnAttente?: boolean; blocageDemande?: BlocageDemandeValidation | null
}
type Form = {
  nom: string; parentId: string; proprietaire: string; criticite: string
  criticiteDora: string; rtoHeures: string; rpoHeures: string; toleranceHeures: string; derniereRevue: string
}
const EMPTY: Form = { nom: '', parentId: '', proprietaire: '', criticite: '', criticiteDora: '', rtoHeures: '', rpoHeures: '', toleranceHeures: '', derniereRevue: '' }

// Saisie en heures (usuel pour RTO/RPO) → stockage en minutes ; '' → null.
const heuresToMinutes = (h: string): number | null => {
  const n = Number(h)
  return h.trim() !== '' && Number.isFinite(n) && n >= 0 ? Math.round(n * 60) : null
}
const minutesToHeures = (m: number | null): string => (m == null ? '' : String(m / 60))

// Couleurs des paliers DORA (statique → hors composant).
// Une criticité n'est pas un niveau de risque : ni rouge ni orange.
const DORA_STYLE: Record<CriticiteDora, string> = {
  CRITIQUE: 'bg-ebios-100 text-ebios-800 font-semibold',
  IMPORTANTE: 'bg-ebios-50 text-ebios-800',
  NON_CRITIQUE: 'bg-gray-100 text-gray-700',
}
const CHAMP = 'px-2 py-1.5 min-h-10 rounded-sm border border-gray-300 dark:bg-gray-900 dark:border-gray-600 text-sm'
const LIBELLE = 'flex flex-col gap-1 min-w-0 text-sm font-medium text-gray-700'

export default function ProcessusManager({ canEdit, peutDemanderQualite = false }: { canEdit: boolean; peutDemanderQualite?: boolean }) {
  const [showImport, setShowImport] = useState(false)
  const { t } = useTranslation()
  const p = t.processus
  const [list, setList] = useState<Processus[]>([])
  const [loading, setLoading] = useState(true)
  const [form, setForm] = useState<Form>(EMPTY)
  const [editId, setEditId] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [showForm, setShowForm] = useState(false)
  // Ouvert d'office (liste vide) : le focus n'est pas déplacé au chargement de la page.
  const [dOffice, setDOffice] = useState(false)
  // Panneau en ligne, comme le registre : Échap = « Annuler », focus au premier champ puis rendu au bouton « Ajouter ».
  const ajouterRef = useRef<HTMLButtonElement>(null)
  const nomRef = useRef<HTMLInputElement>(null)
  const focusRetour = useRef(false)
  function fermerFormulaire() { focusRetour.current = true; setDOffice(false); setShowForm(false); setEditId(null); setForm(EMPTY); setError(null) }
  useEffect(() => { if (!showForm && focusRetour.current) { focusRetour.current = false; ajouterRef.current?.focus() } }, [showForm])
  const { dialogProps } = useModalA11y<HTMLDivElement>({ onClose: fermerFormulaire, active: canEdit && showForm && !dOffice, modal: false, initialFocus: nomRef })

  async function reload() {
    const res = await fetch('/api/processus?qualite=1')
    const data = res.ok ? await res.json() : { processus: [] }
    setList(data.processus ?? [])
    setLoading(false)
  }
  useEffect(() => {
    void fetch('/api/processus?qualite=1').then(r => r.ok ? r.json() : { processus: [] }).then((d: { processus?: Processus[] }) => {
      setList(d.processus ?? []); setLoading(false)
      if (!d.processus?.length) { setDOffice(true); setShowForm(true) }
    })
  }, [])

  const tree = useMemo(() => buildProcessusTree(list), [list])
  const aCompleter = useMemo(() => list.filter(x => champsManquantsProcessus(x).length > 0).length, [list])
  // Options de parent (exclut le nœud en édition pour éviter l'auto-parentage évident).
  const parentOptions = useMemo(() => list.filter(x => x.id !== editId), [list, editId])

  function err(code: string) { return (p.errors as Record<string, string>)[code] ?? apiErrorMessage(code, t, code) }

  async function submit() {
    if (!form.nom.trim()) { setError(err('nom_requis')); return }
    setBusy(true); setError(null)
    const payload = {
      nom: form.nom, parentId: form.parentId || null,
      proprietaire: form.proprietaire || null,
      criticite: form.criticite ? Number(form.criticite) : null,
      criticiteDora: form.criticiteDora || null,
      rtoMinutes: heuresToMinutes(form.rtoHeures),
      rpoMinutes: heuresToMinutes(form.rpoHeures),
      toleranceImpactMinutes: heuresToMinutes(form.toleranceHeures),
      derniereRevue: form.derniereRevue,
    }
    const res = await fetch(editId ? `/api/processus/${editId}` : '/api/processus', {
      method: editId ? 'PATCH' : 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    })
    const data = await res.json().catch(() => ({}))
    setBusy(false)
    if (!res.ok) { setError(err(data.error ?? 'erreur')); return }
    // Après un ajout, le formulaire reste ouvert et vidé pour enchaîner ; après une modification, il se ferme.
    if (editId) fermerFormulaire()
    else { setForm(EMPTY); nomRef.current?.focus() }
    reload()
  }

  function startEdit(x: Processus) {
    setEditId(x.id); setDOffice(false); setShowForm(true)
    nomRef.current?.focus() // formulaire déjà ouvert : le ramène à l'écran
    setForm({
      nom: x.nom, parentId: x.parentId ?? '', proprietaire: x.proprietaire ?? '', criticite: x.criticite?.toString() ?? '',
      criticiteDora: x.criticiteDora ?? '', rtoHeures: minutesToHeures(x.rtoMinutes), rpoHeures: minutesToHeures(x.rpoMinutes), toleranceHeures: minutesToHeures(x.toleranceImpactMinutes ?? null),
      derniereRevue: x.derniereRevue ? x.derniereRevue.slice(0, 10) : '',
    })
    setError(null)
  }
  async function remove(id: string) {
    if (!confirm(p.confirmDelete)) return
    await fetch(`/api/processus/${id}`, { method: 'DELETE' })
    if (editId === id) fermerFormulaire()
    reload()
  }

  const duree = (m: number | null | undefined) => m != null ? <span className="whitespace-nowrap">{formatDuree(m, p.dureeUnites)}</span> : <span className="text-gray-600">—</span>
  function renderNodes(nodes: ProcessusTree<Processus>[], depth = 0): React.ReactNode {
    return nodes.map(n => {
      const manquants = champsManquantsProcessus(n)
      const detail = p.aCompleterHint.replace('{champs}', manquants.map(c => p.champs[c]).join(', '))
      return (
        <Fragment key={n.id}>
          <tr className={`${CARTES.tr} hover:bg-gray-50`}>
            <td className={`${CARTES.td} ${CARTES.large} text-gray-900`}>
              <span className="flex gap-2" style={{ paddingLeft: `${Math.min(depth, 6) * 20}px` }}>
                {depth > 0 && <span aria-hidden="true" className="text-gray-600">↳</span>}
                <span className="min-w-0">
                  <span className="block text-base font-medium wrap-break-word">{n.nom}</span>
                  {manquants.length > 0 && <span data-testid="processus-a-completer" className="mt-0.5 inline-block rounded-sm bg-amber-100 px-1.5 py-0.5 text-sm text-amber-800" title={detail} aria-label={detail}>{p.aCompleter}</span>}
                </span>
              </span>
            </td>
            <td data-libelle={p.labels.criticite} className={`${CARTES.td} ${CARTES.libelle} text-gray-700 tabular-nums`}>{n.criticite ?? '—'}</td>
            <td data-libelle="DORA" className={`${CARTES.td} ${CARTES.libelle} text-gray-700`}>
              {n.criticiteDora
                ? <span className={`inline-block rounded-sm px-1.5 py-0.5 ${DORA_STYLE[n.criticiteDora as CriticiteDora] ?? 'bg-gray-100 text-gray-700'}`} title={p.criticiteDoraHint}>{p.fciBadge} · {p.doraLevels[n.criticiteDora as CriticiteDora] ?? n.criticiteDora}</span>
                : p.criticiteDoraNone}
            </td>
            <td data-libelle={p.rtoShort} className={`${CARTES.td} ${CARTES.libelle} text-gray-700`}>{duree(n.rtoMinutes)}</td>
            <td data-libelle={p.rpoShort} className={`${CARTES.td} ${CARTES.libelle} text-gray-700`}>{duree(n.rpoMinutes)}</td>
            <td data-libelle={p.toleranceShort} className={`${CARTES.td} ${CARTES.libelle} text-gray-700`}>{duree(n.toleranceImpactMinutes)}</td>
            <td data-libelle={p.labels.proprietaire} className={`${CARTES.td} ${CARTES.libelle} text-gray-700 wrap-break-word`}>{n.proprietaire ?? '—'}</td>
            <td data-libelle={t.qualiteDonnee.groupe} className={`${CARTES.td} ${CARTES.libelle} ${CARTES.large}`}><QualiteDonnee cibleType="PROCESSUS" cibleId={n.id} statut={n.statutQualite} contestee={n.contestee} enValidation={n.validationEnAttente} blocageDemande={n.blocageDemande} peutDemander={peutDemanderQualite} onChange={() => { void reload() }} /></td>
            {canEdit && <td className={`${CARTES.td} ${CARTES.large} lg:text-right`}>
              <span className="inline-flex items-center gap-1">
                <button type="button" onClick={() => startEdit(n)} className="btn-secondary px-3 py-1.5 text-sm pointer-coarse:min-h-11">{p.edit}</button>
                <MenuActions variante="icone" libelle={t.nav.plusActionsDe.replace('{nom}', n.nom)} actions={[{ libelle: p.delete, danger: true, onSelect: () => remove(n.id) }]} />
              </span>
            </td>}
          </tr>
          {n.enfants.length > 0 && renderNodes(n.enfants, depth + 1)}
        </Fragment>
      )
    })
  }

  return (
    <div>
      <EnTetePage titre={p.title} sousTitre={p.subtitle}
        actions={canEdit && !showForm && <button ref={ajouterRef} type="button" onClick={() => { setEditId(null); setForm(EMPTY); setError(null); setShowForm(true) }} className="btn-primary text-sm pointer-coarse:min-h-11">{p.addTitle}</button>} />
      {canEdit && (
        <div className="mb-4 flex flex-wrap items-start gap-3">
          {/* Un panneau ouvert prend toute la largeur, sous les boutons. */}
          <div className="has-[section]:w-full [&>div]:mb-0"><SectorSuggestionsPanel canCreateProcesses kinds={['PROCESS']} onImported={() => { void reload() }} /></div>
          <div className="has-[section]:w-full">
            <button type="button" className="btn-secondary text-sm" aria-expanded={showImport} onClick={() => setShowImport(v => !v)}>{t.processusImport.title}</button>
            {showImport && <div className="mt-3"><ProcessusImportPanel onImported={() => { void reload() }} /></div>}
          </div>
        </div>
      )}
      {aCompleter > 0 && <p role="status" className="mb-4 text-sm text-gray-700">{p.aCompleterCount.replace('{n}', String(aCompleter))}</p>}

      {canEdit && showForm && (
        <div {...dialogProps} aria-label={editId ? p.editTitle : p.addTitle} className="card p-4 mb-6 space-y-3">
          <h2 className="text-xl font-semibold text-gray-900">{editId ? p.editTitle : p.addTitle}</h2>
          {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <label className={LIBELLE}>{p.labels.nom}
              <input ref={nomRef} value={form.nom} onChange={e => setForm(f => ({ ...f, nom: e.target.value }))} placeholder={p.nomPlaceholder} className={`${CHAMP} font-normal`} />
            </label>
            <label className={LIBELLE}>{p.labels.parent}
              <select value={form.parentId} onChange={e => setForm(f => ({ ...f, parentId: e.target.value }))} className={`${CHAMP} font-normal`}>
                <option value="">{p.noParent}</option>
                {parentOptions.map(x => <option key={x.id} value={x.id}>{x.nom}</option>)}
              </select>
            </label>
            <label className={LIBELLE}>{p.labels.proprietaire}
              <input value={form.proprietaire} onChange={e => setForm(f => ({ ...f, proprietaire: e.target.value }))} placeholder={p.ownerPlaceholder} className={`${CHAMP} font-normal`} />
            </label>
            <label className={LIBELLE}>{p.labels.criticite}
              <select value={form.criticite} onChange={e => setForm(f => ({ ...f, criticite: e.target.value }))} className={`${CHAMP} font-normal`}>
                <option value="">{p.criticiteNone}</option>
                {[1, 2, 3, 4].map(n => <option key={n} value={n}>{p.criticiteShort} {n}</option>)}
              </select>
            </label>
          </div>

          {/* Classification DORA (FCI) + objectifs de continuité (RTO=DIMA, RPO=PDMA). */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 pt-1 border-t border-gray-100 dark:border-gray-800">
            <label className="flex flex-col gap-1 min-w-0">
              <span className="text-sm font-medium text-gray-700">{p.criticiteDoraLabel}</span>
              <select value={form.criticiteDora} onChange={e => setForm(f => ({ ...f, criticiteDora: e.target.value }))} className={CHAMP}>
                <option value="">{p.criticiteDoraNone}</option>
                {CRITICITES_DORA.map(c => <option key={c} value={c}>{p.doraLevels[c]}</option>)}
              </select>
              <span className="text-sm text-gray-600 dark:text-gray-400">{p.criticiteDoraHint}</span>
            </label>
            <label className="flex flex-col gap-1 min-w-0">
              <span className="text-sm font-medium text-gray-700">{p.rtoLabel}</span>
              <input type="number" min={0} step={0.25} value={form.rtoHeures} onChange={e => setForm(f => ({ ...f, rtoHeures: e.target.value }))} placeholder={p.dureeHeuresPlaceholder} className={CHAMP} />
              <span className="text-sm text-gray-600 dark:text-gray-400">{form.rtoHeures.trim() !== '' && Number.isFinite(Number(form.rtoHeures)) ? `${p.dureeApercu} ${formatDuree(heuresToMinutes(form.rtoHeures), p.dureeUnites)}` : p.rtoHint}</span>
            </label>
            <label className="flex flex-col gap-1 min-w-0">
              <span className="text-sm font-medium text-gray-700">{p.rpoLabel}</span>
              <input type="number" min={0} step={0.25} value={form.rpoHeures} onChange={e => setForm(f => ({ ...f, rpoHeures: e.target.value }))} placeholder={p.dureeHeuresPlaceholder} className={CHAMP} />
              <span className="text-sm text-gray-600 dark:text-gray-400">{form.rpoHeures.trim() !== '' && Number.isFinite(Number(form.rpoHeures)) ? `${p.dureeApercu} ${formatDuree(heuresToMinutes(form.rpoHeures), p.dureeUnites)}` : p.rpoHint}</span>
            </label>
            <label className="flex flex-col gap-1 min-w-0">
              <span className="text-sm font-medium text-gray-700">{p.toleranceLabel}</span>
              <input type="number" min={0} step={0.25} value={form.toleranceHeures} onChange={e => setForm(f => ({ ...f, toleranceHeures: e.target.value }))} placeholder={p.dureeHeuresPlaceholder} className={CHAMP} />
              <span className="text-sm text-gray-600 dark:text-gray-400">{form.toleranceHeures.trim() !== '' && Number.isFinite(Number(form.toleranceHeures)) ? `${p.dureeApercu} ${formatDuree(heuresToMinutes(form.toleranceHeures), p.dureeUnites)}` : p.toleranceHint}</span>
              {form.rtoHeures.trim() !== '' && form.toleranceHeures.trim() !== '' && Number(form.rtoHeures) > Number(form.toleranceHeures) && <span role="status" className="text-sm text-amber-800 dark:text-amber-300">{p.rtoAuDelaTolerance}</span>}
            </label>
          </div>
          {editId && <RevuePeriodiqueChamp className="max-w-xs" valeur={form.derniereRevue} creeLe={list.find(x => x.id === editId)?.createdAt} onChange={v => setForm(f => ({ ...f, derniereRevue: v }))} />}
          <div className="flex gap-2">
            <button onClick={submit} disabled={busy} className="btn-primary text-sm disabled:opacity-50">{editId ? p.save : p.add}</button>
            <button type="button" onClick={fermerFormulaire} className="btn-secondary text-sm">{p.cancel}</button>
          </div>
        </div>
      )}

      <div className="card">
        {loading ? <p className="p-4 text-gray-600">…</p>
          : tree.length === 0 ? <div className="p-6 text-center text-base text-gray-600"><Illustration id="V18" />{p.empty}</div>
          : <table className={CARTES.table}>
              <thead className={CARTES.thead(false)}>
                <tr>
                  {[t.processusImport.colName, p.labels.criticite, 'DORA', p.rtoShort, p.rpoShort, p.toleranceShort, p.labels.proprietaire, t.qualiteDonnee.groupe].map(l => <th key={l} scope="col" className="px-3 py-2 font-semibold">{l}</th>)}
                  {canEdit && <th className="px-3 py-2" />}
                </tr>
              </thead>
              <tbody className={CARTES.tbody}>{renderNodes(tree)}</tbody>
            </table>}
      </div>
    </div>
  )
}
