'use client'

// ─── Gestion des accès à une analyse ──────────────────────────────────────────
//
// Partage d'une analyse : liste des utilisateurs habilités et de leur permission
// (lecture / écriture / approbation), ajout/retrait, et statut d'approbation.
// Libellés de rôles/permissions issus de lib/permissions. CRUD via /api/analyses/[id]/access.

import { AlertTriangle, CheckCircle2, ClipboardList, Users } from 'lucide-react'
import { useState, useEffect } from 'react'
import { useRouter } from 'next/navigation'
import { useTranslation } from '@/lib/i18n/context'
import { apiErrorMessage } from '@/lib/api-error'
import { useFormatDate } from '@/lib/useFormatDate'
import { peutSoumettreDepuis, peutRetirerSoumission } from '@/lib/analyse-statut-transition'
import ConfirmDialog from '@/components/ConfirmDialog'
import SectionRepliable from '@/components/ui/SectionRepliable'
import RetirerSoumission from '@/components/workshops/RetirerSoumission'
import { cleLibelleStatut, clotureeApresApprobation, statutAffiche } from '@/lib/analyse-statut-affichage'
import {
  PERMISSION_LABELS, PERMISSION_DESCRIPTIONS,
  STATUT_APPROBATION_LABELS,
  type UserRole, type AnalysePermission,
} from '@/lib/permissions'
import Illustration from '@/components/ui/Illustration'

interface AccessEntry {
  id: string
  userId: string
  permission: AnalysePermission
  user: { id: string; name: string | null; email: string }
}

interface Props {
  analyseId: string
  statut: string
  ownerId: string
  ownerName?: string | null
  ownerEmail?: string
  currentUserId: string
  currentUserRole: UserRole
  canManage: boolean       // peut inviter/retirer
  canSubmit: boolean       // peut soumettre
  /** Droit d'édition (`canEditAnalyse`) ; décide « Retirer la soumission » avec la règle du serveur. Défaut : canSubmit. */
  canEdit?: boolean
  canApprove: boolean      // peut approuver/rejeter
  canAutoValidate?: boolean // org mono-utilisateur : valider directement (sans SOUMIS)
  /** L'utilisateur est l'auteur et personne d'autre ne peut approuver (`droitsApprobation`) : avertir avant de soumettre. */
  sansAutreValideur?: boolean
  commentaireApprobation?: string | null
  approuveLe?: string | null
  approbateurId?: string | null
  /** Analyse projet 360 : avis RSSI + Risk Manager requis (undefined = approbation simple). */
  approbations?: { role: string; userId: string; le: string; commentaire?: string }[]
  onStatutChange?: (newStatut: string) => void
  /** Page projet : collaborateurs dans une section repliée (contenu monté). Défaut : carte ouverte. */
  accesReplies?: boolean
}

export default function AccessPanel({
  analyseId, statut: statutInit, ownerId, ownerName, ownerEmail,
  currentUserId, currentUserRole,
  canManage, canSubmit, canEdit, canApprove, canAutoValidate = false, sansAutreValideur = false,
  commentaireApprobation: commentaireInit, approuveLe, approbateurId, approbations: approbationsInit,
  onStatutChange, accesReplies = false,
}: Props) {
  const { t, locale } = useTranslation()
  // KO-13 : même date au rendu serveur et à l'hydratation (fuseau), puis fuseau du navigateur.
  const formatDate = useFormatDate(locale)
  const router = useRouter()
  const [statut, setStatut] = useState(statutInit)
  const [commentaireApprobation, setCommentaireApprobation] = useState(commentaireInit ?? null)
  const [approbations, setApprobations] = useState(approbationsInit)
  const dual = approbationsInit !== undefined
  const peutRetirer = peutRetirerSoumission(statut, { editable: canEdit ?? canSubmit, peutApprouver: canApprove, approuvee: !!approuveLe })
  const [accès, setAccès] = useState<AccessEntry[]>([])
  const [loadingAccès, setLoadingAccès] = useState(false)

  // Formulaire d'invitation
  const [inviteEmail, setInviteEmail] = useState('')
  const [invitePerm, setInvitePerm] = useState<AnalysePermission>('LECTURE')
  const [inviting, setInviting] = useState(false)
  const [inviteError, setInviteError] = useState<string | null>(null)
  const [inviteSuccess, setInviteSuccess] = useState<string | null>(null)
  // Autocomplétion : recherche dans les comptes inscrits
  const [suggestions, setSuggestions] = useState<{ id: string; name: string | null; email: string }[]>([])
  const [showSuggestions, setShowSuggestions] = useState(false)

  // Workflow approbation
  const [commentaire, setCommentaire] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const [confirmeValidation, setConfirmeValidation] = useState(false)
  const [approvalError, setApprovalError] = useState<string | null>(null)

  useEffect(() => {
    if (!canManage) return
    setLoadingAccès(true)
    fetch(`/api/analyses/${analyseId}/access`)
      .then(r => r.json())
      .then(d => { setAccès(Array.isArray(d) ? d : []); setLoadingAccès(false) })
      .catch(() => setLoadingAccès(false))
  }, [analyseId, canManage])

  // Autocomplétion débouncée sur les comptes inscrits (≥ 2 caractères)
  useEffect(() => {
    if (!canManage) return
    const q = inviteEmail.trim()
    if (q.length < 2) { setSuggestions([]); return }
    const ctrl = new AbortController()
    const timer = setTimeout(() => {
      fetch(`/api/users/search?q=${encodeURIComponent(q)}`, { signal: ctrl.signal })
        .then(r => r.ok ? r.json() : { users: [] })
        .then(d => {
          const taken = new Set([ownerId, ...accès.map(a => a.userId)])
          setSuggestions((d.users ?? []).filter((u: { id: string }) => !taken.has(u.id)))
        })
        .catch(() => {})
    }, 250)
    return () => { clearTimeout(timer); ctrl.abort() }
  }, [inviteEmail, canManage, accès, ownerId])

  async function handleInvite() {
    if (!inviteEmail.trim()) return
    setInviting(true)
    setInviteError(null)
    setInviteSuccess(null)
    try {
      const res = await fetch(`/api/analyses/${analyseId}/access`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: inviteEmail.trim(), permission: invitePerm }),
      })
      const data = await res.json()
      if (!res.ok) { setInviteError(apiErrorMessage(data.error, t, t.error)); return }
      setAccès(prev => {
        const exists = prev.find(a => a.userId === data.userId)
        return exists ? prev.map(a => a.userId === data.userId ? data : a) : [...prev, data]
      })
      setInviteSuccess(`${inviteEmail} ${t.access.inviteSuccessSuffix}`)
      setInviteEmail('')
      setTimeout(() => setInviteSuccess(null), 3000)
    } catch { setInviteError(t.networkError) } finally { setInviting(false) }
  }

  async function handleRemove(targetUserId: string) {
    try {
      await fetch(`/api/analyses/${analyseId}/access?targetUserId=${targetUserId}`, { method: 'DELETE' })
      setAccès(prev => prev.filter(a => a.userId !== targetUserId))
    } catch { /* silent */ }
  }

  async function handleApprobation(action: 'SOUMETTRE' | 'APPROUVER' | 'REJETER' | 'VALIDER') {
    if (action === 'REJETER' && !commentaire.trim()) {
      setApprovalError(t.access.rejectRequired)
      return
    }
    setSubmitting(true)
    setApprovalError(null)
    try {
      const res = await fetch(`/api/analyses/${analyseId}/approbation`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action, commentaire: commentaire || undefined }),
      })
      const data = await res.json()
      if (!res.ok) { setApprovalError((t.projet360.approvalErrors as Record<string, string>)[data.error] ?? apiErrorMessage(data.error, t, t.error)); return }
      if (dual && Array.isArray(data.approbations)) setApprobations(data.approbations)
      // Mise à jour locale immédiate pour un feedback rapide
      setStatut(data.statut)
      if (data.commentaireApprobation !== undefined) setCommentaireApprobation(data.commentaireApprobation)
      setCommentaire('')
      onStatutChange?.(data.statut)
      // Rafraîchir les données serveur (header statut, etc.)
      router.refresh()
    } catch { setApprovalError(t.networkError) } finally { setSubmitting(false) }
  }

  // Fusion visuelle (2026-12-18) : APPROUVE et TERMINE approuvée s'affichent « Approuvée » (TERMINE : mention « clôturée »).
  const approuvee = !!approuveLe
  const statutVu = cleLibelleStatut(statut, approuvee)
  const statutInfo = STATUT_APPROBATION_LABELS[statutVu] ?? STATUT_APPROBATION_LABELS.EN_COURS
  // Libellés localisés (repli sur les constantes FR de permissions.ts)
  const statusLabel = (s: string) => (t.statusLabels as Record<string, string>)[s] ?? (STATUT_APPROBATION_LABELS[s]?.label ?? s)
  const permLabel = (p: string) => (t.access.permLabels as Record<string, string>)[p] ?? (PERMISSION_LABELS as Record<string, string>)[p]
  const permDesc = (p: string) => (t.access.permDescs as Record<string, string>)[p] ?? (PERMISSION_DESCRIPTIONS as Record<string, string>)[p]

  // Propriétaire, collaborateurs et invitation : même contenu, dans une carte ou une section repliable (`accesReplies`).
  const gestionAcces = canManage && (
        <>
          {/* Propriétaire */}
          {/* KO-R6-2 : à 375 px, la ligne passe à la ligne et le texte se coupe (sinon débordement de 5 à 40 px) */}
          <div className="flex flex-wrap items-center gap-3 p-3 bg-ebios-50 rounded-lg border border-ebios-100 mb-3 min-w-0">
            <div className="w-8 h-8 rounded-full bg-ebios-500 text-white flex items-center justify-center text-sm font-bold shrink-0">
              {(ownerName ?? ownerEmail ?? '?')[0].toUpperCase()}
            </div>
            {/* v2-rejeu-8 : comme les autres collaborateurs, sous 640 px le nom et l'e-mail occupent la ligne et le badge passe dessous. */}
            <div className="flex-1 min-w-[8rem] basis-[calc(100%-2.75rem)] sm:basis-0">
              <div className="text-sm font-medium text-gray-800 break-words">
                {ownerName || ownerEmail}
                {ownerId === currentUserId && <span className="ml-2 text-xs text-ebios-600 whitespace-nowrap">{t.access.youLabel}</span>}
              </div>
              <div className="text-xs text-gray-600 break-words">{ownerEmail}</div>
            </div>
            <span className="text-xs px-2 py-1 rounded-full bg-ebios-100 text-ebios-700 font-medium shrink-0 whitespace-nowrap">
              {t.access.ownerLabel}
            </span>
          </div>

          {/* Liste des accès */}
          {loadingAccès ? (
            <div className="text-sm text-gray-500 italic py-2">{t.access.loading}</div>
          ) : (
            <div className="space-y-2 mb-4">
              {accès.map(a => (
                <div key={a.id} className="flex flex-wrap items-center gap-3 p-3 border border-gray-100 rounded-lg hover:bg-gray-50 min-w-0">
                  <div className="w-8 h-8 rounded-full bg-gray-200 text-gray-600 flex items-center justify-center text-sm font-bold shrink-0">
                    {(a.user.name ?? a.user.email)[0].toUpperCase()}
                  </div>
                  {/* Sous 640 px, le nom et l'e-mail occupent la ligne à côté de l'avatar ; la permission passe dessous. */}
                  <div className="flex-1 min-w-[8rem] basis-[calc(100%-2.75rem)] sm:basis-0">
                    <div className="text-sm font-medium text-gray-800 break-words">{a.user.name || a.user.email}</div>
                    <div className="text-xs text-gray-600 break-words">{a.user.email}</div>
                  </div>
                  <span className="text-xs text-gray-500 shrink-0">
                    {permLabel(a.permission)}
                  </span>
                  <button
                    onClick={() => handleRemove(a.userId)}
                    className="text-gray-500 hover:text-red-500 transition-colors shrink-0 ml-1"
                    title={t.access.removeTitle}
                  >
                    ✕
                  </button>
                </div>
              ))}
              {accès.length === 0 && (
                <p className="text-sm text-gray-500 italic py-2">{t.access.noCollabo}</p>
              )}
            </div>
          )}

          {/* Formulaire d'invitation */}
          <div className="border-t border-gray-100 pt-4">
            <div className="text-sm font-medium text-gray-700 mb-2">{t.access.inviteTitle}</div>
            <div className="flex flex-col gap-2">
              <div className="relative">
                <input
                  type="email"
                  placeholder={t.access.inviteEmailPh}
                  value={inviteEmail}
                  onChange={e => { setInviteEmail(e.target.value); setShowSuggestions(true) }}
                  onFocus={() => setShowSuggestions(true)}
                  onBlur={() => setTimeout(() => setShowSuggestions(false), 150)}
                  onKeyDown={e => e.key === 'Enter' && handleInvite()}
                  autoComplete="off"
                  role="combobox"
                  aria-expanded={showSuggestions && suggestions.length > 0}
                  aria-autocomplete="list"
                  className="input w-full text-sm"
                />
                {showSuggestions && suggestions.length > 0 && (
                  <ul role="listbox" className="absolute z-20 left-0 right-0 mt-1 max-h-56 overflow-y-auto rounded-lg border border-gray-200 bg-white shadow-lg">
                    {suggestions.map(u => (
                      <li key={u.id} role="option" aria-selected={inviteEmail === u.email}>
                        <button
                          type="button"
                          onMouseDown={e => { e.preventDefault(); setInviteEmail(u.email); setShowSuggestions(false) }}
                          className="w-full text-left px-3 py-2 hover:bg-ebios-50 transition-colors"
                        >
                          <div className="text-sm font-medium text-gray-800 truncate">{u.name || u.email}</div>
                          {u.name && <div className="text-xs text-gray-500 truncate">{u.email}</div>}
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
              <div className="flex gap-2">
                <select
                  value={invitePerm}
                  onChange={e => setInvitePerm(e.target.value as AnalysePermission)}
                  className="text-sm border border-gray-300 rounded-lg px-2 py-2 bg-white focus:ring-2 focus:ring-ebios-500 flex-1 min-w-0"
                  title={permDesc(invitePerm)}
                >
                  {(['LECTURE', 'EDITION', 'APPROBATION'] as AnalysePermission[]).map(p => (
                    <option key={p} value={p}>{permLabel(p)}</option>
                  ))}
                </select>
                <button
                  onClick={handleInvite}
                  disabled={inviting || !inviteEmail.trim()}
                  className="btn-primary text-sm disabled:opacity-50 shrink-0"
                >
                  {inviting ? t.access.inviting : t.access.inviteBtn}
                </button>
              </div>
            </div>
            {inviteError && <p className="text-sm text-red-600 mt-2"><AlertTriangle size={15} className="inline align-[-0.15em] mr-1 text-amber-600" aria-hidden="true" /> {inviteError}</p>}
            {inviteSuccess && <p className="text-sm text-green-700 mt-2"><CheckCircle2 size={15} className="inline align-[-0.15em] mr-1 text-green-700" aria-hidden="true" /> {inviteSuccess}</p>}
            <div className="mt-2 grid grid-cols-1 gap-1">
              {(['LECTURE', 'EDITION', 'APPROBATION'] as AnalysePermission[]).map(p => (
                <div key={p} className="text-xs text-gray-500">
                  <span className="font-medium text-gray-600">{permLabel(p)}</span> — {permDesc(p)}
                </div>
              ))}
            </div>
          </div>
        </>
  )

  return (
    <div className="space-y-6">

      {/* Statut d'approbation */}
      <div className="card p-5">
        <h3 className="font-semibold text-gray-800 mb-3"><ClipboardList size={22} className="inline align-[-0.15em] mr-2" aria-hidden="true" /> {t.access.statusTitle}</h3>
        <div className="flex flex-wrap items-center gap-3 mb-4">
          <span className={`text-sm px-3 py-1 rounded-full font-medium ${statutInfo.color}`}>
            {statutInfo.icon} {statusLabel(statutVu)}
          </span>
          {clotureeApresApprobation(statut, approuvee) && <span className="text-xs text-gray-500">{t.analyses.closedNote}</span>}
          {approuveLe && (
            <span className="text-xs text-gray-500">
              {formatDate(approuveLe)}
            </span>
          )}
        </div>

        {commentaireApprobation && (
          <div className={`p-3 rounded-lg text-sm mb-4 ${statut === 'REJETE' ? 'bg-red-50 border border-red-200 text-red-800' : 'bg-green-50 border border-green-200 text-green-800'}`}>
            <div className="font-medium mb-1">{t.access.commentRM}</div>
            {commentaireApprobation}
          </div>
        )}

        {/* Analyse projet 360 : double approbation RSSI + Risk Manager. */}
        {dual && (
          <div className="mb-4 rounded-lg border border-gray-200 p-3 text-sm">
            <p className="font-medium text-gray-800">{t.projet360.approvalsTitle}</p>
            <p className="text-xs text-gray-500 mt-0.5">{t.projet360.approvalsIntro}</p>
            <ul className="mt-2 space-y-1 text-xs">
              {(['RSSI', 'RISK_MANAGER'] as const).map(role => {
                const a = (approbations ?? []).find(x => x.role === role) ?? (statutAffiche(statut, approuvee) === 'APPROUVEE' ? (approbations ?? []).find(x => x.role === 'ADMIN') : undefined)
                const roleLabel = (t.projet360.roles as Record<string, string>)[role]
                return (
                  <li key={role} className={a ? 'text-green-700' : 'text-amber-700'}>
                    {a
                      ? t.projet360.approvedBy.replace('{role}', (t.projet360.roles as Record<string, string>)[a.role] ?? a.role).replace('{date}', formatDate(a.le))
                      : t.projet360.awaiting.replace('{role}', roleLabel)}
                    {a?.commentaire && <span className="text-gray-600"> — {a.commentaire}</span>}
                  </li>
                )
              })}
            </ul>
          </div>
        )}

        {/* Organisation mono-utilisateur : validation directe (sans passer par SOUMIS,
            car aucun second compte ne peut approuver — quatre-yeux impossible). */}
        {canAutoValidate && peutSoumettreDepuis(statut, approuveLe) && (
          <div className="border-t border-gray-100 pt-4">
            <p className="text-sm text-gray-600 mb-3">{t.access.autoValidateHint}</p>
            <button
              onClick={() => setConfirmeValidation(true)}
              disabled={submitting}
              className="btn-primary disabled:opacity-50"
            >
              {submitting ? t.access.submitting : t.access.autoValidateBtn}
            </button>
            {approvalError && <p role="alert" className="mt-2 text-sm text-red-600">{approvalError}</p>}
            {/* B2 : la validation directe rend l'analyse non modifiable → l'annoncer avant, avec la voie de réouverture. */}
            {confirmeValidation && (
              <ConfirmDialog
                title={t.access.autoValidateConfirmTitle}
                message={t.access.autoValidateConfirmMsg}
                confirmLabel={t.access.autoValidateConfirmBtn}
                icon={<AlertTriangle size={24} aria-hidden="true" />}
                variant="warning"
                onCancel={() => setConfirmeValidation(false)}
                onConfirm={() => { setConfirmeValidation(false); void handleApprobation('VALIDER') }}
              />
            )}
          </div>
        )}

        {/* Actions analyste : soumettre (workflow standard multi-utilisateur) */}
        {/* TERMINE jamais approuvée (ancienne fin d'atelier, KO-2) : reste soumissible. */}
        {canSubmit && !canAutoValidate && peutSoumettreDepuis(statut, approuveLe) && (
          <div className="border-t border-gray-100 pt-4">
            <p className="text-sm text-gray-600 mb-3">
              {statut === 'REJETE' ? t.access.submitRejected : t.access.submitHint}
            </p>
            {sansAutreValideur && !canApprove && (
              <p className="mb-3 rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">{t.access.submitNoValidator}</p>
            )}
            <button
              onClick={() => handleApprobation('SOUMETTRE')}
              disabled={submitting}
              className="btn-primary disabled:opacity-50"
            >
              {submitting ? t.access.submitting : t.access.submitBtn}
            </button>
          </div>
        )}

        {/* Actions Risk Manager : approuver / rejeter */}
        {canApprove && statut === 'SOUMIS' && (
          <div className="border-t border-gray-100 pt-4 space-y-3">
            <p className="text-sm text-gray-600">{t.access.approveHint}</p>
            <div>
              <label className="block text-xs font-medium text-gray-600 mb-1">{t.access.commentLabel}</label>
              <textarea
                value={commentaire}
                onChange={e => setCommentaire(e.target.value)}
                rows={2}
                placeholder={t.access.commentPh}
                className="input w-full text-sm"
              />
            </div>
            {approvalError && (
              <p className="text-sm text-red-600"><AlertTriangle size={15} className="inline align-[-0.15em] mr-1 text-amber-600" aria-hidden="true" /> {approvalError}</p>
            )}
            <div className="flex flex-wrap gap-2">
              <button
                onClick={() => handleApprobation('APPROUVER')}
                disabled={submitting}
                className="px-4 py-2 bg-green-700 text-white rounded-lg text-sm font-medium hover:bg-green-800 disabled:opacity-50 transition-colors"
              >
                {t.access.approveBtn}
              </button>
              <button
                onClick={() => handleApprobation('REJETER')}
                disabled={submitting}
                className="px-4 py-2 bg-red-600 text-white rounded-lg text-sm font-medium hover:bg-red-700 disabled:opacity-50 transition-colors"
              >
                {t.access.rejectBtn}
              </button>
            </div>
          </div>
        )}

        {/* Analyse soumise — en attente (vue analyste, ou éditeur qui peut retirer la soumission : FIN-KO-2) */}
        {(canSubmit || peutRetirer) && statut === 'SOUMIS' && (
          <div className="border-t border-gray-100 pt-4">
            <p className="text-sm text-blue-700 bg-blue-50 p-3 rounded-lg">
              {t.access.pendingMsg}
            </p>
            {/* BAL-KO-3 / FIN-KO-2 : retrait de la soumission, selon la règle du serveur (éditeur + transition permise) */}
            {peutRetirer && (
              <div className="mt-3">
                <RetirerSoumission analyseId={analyseId} onRetire={() => { setStatut('EN_COURS'); onStatutChange?.('EN_COURS'); router.refresh() }} />
              </div>
            )}
          </div>
        )}

        {/* Analyse approuvée (APPROUVE ou TERMINE approuvée). Fusion visuelle (2026-12-18) : plus de bouton
            « Marquer comme terminée » — une analyse approuvée est terminée ; le serveur accepte toujours la transition. */}
        {statutAffiche(statut, approuvee) === 'APPROUVEE' && (
          <div className="border-t border-gray-100 pt-4">
            <Illustration id="T2" className="mx-auto mb-3 h-[120px] w-40" />
            <p className="text-sm text-green-700 bg-green-50 p-3 rounded-lg">
              {t.access.approvedMsg}
            </p>
          </div>
        )}
      </div>

      {/* Gestion des accès */}
      {canManage && (
        accesReplies ? (
          <SectionRepliable niveau={3} titre={<><Users size={18} className="inline align-[-0.15em] mr-2" aria-hidden="true" />{t.access.collaboTitle}{accès.length > 0 && ` (${accès.length})`}</>}>{gestionAcces}</SectionRepliable>
        ) : (
          <div className="card p-5">
            <h3 className="font-semibold text-gray-800 mb-4"><Users size={18} className="inline align-[-0.15em] mr-2" aria-hidden="true" /> {t.access.collaboTitle}</h3>
            {gestionAcces}
          </div>
        )
      )}
    </div>
  )
}
