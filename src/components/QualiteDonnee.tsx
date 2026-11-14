'use client'
// Qualité d'une donnée golden sur sa fiche (lot G2c-3) : badge (brouillon / validé / validé quatre yeux / contestée),
// « Demander la validation » (POST /api/qualite/validations) et « Signaler une erreur » (POST /api/qualite/signalements,
// motif obligatoire, commentaire facultatif). i18n ×5 (t.qualiteDonnee, t.doubleValidation). Le serveur revérifie tout.
import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { useTranslation } from '@/lib/i18n/context'
import { isApiErrorCode } from '@/lib/api-error'
import { controlerCibleValidation, MAX_MOTIF, MOTIFS_REVUE, type CibleQualite } from '@/lib/double-validation'

const COULEURS: Record<string, string> = {
  BROUILLON: 'bg-gray-100 text-gray-700 dark:bg-gray-700 dark:text-gray-200',
  VALIDE: 'bg-blue-100 text-blue-800 dark:bg-blue-500/15 dark:text-blue-300',
  VALIDE_4_YEUX: 'bg-green-100 text-green-800 dark:bg-green-500/15 dark:text-green-300',
}

export default function QualiteDonnee({ cibleType, cibleId, statut, contestee, peutDemander, onChange, titre }: {
  cibleType: CibleQualite; cibleId: string; statut: string | null | undefined; contestee: boolean | null | undefined
  /** Droit de demander la validation (rôle effectif ≠ LECTEUR) ; le signalement reste ouvert à tous. */
  peutDemander: boolean
  /** Rappel après succès (rechargement de la liste) ; à défaut, router.refresh(). */
  onChange?: () => void
  /** Infobulle du badge (ex. badge agrégé d'une analyse). */
  titre?: string
}) {
  const { t } = useTranslation()
  const q = t.qualiteDonnee
  const v = t.doubleValidation
  const router = useRouter()
  const [ouvert, setOuvert] = useState(false)
  const [motif, setMotif] = useState('')
  const [commentaire, setCommentaire] = useState('')
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState<{ ok: boolean; texte: string } | null>(null)
  const s = statut && statut in COULEURS ? statut : 'BROUILLON'
  const demandable = peutDemander && s === 'BROUILLON' && !controlerCibleValidation(cibleType)

  async function envoyer(url: string, body: Record<string, unknown>, faits: { nouveau: string; existant: string }): Promise<boolean> {
    setBusy(true); setMessage(null)
    const r = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }).catch(() => null)
    const d = r ? await r.json().catch(() => ({})) : {}
    setBusy(false)
    if (!r?.ok) {
      const code = d.error === 'not_found' ? 'cible_introuvable' : d.error
      // Codes métier (doubleValidation.erreurs), puis codes de garde d'API (t.apiErrors), puis message générique.
      setMessage({ ok: false, texte: (v.erreurs as Record<string, string>)[code] ?? (isApiErrorCode(code) ? t.apiErrors[code] : v.erreurs.echec) })
      return false
    }
    setMessage({ ok: true, texte: d.existante ? faits.existant : faits.nouveau })
    if (onChange) onChange(); else router.refresh()
    return true
  }

  async function demander() {
    await envoyer('/api/qualite/validations', { cibleType, cibleId }, { nouveau: q.demandeEnvoyee, existant: q.demandeExistante })
  }
  async function signaler(e: React.FormEvent) {
    e.preventDefault()
    if (!motif) return
    const ok = await envoyer('/api/qualite/signalements', { cibleType, cibleId, motif, ...(commentaire.trim() ? { commentaire: commentaire.trim() } : {}) },
      { nouveau: q.signalementEnvoye, existant: q.signalementExistant })
    if (ok) { setOuvert(false); setMotif(''); setCommentaire('') }
  }

  return (
    <div role="group" aria-label={q.groupe} className="flex flex-wrap items-center gap-2 text-xs">
      <span className={`px-2 py-0.5 rounded-full font-medium ${COULEURS[s]}`} title={titre}>{(q.statuts as Record<string, string>)[s]}</span>
      {contestee && <span className="px-2 py-0.5 rounded-full font-medium bg-orange-100 text-orange-800 dark:bg-orange-500/15 dark:text-orange-300">{q.contestee}</span>}
      {demandable && <button type="button" className="btn-secondary text-xs" disabled={busy} onClick={() => void demander()}>{q.demander}</button>}
      {!ouvert && <button type="button" className="btn-secondary text-xs" disabled={busy} onClick={() => { setOuvert(true); setMessage(null) }}>{q.signaler}</button>}
      {ouvert && (
        <form onSubmit={e => void signaler(e)} className="flex w-full flex-wrap items-end gap-2">
          <label className="text-gray-700 dark:text-gray-200">{q.motif}
            <select className="input mt-1 block text-xs" required value={motif} onChange={e => setMotif(e.target.value)}>
              <option value="">{q.choisirMotif}</option>
              {MOTIFS_REVUE.map(m => <option key={m} value={m}>{(v.motifsSignalement as Record<string, string>)[m]}</option>)}
            </select>
          </label>
          <label className="grow text-gray-700 dark:text-gray-200">{q.commentaire}
            <input className="input mt-1 block w-full text-xs" maxLength={MAX_MOTIF} value={commentaire} onChange={e => setCommentaire(e.target.value)} />
          </label>
          <button type="submit" className="btn-primary text-xs" disabled={busy || !motif}>{q.envoyer}</button>
          <button type="button" className="btn-secondary text-xs" disabled={busy} onClick={() => { setOuvert(false); setMotif(''); setCommentaire('') }}>{q.annuler}</button>
        </form>
      )}
      {message && <p role={message.ok ? 'status' : 'alert'} className={`w-full ${message.ok ? 'text-green-800 dark:text-green-300' : 'text-red-700 dark:text-red-300'}`}>{message.texte}</p>}
    </div>
  )
}
