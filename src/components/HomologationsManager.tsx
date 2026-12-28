'use client'

// ─── Registre des homologations de sécurité ───────────────────────────────────
//
// Registre (statut, validité), ouverture d'un dossier, fiche (pièces, autorité, durée) et décision.
// Gardes UI = gardes pures de lib/homologation (mêmes règles que l'API) : le préparateur ne voit jamais
// les boutons de décision. Spec : docs/specs/protection-sociale-specs.md (P2). Cf. page /homologations.

import { useState } from 'react'
import Link from 'next/link'
import { Plus } from 'lucide-react'
import { useTranslation } from '@/lib/i18n/context'
import EnTetePage from '@/components/ui/EnTetePage'
import VoletSaisie from '@/components/VoletSaisie'
import { apiErrorMessage } from '@/lib/api-error'
import { formatDate } from '@/lib/format'
import type { UserRole } from '@/lib/permissions'
import Illustration from '@/components/ui/Illustration'
import {
  canDeciderHomologation, canPreparerHomologation, dossierComplet, DUREE_DEFAUT_MOIS,
  type EtatValidite, type HomologationStatut, type PieceEtat, type Reserve,
} from '@/lib/homologation'

export interface HomologationRow {
  id: string; systeme: string; perimetre: string | null; statut: string; etat: EtatValidite
  analyseId: string | null; analyseNom: string | null; preparePar: string; autoriteId: string | null
  dureeMois: number; pieces: PieceEtat[]; reserves: Reserve[]
  dateDecision: string | null; dateFin: string | null; commentaireDecision: string | null
}

interface Props {
  initial: HomologationRow[]
  analyses: { id: string; nom: string }[]
  membres: { id: string; nom: string }[]
  userId: string
  role: UserRole
}

const ETAT_BADGE: Record<EtatValidite, string> = {
  NON_DECIDEE: 'bg-gray-100 text-gray-700 dark:bg-gray-700/40 dark:text-gray-300',
  VALIDE: 'bg-green-100 text-green-800 dark:bg-green-500/15 dark:text-green-300',
  A_RENOUVELER: 'bg-amber-100 text-amber-800 dark:bg-amber-500/15 dark:text-amber-300',
  EXPIREE: 'bg-red-100 text-red-800 dark:bg-red-500/20 dark:text-red-300',
  REFUSEE: 'bg-gray-200 text-gray-700 dark:bg-gray-600/40 dark:text-gray-300',
}
const INPUT = 'mt-1 w-full rounded-lg border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-900 px-3 py-2 text-sm'
// Cellule du tableau : bloc sous 768 px (carte), cellule au-delà ; l'intitulé de colonne n'est écrit que dans la carte.
const cellule = 'block px-4 py-1 md:table-cell md:py-3 md:align-top'
const intituleMobile = (texte: string) => <span className="mr-1 text-gray-600 md:hidden">{texte} :</span>

export default function HomologationsManager({ initial, analyses, membres, userId, role }: Props) {
  const { t, locale } = useTranslation()
  const th = t.homologation
  const [items, setItems] = useState<HomologationRow[]>(initial)
  const [creating, setCreating] = useState(false)
  const [form, setForm] = useState({ systeme: '', perimetre: '', analyseId: '', dureeMois: DUREE_DEFAUT_MOIS })
  const [openId, setOpenId] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const canPrepare = canPreparerHomologation(role)

  const errorText = (code: unknown) => (typeof code === 'string' && code in th.errors ? th.errors[code as keyof typeof th.errors] : apiErrorMessage(code, t, th.errors.failed))

  async function reload() {
    const res = await fetch('/api/homologations')
    if (res.ok) {
      const data = await res.json() as { items?: HomologationRow[] }
      if (Array.isArray(data.items)) setItems(data.items)
    }
  }

  async function send(url: string, method: 'POST' | 'PATCH', body: unknown): Promise<boolean> {
    setBusy(true); setError(null)
    try {
      const res = await fetch(url, { method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
      if (!res.ok) { setError(errorText((await res.json().catch(() => ({}))).error)); return false }
      await reload()
      return true
    } catch { setError(th.errors.failed); return false } finally { setBusy(false) }
  }

  async function create() {
    if (!form.systeme.trim()) return
    const ok = await send('/api/homologations', 'POST', { systeme: form.systeme, perimetre: form.perimetre || undefined, analyseId: form.analyseId || undefined, dureeMois: form.dureeMois })
    if (ok) { setCreating(false); setForm({ systeme: '', perimetre: '', analyseId: '', dureeMois: DUREE_DEFAUT_MOIS }) }
  }

  const open = items.find(i => i.id === openId) ?? null

  return (
    <div className="space-y-6">
      <EnTetePage className="" titre={th.title} sousTitre={th.subtitle} actions={canPrepare && !creating && (
        <button type="button" className="btn-primary inline-flex items-center gap-1.5 text-sm" onClick={() => setCreating(true)}><Plus size={16} aria-hidden="true" />{th.new}</button>
      )} />
      {!canPrepare && <p className="text-sm text-gray-600">{th.readOnly}</p>}
      {error && !open && <p role="alert" className="rounded-md bg-red-50 dark:bg-red-500/10 px-3 py-2 text-sm text-red-700 dark:text-red-300">{error}</p>}

      {creating && (
        <section aria-label={th.new} className="rounded-lg border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800 p-4 space-y-3">
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="text-sm">{th.systeme}<input aria-label={th.systeme} className={INPUT} value={form.systeme} maxLength={200} onChange={e => setForm({ ...form, systeme: e.target.value })} /></label>
            <label className="text-sm">{th.analyse}
              <select aria-label={th.analyse} className={INPUT} value={form.analyseId} onChange={e => setForm({ ...form, analyseId: e.target.value })}>
                <option value="">{th.aucuneAnalyse}</option>
                {analyses.map(a => <option key={a.id} value={a.id}>{a.nom}</option>)}
              </select>
            </label>
            <label className="text-sm sm:col-span-2">{th.perimetre}<textarea aria-label={th.perimetre} className={INPUT} rows={2} value={form.perimetre} onChange={e => setForm({ ...form, perimetre: e.target.value })} /></label>
            <label className="text-sm">{th.duree}<input aria-label={th.duree} type="number" min={1} max={60} className={INPUT} value={form.dureeMois} onChange={e => setForm({ ...form, dureeMois: Number(e.target.value) })} /></label>
          </div>
          <div className="flex gap-2">
            <button type="button" disabled={busy || !form.systeme.trim()} className="btn-primary text-sm disabled:opacity-50" onClick={create}>{th.create}</button>
            <button type="button" className="btn-secondary text-sm" onClick={() => setCreating(false)}>{th.close}</button>
          </div>
        </section>
      )}

      {items.length === 0 ? (
        <div className="py-6 text-center text-base text-gray-600"><Illustration id="V16" />{th.empty}</div>
      ) : (
        <div className="card md:overflow-x-auto">
          {/* Sous 768 px, chaque ligne devient une carte. */}
          <table role="table" className="block w-full text-sm md:table">
            <thead role="rowgroup" className="hidden border-b border-gray-200 text-left text-gray-600 md:table-header-group">
              <tr role="row"><th className="px-4 py-3 font-medium">{th.colSysteme}</th><th className="px-4 py-3 font-medium">{th.colAnalyse}</th><th className="px-4 py-3 font-medium">{th.colStatut}</th><th className="px-4 py-3 font-medium">{th.colEtat}</th><th className="px-4 py-3"><span className="sr-only">{th.open}</span></th></tr>
            </thead>
            <tbody role="rowgroup" className="block md:table-row-group">
              {items.map(h => (
                <tr key={h.id} role="row" className="block border-b border-gray-200 py-3 md:table-row md:py-0">
                  <td role="cell" className={`${cellule} text-base font-medium text-gray-900`}>{h.systeme}</td>
                  <td role="cell" className={cellule}>{intituleMobile(th.colAnalyse)}{h.analyseId ? <Link className="text-ebios-700 hover:underline" href={`/analyses/${h.analyseId}`}>{h.analyseNom ?? '—'}</Link> : '—'}</td>
                  <td role="cell" className={cellule}>{intituleMobile(th.colStatut)}{th.statut[h.statut as HomologationStatut] ?? h.statut}</td>
                  <td role="cell" className={cellule}>
                    {intituleMobile(th.colEtat)}<span className={`inline-block rounded-full px-2 py-0.5 text-sm font-medium ${ETAT_BADGE[h.etat]}`}>{th.etat[h.etat]}</span>
                    {h.dateFin && <span className="mt-1 block text-gray-600">{th.colFin} : {formatDate(h.dateFin, locale)}</span>}
                  </td>
                  <td role="cell" className={`${cellule} md:text-right`}><button type="button" className="btn-secondary text-sm" onClick={() => { setOpenId(h.id); setError(null) }}>{th.open}</button></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {open && (
        <Fiche key={open.id} h={open} membres={membres} userId={userId} role={role} busy={busy} erreur={error}
          onClose={() => { setOpenId(null); setError(null) }}
          onUpdate={body => send(`/api/homologations/${open.id}`, 'PATCH', { action: 'update', ...body })}
          onTransition={body => send(`/api/homologations/${open.id}`, 'PATCH', { action: 'transition', ...body })} />
      )}
    </div>
  )
}

function Fiche({ h, membres, userId, role, busy, erreur, onClose, onUpdate, onTransition }: {
  h: HomologationRow; membres: { id: string; nom: string }[]; userId: string; role: UserRole; busy: boolean; erreur: string | null
  onClose: () => void; onUpdate: (b: Record<string, unknown>) => Promise<boolean>; onTransition: (b: Record<string, unknown>) => Promise<boolean>
}) {
  const { t, locale } = useTranslation()
  const th = t.homologation
  const [pieces, setPieces] = useState<PieceEtat[]>(h.pieces)
  const [autoriteId, setAutoriteId] = useState(h.autoriteId ?? '')
  const [dureeMois, setDureeMois] = useState(h.dureeMois)
  const [commentaire, setCommentaire] = useState('')
  const [reserves, setReserves] = useState<Reserve[]>([])
  const [saved, setSaved] = useState(false)

  const statut = h.statut as HomologationStatut
  const enInstruction = statut === 'PREPARATION' || statut === 'COMMISSION'
  const canPrepare = canPreparerHomologation(role)
  const editable = canPrepare && enInstruction
  const user = { id: userId, role }
  const decideur = statut === 'COMMISSION' && canDeciderHomologation(user, h)
  const complet = dossierComplet(pieces)

  // Saisie non enregistrée : pièces, autorité et durée (préparation), commentaire et réserves (décision).
  const saisie = JSON.stringify([pieces, autoriteId, dureeMois])
  const [enregistree, setEnregistree] = useState(saisie)
  const modifie = (editable && saisie !== enregistree) || (decideur && (commentaire.trim() !== '' || reserves.some(r => r.texte.trim())))

  const setPiece = (i: number, patch: Partial<PieceEtat>) => setPieces(ps => ps.map((p, k) => (k === i ? { ...p, ...patch } : p)))
  const decide = (to: HomologationStatut) => onTransition({ to, commentaire: commentaire || undefined, ...(to === 'HOMOLOGUE_RESERVES' ? { reserves } : {}) })

  return (
    <VoletSaisie titre={h.systeme} sousTitre={h.perimetre ?? undefined} modifie={modifie} onClose={onClose}>
    <section aria-label={h.systeme} className="space-y-6">
      {erreur && <p role="alert" className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">{erreur}</p>}
        <div>
          <p className="text-base text-gray-700">
            {th.statut[statut]}
            {h.dateDecision && <> · {th.decidedOn.replace('{date}', formatDate(h.dateDecision, locale))}</>}
            {h.dateFin && <> · {th.validUntil.replace('{date}', formatDate(h.dateFin, locale))}</>}
          </p>
          {h.commentaireDecision && <p className="mt-1 text-sm italic text-gray-600">{h.commentaireDecision}</p>}
          {h.reserves.length > 0 && (
            <ul className="mt-1 list-disc pl-5 text-sm text-gray-700 dark:text-gray-300">
              {h.reserves.map((r, i) => <li key={i}>{r.texte}{r.echeance ? ` — ${formatDate(r.echeance, locale)}` : ''}</li>)}
            </ul>
          )}
        </div>

      <div>
        <h3 className="mb-2 text-lg font-semibold text-gray-900">{th.dossier}</h3>
        <ul className="space-y-2">
          {pieces.map((p, i) => (
            <li key={p.type} className="flex flex-wrap items-center gap-3 text-sm">
              <label className="flex min-h-9 min-w-64 items-center gap-2 pointer-coarse:min-h-11">
                <input type="checkbox" className="size-4" checked={p.fourni} disabled={!editable} onChange={e => setPiece(i, { fourni: e.target.checked })} />
                {th.pieces[p.type]}
              </label>
              <input aria-label={`${th.reference} — ${th.pieces[p.type]}`} placeholder={th.reference} disabled={!editable} className={`${INPUT} max-w-sm`} value={p.reference ?? ''} maxLength={200} onChange={e => setPiece(i, { reference: e.target.value })} />
            </li>
          ))}
        </ul>
        {!complet && enInstruction && <p className="mt-2 text-sm text-amber-700 dark:text-amber-300">{th.dossierIncomplet}</p>}
      </div>

      {editable && (
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="text-sm">{th.autorite}
            <select aria-label={th.autorite} className={INPUT} value={autoriteId} onChange={e => setAutoriteId(e.target.value)}>
              <option value="">{th.autoriteNone}</option>
              {membres.filter(m => m.id !== h.preparePar).map(m => <option key={m.id} value={m.id}>{m.nom}</option>)}
            </select>
          </label>
          <label className="text-sm">{th.duree}<input aria-label={th.duree} type="number" min={1} max={60} className={INPUT} value={dureeMois} onChange={e => setDureeMois(Number(e.target.value))} /></label>
          <div className="flex items-center gap-3 sm:col-span-2">
            <button type="button" disabled={busy} className="btn-primary text-sm disabled:opacity-50"
              onClick={async () => { setSaved(false); if (await onUpdate({ pieces, autoriteId: autoriteId || null, dureeMois })) { setSaved(true); setEnregistree(saisie) } }}>{th.save}</button>
            {saved && <span role="status" className="text-sm text-green-700 dark:text-green-300">{th.saved}</span>}
          </div>
        </div>
      )}

      <div className="space-y-3 border-t border-gray-100 dark:border-gray-700 pt-4">
        <h3 className="text-lg font-semibold text-gray-900">{th.decision}</h3>
        {userId === h.preparePar && statut === 'COMMISSION' && <p className="text-sm text-gray-600">{th.separationHint}</p>}
        {decideur && (
          <>
            <label className="block text-sm">{th.commentaire}<textarea aria-label={th.commentaire} className={INPUT} rows={2} value={commentaire} onChange={e => setCommentaire(e.target.value)} /></label>
            <div className="space-y-2">
              <p className="text-sm font-medium">{th.reserves}</p>
              {reserves.map((r, i) => (
                <div key={i} className="flex flex-wrap gap-2">
                  <input aria-label={`${th.reserveTexte} ${i + 1}`} placeholder={th.reserveTexte} className={`${INPUT} max-w-md`} value={r.texte} onChange={e => setReserves(rs => rs.map((x, k) => (k === i ? { ...x, texte: e.target.value } : x)))} />
                  <input aria-label={`${th.reserveEcheance} ${i + 1}`} type="date" className={`${INPUT} max-w-44`} value={r.echeance ?? ''} onChange={e => setReserves(rs => rs.map((x, k) => (k === i ? { ...x, echeance: e.target.value || undefined } : x)))} />
                </div>
              ))}
              <button type="button" className="min-h-6 text-sm font-medium text-ebios-700 hover:underline pointer-coarse:min-h-11" onClick={() => setReserves(rs => [...rs, { texte: '' }])}>{th.reserveAdd}</button>
            </div>
          </>
        )}
        <div className="flex flex-wrap gap-2">
          {statut === 'PREPARATION' && canPrepare && (
            <button type="button" disabled={busy} className="btn-secondary text-sm disabled:opacity-50" onClick={() => onTransition({ to: 'COMMISSION' })}>{th.actions.COMMISSION}</button>
          )}
          {decideur && (
            <>
              <button type="button" disabled={busy} className="btn-primary text-sm disabled:opacity-50" onClick={() => decide('HOMOLOGUE')}>{th.actions.HOMOLOGUE}</button>
              <button type="button" disabled={busy || !reserves.some(r => r.texte.trim())} className="btn-secondary text-sm disabled:opacity-50" onClick={() => decide('HOMOLOGUE_RESERVES')}>{th.actions.HOMOLOGUE_RESERVES}</button>
              <button type="button" disabled={busy} className="btn-secondary text-sm text-red-700 disabled:opacity-50" onClick={() => decide('REFUSE')}>{th.actions.REFUSE}</button>
            </>
          )}
          {statut === 'COMMISSION' && (canPrepare || decideur) && (
            <button type="button" disabled={busy} className="btn-secondary text-sm disabled:opacity-50" onClick={() => onTransition({ to: 'PREPARATION' })}>{th.actions.PREPARATION}</button>
          )}
          {!enInstruction && canPrepare && (
            <button type="button" disabled={busy} className="btn-secondary text-sm disabled:opacity-50" onClick={() => onTransition({ to: 'PREPARATION' })}>{th.actions.reexamen}</button>
          )}
        </div>
      </div>
    </section>
    </VoletSaisie>
  )
}
