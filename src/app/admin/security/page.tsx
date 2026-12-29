'use client'

import { AlertCircle, AlertTriangle, CheckCircle2, Clock, Info, Lock, Mail, Smartphone } from 'lucide-react'
import { useState, useEffect, useCallback, useId } from 'react'
import { useSession } from 'next-auth/react'
import { useRouter } from 'next/navigation'
import Navbar from '@/components/Navbar'
import EspaceParametres from '@/components/EspaceParametres'
import EnTetePage from '@/components/ui/EnTetePage'
import Switch from '@/components/Switch'
import { useTranslation } from '@/lib/i18n/context'

type SmsProvider  = 'TWILIO' | 'OVH' | 'CUSTOM'
type PasswordResetMode = 'ADMIN' | 'EMAIL'
type SsoProtocol  = 'SAML' | 'OIDC'
type SsoSignAlgo  = 'RSA-SHA256' | 'RSA-SHA1'
type UserRoleEnum = 'LECTEUR' | 'ANALYSTE' | 'RISK_MANAGER' | 'RSSI' | 'ADMIN'
const SSO_DEFAULT_ROLES: UserRoleEnum[] = ['LECTEUR', 'ANALYSTE', 'RISK_MANAGER', 'RSSI', 'ADMIN']

interface SSOConfig {
  enabled:          boolean
  protocol:         SsoProtocol
  // SAML
  samlEntityId:     string | null
  samlSsoUrl:       string | null
  samlCertificate:  string | null
  samlSignAlgorithm: SsoSignAlgo
  // OIDC
  oidcIssuerUrl:    string | null
  oidcClientId:     string | null
  oidcClientSecret: string | null
  oidcScopes:       string
  // Common
  autoProvision:    boolean
  defaultRole:      UserRoleEnum
  allowedDomains:   string | null
  // RBAC piloté par l'IdP
  oidcGroupsClaim:  string | null
  roleMapping:      Record<string, string> | null
}

const SSO_DEFAULT: SSOConfig = {
  enabled: false, protocol: 'OIDC',
  samlEntityId: null, samlSsoUrl: null, samlCertificate: null, samlSignAlgorithm: 'RSA-SHA256',
  oidcIssuerUrl: null, oidcClientId: null, oidcClientSecret: null, oidcScopes: 'openid email profile',
  autoProvision: true, defaultRole: 'ANALYSTE', allowedDomains: null,
  oidcGroupsClaim: 'groups', roleMapping: {},
}

interface Policy {
  minLength:                number
  requireUppercase:         boolean
  requireLowercase:         boolean
  requireNumbers:           boolean
  requireSpecial:           boolean
  maxAgeDays:               number
  maxFailedAttempts:        number
  lockoutDurationMinutes:   number
  passwordResetMode:        PasswordResetMode
  requireEmailVerification: boolean
  inactivityDaysLimit:      number
  selfServiceAccountDeletion: boolean
  // MFA
  mfaEnabled:               boolean
  mfaMethodEmail:           boolean
  mfaMethodSms:             boolean
  trustedDeviceEnabled:     boolean
  trustedDeviceDurationDays: number
  mfaScope:                 'ALL' | 'ADMIN_ONLY'
  smsProvider:              SmsProvider
  smsApiKey:                string | null
  smsApiSecret:             string | null
  smsSenderId:              string | null
  // Safety window
  mfaPendingConfirmation:   boolean
  mfaConfirmationDeadline:  string | null
}

// Valeurs par défaut conformes ANSSI guide d'hygiène v2
const DEFAULT: Policy = {
  minLength: 12,
  requireUppercase: true,
  requireLowercase: true,
  requireNumbers: true,
  requireSpecial: true,
  maxAgeDays: 90,
  maxFailedAttempts: 5,
  lockoutDurationMinutes: 15,
  passwordResetMode: 'ADMIN',
  requireEmailVerification: false,
  inactivityDaysLimit: 180,
  selfServiceAccountDeletion: false,
  mfaEnabled: false,
  mfaMethodEmail: true,
  mfaMethodSms: false,
  trustedDeviceEnabled: false,
  trustedDeviceDurationDays: 30,
  mfaScope: 'ALL',
  smsProvider: 'TWILIO',
  smsApiKey: null,
  smsApiSecret: null,
  smsSenderId: null,
  mfaPendingConfirmation: false,
  mfaConfirmationDeadline: null,
}

/** Formate un nombre de secondes en mm:ss */
function formatCountdown(seconds: number): string {
  if (seconds <= 0) return '00:00'
  const m = Math.floor(seconds / 60)
  const s = seconds % 60
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`
}

/**
 * Option (a) — la configuration MFA est masquée dans le panel admin tant que
 * l'application du MFA au login n'est pas implémentée (les fondations
 * lib/mfa.ts, lib/sms.ts, lib/mfa-service.ts sont prêtes ; l'intégration à
 * authorize() reste à faire). On évite ainsi qu'un admin active un MFA qui ne
 * serait pas réellement appliqué (faux sentiment de sécurité).
 * Repasser à `true` une fois l'enforcement branché.
 */
const MFA_UI_VISIBLE = true

/**
 * Le MFA par SMS est masqué tant que l'envoi de SMS n'est pas réellement
 * exploitable/configurable en production (fournisseur non branché de bout en
 * bout). Repasser à `true` une fois le canal SMS opérationnel.
 */
const SMS_MFA_AVAILABLE = false

/** État écrit de l'interrupteur (déjà annoncé par aria-checked : masqué aux lecteurs d'écran). */
function EtatInterrupteur({ actif }: { actif: boolean }) {
  const { t } = useTranslation()
  return <span aria-hidden="true" className="text-sm text-gray-600">{actif ? t.interfacesConfig.enabled : t.interfacesConfig.disabled}</span>
}

export default function AdminSecurityPage() {
  const { t } = useTranslation()
  // KO-R8-2 : chaque <label> est associé à son champ par un id stable (axe label / select-name).
  const uid = useId()
  const fid = (cle: string) => `${uid}-${cle}`
  // Réglages d'INSTANCE (politique mdp, SMTP, SSO, MFA) → SUPER_ADMIN uniquement.
  const { data: session, status } = useSession()
  const router = useRouter()
  const isSuperAdmin = (session?.user as { role?: string } | undefined)?.role === 'SUPER_ADMIN'
  useEffect(() => {
    if (status === 'unauthenticated') router.push('/auth/signin')
    if (status === 'authenticated' && !isSuperAdmin) router.push('/dashboard')
  }, [status, isSuperAdmin, router])
  // API réservées au SUPER_ADMIN : un ADMIN d'organisation renvoyé ci-dessus ne les appelle pas (pas de 403 en console).
  const autorise = status === 'authenticated' && isSuperAdmin
  const [policy, setPolicy]           = useState<Policy>(DEFAULT)
  const [loading, setLoading]         = useState(true)
  const [saving, setSaving]           = useState(false)
  const [saved, setSaved]             = useState(false)
  const [confirming, setConfirming]   = useState(false)
  const [confirmed, setConfirmed]     = useState(false)
  const [error, setError]             = useState('')
  const [countdown, setCountdown]     = useState<number | null>(null)
  // SMTP : le MFA e-mail et la vérification d'e-mail exigent un SMTP activé ET testé.
  const [smtpReady, setSmtpReady]     = useState(false)
  // SSO
  const [sso, setSso]                 = useState<SSOConfig>(SSO_DEFAULT)
  const [ssoLoading, setSsoLoading]   = useState(true)
  const [ssoSaving, setSsoSaving]     = useState(false)
  const [ssoSaved, setSsoSaved]       = useState(false)
  const [ssoError, setSsoError]       = useState('')
  // RBAC IdP : le mapping groupe→rôle est édité en texte « groupe=RÔLE » (1/ligne).
  const [roleMappingText, setRoleMappingText] = useState('')
  const mappingToText = (m: Record<string, string> | null | undefined) =>
    m ? Object.entries(m).map(([g, r]) => `${g}=${r}`).join('\n') : ''

  const loadPolicy = useCallback(() => {
    fetch('/api/admin/password-policy')
      .then(r => r.json())
      .then(d => {
        if (d.id) setPolicy(d)
        setLoading(false)
      })
  }, [])

  useEffect(() => { if (autorise) loadPolicy() }, [loadPolicy, autorise])

  // Statut SMTP (activé + dernier test réussi) — garde-fou MFA / vérification d'e-mail
  useEffect(() => {
    if (!autorise) return
    fetch('/api/admin/smtp-config')
      .then(r => r.ok ? r.json() : null)
      .then(d => setSmtpReady(!!(d && d.enabled && d.lastTestOk)))
      .catch(() => {})
  }, [autorise])

  // Chargement de la config SSO
  useEffect(() => {
    if (!autorise) return
    fetch('/api/admin/sso-config')
      .then(r => r.json())
      .then(d => { if (d.id) { setSso(d); setRoleMappingText(mappingToText(d.roleMapping)) } setSsoLoading(false) })
      .catch(() => setSsoLoading(false))
  }, [autorise])

  // Compte à rebours — se rafraîchit chaque seconde quand la fenêtre est active
  useEffect(() => {
    if (!policy.mfaPendingConfirmation || !policy.mfaConfirmationDeadline) {
      setCountdown(null)
      return
    }
    const deadline = new Date(policy.mfaConfirmationDeadline).getTime()
    const tick = () => {
      const remaining = Math.max(0, Math.floor((deadline - Date.now()) / 1000))
      setCountdown(remaining)
      if (remaining === 0) {
        // Fenêtre expirée — recharger la policy (la prochaine requête GET
        // va auto-désactiver le MFA côté serveur)
        setTimeout(() => loadPolicy(), 1500)
      }
    }
    tick()
    const id = setInterval(tick, 1000)
    return () => clearInterval(id)
  }, [policy.mfaPendingConfirmation, policy.mfaConfirmationDeadline, loadPolicy])

  function toggle(field: keyof Policy) {
    setPolicy(p => ({ ...p, [field]: !p[field] }))
  }

  async function handleSave(e: React.FormEvent) {
    e.preventDefault()
    setError('')
    setSaved(false)
    setSaving(true)
    const res = await fetch('/api/admin/password-policy', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(policy),
    })
    setSaving(false)
    if (res.ok) {
      const updated = await res.json()
      if (updated.id) setPolicy(updated)
      setSaved(true)
      setTimeout(() => setSaved(false), 3000)
      // Si l'activation du MFA ouvre la fenêtre de confirmation, remonter pour
      // que le bandeau (sticky, en haut) soit immédiatement visible.
      if (updated.mfaPendingConfirmation) {
        window.scrollTo({ top: 0, behavior: 'smooth' })
      }
    } else {
      const d = await res.json()
      setError(d.error || t.error)
    }
  }

  async function handleSsoSave(e: React.FormEvent) {
    e.preventDefault()
    setSsoError('')
    setSsoSaved(false)
    setSsoSaving(true)
    const res = await fetch('/api/admin/sso-config', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ...sso, roleMapping: roleMappingText }),
    })
    setSsoSaving(false)
    if (res.ok) {
      const updated = await res.json()
      if (updated.id) { setSso(updated); setRoleMappingText(mappingToText(updated.roleMapping)) }
      setSsoSaved(true)
      setTimeout(() => setSsoSaved(false), 3000)
    } else {
      const d = await res.json()
      setSsoError(d.error || t.error)
    }
  }

  async function handleConfirmMfa() {
    setConfirming(true)
    const res = await fetch('/api/admin/password-policy/confirm', { method: 'POST' })
    setConfirming(false)
    if (res.ok) {
      const d = await res.json()
      if (d.policy) setPolicy(d.policy)
      setConfirmed(true)
      setTimeout(() => setConfirmed(false), 4000)
    }
  }

  if (status !== 'authenticated' || !isSuperAdmin) return null

  return (
    <div className="min-h-screen bg-gray-50">
      <Navbar />
      <main id="main-content" className="cadre py-8">

        <EspaceParametres actif="securite">

        <EnTetePage illustration="G6" titre={t.parametres.entrees.securite.nom} sousTitre={t.passwordPolicy.subtitle} />

        {/* ── Bandeau confirmation MFA — visible admins uniquement ─────────── */}
        {MFA_UI_VISIBLE && policy.mfaPendingConfirmation && countdown !== null && countdown > 0 && (
          <div className="sticky top-4 z-30 mb-4 rounded-xl border-2 border-amber-400 bg-amber-50 px-5 py-4 space-y-3 shadow-xl shadow-amber-200/60 ring-1 ring-amber-300">
            {/* En-tête */}
            <div className="flex items-center justify-between flex-wrap gap-2">
              <div className="flex items-center gap-2">
                <Clock size={20} className="shrink-0 text-amber-800" aria-hidden="true" />
                <p className="font-semibold text-amber-900 text-sm">{t.mfa.pendingTitle}</p>
              </div>
              <span className="text-sm bg-amber-200 text-amber-800 px-2 py-0.5 rounded-full font-medium whitespace-nowrap">
                {t.mfa.pendingAdminOnly}
              </span>
            </div>

            {/* Étapes à suivre */}
            <div>
              <p className="text-sm font-medium text-amber-800 mb-1">{t.mfa.pendingWhatToDo}</p>
              <ol className="text-sm text-amber-700 space-y-1 list-decimal list-inside">
                <li>{t.mfa.pendingStep1}</li>
                <li>{t.mfa.pendingStep2}</li>
                <li>{t.mfa.pendingStep3}</li>
                <li>{t.mfa.pendingStep4}</li>
              </ol>
            </div>

            {/* Conséquences */}
            <div className="rounded-lg bg-amber-100 border border-amber-200 px-3 py-2 text-sm space-y-1">
              <p>
                <span className="font-semibold text-green-700"><CheckCircle2 size={15} className="inline align-[-0.15em] mr-1 text-green-600" aria-hidden="true" /> {t.mfa.pendingIfConfirm}</span>
                {' '}<span className="text-amber-700">{t.mfa.pendingIfConfirmDesc}</span>
              </p>
              <p>
                <span className="font-semibold text-red-600"><AlertCircle size={15} className="inline align-[-0.15em] mr-1 text-red-600" aria-hidden="true" /> {t.mfa.pendingIfExpire}</span>
                {' '}<span className="text-amber-700">{t.mfa.pendingIfExpireDesc}</span>
              </p>
            </div>

            {/* Compte à rebours + bouton */}
            <div className="flex items-center gap-4 flex-wrap pt-1">
              <span className="font-mono text-3xl font-bold text-amber-800 tabular-nums">
                {formatCountdown(countdown)}
              </span>
              {confirmed ? (
                <span className="text-green-700 font-semibold text-sm">{t.mfa.confirmedMsg}</span>
              ) : (
                <button
                  type="button"
                  onClick={handleConfirmMfa}
                  disabled={confirming}
                  className="btn-primary text-sm px-4 py-2"
                >
                  {confirming ? t.saving : t.mfa.confirmBtn}
                </button>
              )}
            </div>
          </div>
        )}

        {/* Bandeau MFA auto-désactivé (fenêtre expirée) */}
        {MFA_UI_VISIBLE && policy.mfaPendingConfirmation && countdown === 0 && (
          <div className="mb-4 rounded-xl border border-red-300 bg-red-50 px-4 py-3 text-sm text-red-700">
            <AlertCircle size={15} className="inline align-[-0.15em] mr-1 text-red-600" aria-hidden="true" /> {t.mfa.autoDisabledWarning}
          </div>
        )}

        {loading ? (
          <div className="text-center py-16 text-gray-600">{t.loading}</div>
        ) : (
          <form onSubmit={handleSave} className="card p-4 sm:p-6 space-y-6">

            {saved && (
              <div className="bg-green-50 border border-green-200 text-green-700 rounded-xl px-4 py-3 text-sm">
                <CheckCircle2 size={15} className="inline align-[-0.15em] mr-1 text-green-600" aria-hidden="true" /> {t.passwordPolicy.savedMsg}
              </div>
            )}
            {error && (
              <div className="bg-red-50 border border-red-200 text-red-700 rounded-xl px-4 py-3 text-sm">
                <AlertTriangle size={15} className="inline align-[-0.15em] mr-1 text-amber-600" aria-hidden="true" /> {error}
              </div>
            )}

            {/* Deux colonnes : règles du mot de passe et verrouillage ; vie du compte. L’avertissement suit son réglage. */}
            <div className="grid gap-x-12 gap-y-6 lg:grid-cols-2">
            <div className="min-w-0 space-y-6">
            {/* Longueur minimale */}
            <div>
              <label htmlFor={fid('minLength')} className="block text-sm font-medium text-gray-700 mb-1">
                {t.passwordPolicy.minLength}
              </label>
              <div className="flex items-center gap-3">
                <input
                  type="number"
                  min={8}
                  max={128}
                  id={fid('minLength')} value={policy.minLength}
                  onChange={e => setPolicy(p => ({ ...p, minLength: parseInt(e.target.value) || 8 }))}
                  className="input w-24"
                />
                <span className="text-sm text-gray-600">{t.passwordPolicy.minLengthHint}</span>
              </div>
            </div>

            {/* Toggles de complexité */}
            <div className="space-y-3">
              {(
                [
                  ['requireUppercase', t.passwordPolicy.requireUppercase],
                  ['requireLowercase', t.passwordPolicy.requireLowercase],
                  ['requireNumbers',   t.passwordPolicy.requireNumbers],
                  ['requireSpecial',   t.passwordPolicy.requireSpecial],
                ] as [keyof Policy, string][]
              ).map(([field, label]) => (
                <label key={field} className="flex items-center gap-3 cursor-pointer select-none group">
                  <Switch checked={!!policy[field]} onToggle={() => toggle(field)} label={label} />
                  <span className="text-sm text-gray-700 group-hover:text-gray-900">{label}</span>
                  <EtatInterrupteur actif={!!policy[field]} />
                </label>
              ))}
            </div>

            {/* Expiration */}
            <div>
              <label htmlFor={fid('maxAgeDays')} className="block text-sm font-medium text-gray-700 mb-1">
                {t.passwordPolicy.maxAgeDays}
              </label>
              <div className="flex items-center gap-3">
                <input
                  type="number"
                  min={0}
                  max={3650}
                  id={fid('maxAgeDays')} value={policy.maxAgeDays}
                  onChange={e => setPolicy(p => ({ ...p, maxAgeDays: parseInt(e.target.value) || 0 }))}
                  className="input w-24"
                />
                <span className="text-sm text-gray-600">{t.passwordPolicy.maxAgeDaysHint}</span>
              </div>
            </div>

            {/* Verrouillage de compte */}
            <div className="border-t border-gray-100 pt-5">
              <h2 className="text-xl font-semibold text-gray-900 mb-4">{t.passwordPolicy.lockoutSectionTitle}</h2>

              <div className="space-y-4">
                <div>
                  <label htmlFor={fid('maxFailedAttempts')} className="block text-sm font-medium text-gray-700 mb-1">
                    {t.passwordPolicy.maxFailedAttempts}
                  </label>
                  <div className="flex items-center gap-3">
                    <input
                      type="number"
                      min={0}
                      max={100}
                      id={fid('maxFailedAttempts')} value={policy.maxFailedAttempts}
                      onChange={e => setPolicy(p => ({ ...p, maxFailedAttempts: parseInt(e.target.value) || 0 }))}
                      className="input w-24"
                    />
                    <span className="text-sm text-gray-600">{t.passwordPolicy.maxFailedAttemptsHint}</span>
                  </div>
                </div>

                <div className={policy.maxFailedAttempts === 0 ? 'opacity-50 pointer-events-none' : ''}>
                  <label htmlFor={fid('lockoutDuration')} className="block text-sm font-medium text-gray-700 mb-1">
                    {t.passwordPolicy.lockoutDurationMinutes}
                  </label>
                  <div className="flex items-center gap-3">
                    <input
                      type="number"
                      min={1}
                      max={1440}
                      id={fid('lockoutDuration')} value={policy.lockoutDurationMinutes}
                      onChange={e => setPolicy(p => ({ ...p, lockoutDurationMinutes: parseInt(e.target.value) || 15 }))}
                      className="input w-24"
                    />
                    <span className="text-sm text-gray-600">{t.passwordPolicy.lockoutDurationMinutesHint}</span>
                  </div>
                </div>
              </div>
            </div>

            </div>

            <div className="min-w-0 space-y-6">
            {/* Mode de réinitialisation du mot de passe */}
            <div className="max-lg:border-t border-gray-100 max-lg:pt-5">
              <h2 id={fid('resetModeTitle')} className="text-xl font-semibold text-gray-900 mb-1">{t.passwordPolicy.resetModeTitle}</h2>
              <p className="text-sm text-gray-600 mb-3">{t.passwordPolicy.resetModeDesc}</p>
              <select
                id={fid('resetMode')} aria-labelledby={fid('resetModeTitle')} value={policy.passwordResetMode}
                onChange={e => setPolicy(p => ({ ...p, passwordResetMode: e.target.value as PasswordResetMode }))}
                className="input max-w-md"
              >
                <option value="ADMIN">{t.passwordPolicy.resetModeAdmin}</option>
                <option value="EMAIL">{t.passwordPolicy.resetModeEmail}</option>
              </select>
            </div>

            {/* Désactivation par inactivité (#12) */}
            <div className="border-t border-gray-100 pt-5">
              <h2 className="text-xl font-semibold text-gray-900 mb-1">{t.passwordPolicy.inactivityTitle}</h2>
              <p className="text-sm text-gray-600 mb-3">{t.passwordPolicy.inactivityDesc}</p>
              <label htmlFor={fid('inactivityDays')} className="block text-sm font-medium text-gray-700 mb-1">
                {t.passwordPolicy.inactivityDaysLimit}
              </label>
              <div className="flex items-center gap-3">
                <input
                  type="number"
                  min={0}
                  max={3650}
                  id={fid('inactivityDays')} value={policy.inactivityDaysLimit}
                  onChange={e => setPolicy(p => ({ ...p, inactivityDaysLimit: parseInt(e.target.value) || 0 }))}
                  className="input w-24"
                />
                <span className="text-sm text-gray-600">{t.passwordPolicy.inactivityHint}</span>
              </div>
            </div>

            <div className="border-t border-gray-100 pt-5">
              <h2 className="text-xl font-semibold text-gray-900 mb-1">{t.passwordPolicy.selfDeleteTitle}</h2>
              <p className="text-sm text-gray-600 mb-3">{t.passwordPolicy.selfDeleteDesc}</p>
              <label className="inline-flex cursor-pointer select-none items-center gap-3">
                <Switch checked={policy.selfServiceAccountDeletion} onToggle={() => setPolicy(p => ({ ...p, selfServiceAccountDeletion: !p.selfServiceAccountDeletion }))} label={t.passwordPolicy.selfDeleteLabel} />
                <EtatInterrupteur actif={policy.selfServiceAccountDeletion} />
              </label>
            </div>

            {/* Vérification email à l'inscription */}
            <div className="border-t border-gray-100 pt-5">
              <h2 className="text-xl font-semibold text-gray-900 mb-1">{t.passwordPolicy.emailVerifTitle}</h2>
              <p className="text-sm text-gray-600 mb-3">{t.passwordPolicy.emailVerifDesc}</p>
              <label className={`flex items-center gap-3 select-none group ${smtpReady ? 'cursor-pointer' : 'cursor-not-allowed'}`}>
                {/* Sans SMTP prêt, on peut désactiver mais pas activer (comportement inchangé). */}
                <Switch checked={policy.requireEmailVerification} onToggle={() => toggle('requireEmailVerification')}
                  disabled={!smtpReady && !policy.requireEmailVerification} label={t.passwordPolicy.emailVerifLabel} />
                <span className="text-sm text-gray-700 group-hover:text-gray-900">{t.passwordPolicy.emailVerifLabel}</span>
                <EtatInterrupteur actif={policy.requireEmailVerification} />
              </label>
              {!smtpReady && (
                <p className="mt-2 text-sm text-amber-800 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2">
                  <AlertTriangle size={15} className="inline align-[-0.15em] mr-1 text-amber-600" aria-hidden="true" /> {t.mfa.smtpRequired}{' '}
                  <a href="/admin/smtp" className="underline font-medium">{t.mfa.smtpConfigLink}</a>
                </p>
              )}
              {policy.requireEmailVerification && (
                <p className="mt-2 text-sm text-amber-700 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2">
                  <AlertTriangle size={15} className="inline align-[-0.15em] mr-1 text-amber-600" aria-hidden="true" /> {t.passwordPolicy.emailVerifWarning}
                </p>
              )}
            </div>

            </div>
            </div>

            {/* ── Authentification forte (MFA) — masquée tant que non appliquée au login (option a) ── */}
            {MFA_UI_VISIBLE && (
            <div className="border-t border-gray-100 pt-5">
              <h2 className="text-xl font-semibold text-gray-900 mb-1">{t.mfa.sectionTitle}</h2>
              <p className="text-sm text-gray-600 mb-3">{t.mfa.sectionDesc}</p>


              {/* Activer/désactiver le MFA — exige un SMTP activé ET testé (seul canal disponible) */}
              <label className={`flex items-center gap-3 select-none group mb-1 ${smtpReady ? 'cursor-pointer' : 'cursor-not-allowed'}`}>
                <Switch checked={policy.mfaEnabled} onToggle={() => setPolicy(p => ({ ...p, mfaEnabled: !p.mfaEnabled }))}
                  disabled={!smtpReady && !policy.mfaEnabled} label={t.mfa.enableLabel} />
                <span className="text-sm font-medium text-gray-700 group-hover:text-gray-900">{t.mfa.enableLabel}</span>
                <EtatInterrupteur actif={policy.mfaEnabled} />
              </label>
              {!smtpReady && (
                <p className="mb-4 text-sm text-amber-800 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2">
                  <AlertTriangle size={15} className="inline align-[-0.15em] mr-1 text-amber-600" aria-hidden="true" /> {t.mfa.smtpRequired}{' '}
                  <a href="/admin/smtp" className="underline font-medium">{t.mfa.smtpConfigLink}</a>
                </p>
              )}

              {policy.mfaEnabled && (
                <div className="space-y-5 pl-2 border-l-2 border-ebios-100">

                  {/* Méthodes */}
                  <div>
                    <p className="text-sm font-medium text-gray-700 mb-2">{t.mfa.methodsLabel}</p>
                    <div className="space-y-2">
                      <label className="flex items-center gap-2 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={policy.mfaMethodEmail}
                          onChange={e => setPolicy(p => ({ ...p, mfaMethodEmail: e.target.checked }))}
                          className="w-4 h-4 accent-ebios-600"
                        />
                        <span className="text-sm text-gray-700"><Mail size={15} className="inline align-[-0.15em] mr-1.5" aria-hidden="true" /> {t.mfa.methodEmail}</span>
                      </label>
                      {SMS_MFA_AVAILABLE && (
                      <label className="flex items-center gap-2 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={policy.mfaMethodSms}
                          onChange={e => setPolicy(p => ({ ...p, mfaMethodSms: e.target.checked }))}
                          className="w-4 h-4 accent-ebios-600"
                        />
                        <span className="text-sm text-gray-700"><Smartphone size={15} className="inline align-[-0.15em] mr-1.5" aria-hidden="true" /> {t.mfa.methodSms}</span>
                      </label>
                      )}
                    </div>
                    {!policy.mfaMethodEmail && !policy.mfaMethodSms && (
                      <p className="mt-2 text-sm text-red-600">{t.mfa.atLeastOneMethod}</p>
                    )}
                  </div>

                  {policy.mfaMethodEmail && (
                    <div className="rounded-xl border border-ebios-100 bg-ebios-50/50 p-4">
                      <h3 className="text-sm font-semibold text-gray-800">{t.mfa.trustedDeviceTitle}</h3>
                      <p className="mt-1 text-sm text-gray-600">{t.mfa.trustedDeviceDesc}</p>
                      <div className="mt-3 flex flex-wrap items-center gap-3">
                        <label className="inline-flex cursor-pointer select-none items-center gap-3">
                        <Switch checked={policy.trustedDeviceEnabled} onToggle={() => setPolicy(p => ({ ...p, trustedDeviceEnabled: !p.trustedDeviceEnabled }))}
                          label={t.mfa.trustedDeviceEnable} />
                        <span className="text-sm text-gray-700">{t.mfa.trustedDeviceEnable}</span>
                        <EtatInterrupteur actif={policy.trustedDeviceEnabled} />
                        </label>
                        {policy.trustedDeviceEnabled && (
                          <label className="flex items-center gap-2 text-sm lg:ml-auto text-gray-700">
                            {t.mfa.trustedDeviceDuration}
                            <input
                              type="number"
                              min={1}
                              max={90}
                              value={policy.trustedDeviceDurationDays}
                              onChange={e => setPolicy(p => ({ ...p, trustedDeviceDurationDays: Math.max(1, Math.min(90, Number(e.target.value) || 1)) }))}
                              className="input w-20 py-1 text-sm"
                            />
                          </label>
                        )}
                      </div>
                    </div>
                  )}

                  {/* Portée */}
                  <div>
                    <p className="text-sm font-medium text-gray-700 mb-2">{t.mfa.scopeLabel}</p>
                    <div className="flex flex-wrap gap-x-4 gap-y-2">
                      {(['ALL', 'ADMIN_ONLY'] as const).map(scope => (
                        <label key={scope} className="flex items-center gap-2 cursor-pointer">
                          <input
                            type="radio"
                            name="mfaScope"
                            value={scope}
                            checked={policy.mfaScope === scope}
                            onChange={() => setPolicy(p => ({ ...p, mfaScope: scope }))}
                            className="accent-ebios-600"
                          />
                          <span className="text-sm text-gray-700">
                            {scope === 'ALL' ? t.mfa.scopeAll : t.mfa.scopeAdminOnly}
                          </span>
                        </label>
                      ))}
                    </div>
                  </div>

                  {/* Config SMS — visible uniquement si SMS coché */}
                  {SMS_MFA_AVAILABLE && policy.mfaMethodSms && (
                    <div className="bg-gray-50 rounded-xl p-4 space-y-4 border border-gray-200">
                      <p className="text-sm font-semibold text-gray-800"><Smartphone size={15} className="inline align-[-0.15em] mr-1.5" aria-hidden="true" /> {t.mfa.smsProviderTitle}</p>

                      {/* Avertissement sécurité clés */}
                      <p className="text-sm text-amber-700 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2">
                        <AlertTriangle size={15} className="inline align-[-0.15em] mr-1 text-amber-600" aria-hidden="true" /> {t.mfa.smsKeysWarning}
                      </p>

                      {/* Provider */}
                      <div>
                        <label htmlFor={fid('smsProvider')} className="block text-sm font-medium text-gray-700 mb-1">{t.mfa.smsProviderLabel}</label>
                        <select
                          id={fid('smsProvider')} value={policy.smsProvider}
                          onChange={e => setPolicy(p => ({ ...p, smsProvider: e.target.value as SmsProvider }))}
                          className="input text-sm"
                        >
                          <option value="TWILIO">Twilio</option>
                          <option value="OVH">OVH (SMS API)</option>
                          <option value="CUSTOM">{t.mfa.smsProviderCustom}</option>
                        </select>
                      </div>

                      {/* API Key */}
                      <div>
                        <label htmlFor={fid('smsApiKey')} className="block text-sm font-medium text-gray-700 mb-1">
                          {policy.smsProvider === 'TWILIO' ? 'Account SID' :
                           policy.smsProvider === 'OVH'    ? 'Application Key' :
                           t.mfa.smsApiKeyLabel}
                        </label>
                        <input
                          type="text"
                          id={fid('smsApiKey')} value={policy.smsApiKey ?? ''}
                          onChange={e => setPolicy(p => ({ ...p, smsApiKey: e.target.value || null }))}
                          placeholder={t.mfa.smsApiKeyPh}
                          className="input text-sm"
                          autoComplete="off"
                        />
                      </div>

                      {/* API Secret */}
                      <div>
                        <label htmlFor={fid('smsApiSecret')} className="block text-sm font-medium text-gray-700 mb-1">
                          {policy.smsProvider === 'TWILIO' ? 'Auth Token' :
                           policy.smsProvider === 'OVH'    ? 'Application Secret' :
                           t.mfa.smsApiSecretLabel}
                        </label>
                        <input
                          type="password"
                          id={fid('smsApiSecret')} value={policy.smsApiSecret ?? ''}
                          onChange={e => setPolicy(p => ({ ...p, smsApiSecret: e.target.value || null }))}
                          placeholder="••••••••••••"
                          className="input text-sm"
                          autoComplete="new-password"
                        />
                      </div>

                      {/* Sender ID */}
                      <div>
                        <label htmlFor={fid('smsSenderId')} className="block text-sm font-medium text-gray-700 mb-1">{t.mfa.smsSenderIdLabel}</label>
                        <input
                          type="text"
                          id={fid('smsSenderId')} value={policy.smsSenderId ?? ''}
                          onChange={e => setPolicy(p => ({ ...p, smsSenderId: e.target.value || null }))}
                          placeholder={policy.smsProvider === 'TWILIO' ? '+33600000000' : 'ACRA'}
                          className="input text-sm"
                        />
                        <p className="mt-1 text-sm text-gray-600">{t.mfa.smsSenderIdHint}</p>
                      </div>
                    </div>
                  )}
                </div>
              )}
            </div>
            )}

            <div className="pt-2">
              <button
                type="submit"
                disabled={saving || (policy.mfaEnabled && !policy.mfaMethodEmail && !policy.mfaMethodSms)}
                className="btn-primary"
              >
                {saving ? t.saving : t.passwordPolicy.saveBtn}
              </button>
            </div>
          </form>
        )}

        {/* ══════════════════════════════════════════════════════════════════
            Section SSO (Single Sign-On)
            ════════════════════════════════════════════════════════════════ */}
        <div className="mt-10">
          <h2 className="text-xl font-semibold text-gray-900 mb-1">{t.sso.sectionTitle}</h2>
          <p className="text-gray-600 text-sm mb-2">{t.sso.sectionDesc}</p>
          {/* Badge admin-only */}
          <p className="text-sm text-indigo-700 bg-indigo-50 border border-indigo-200 rounded-lg px-3 py-2 mb-6 inline-block">
            {t.sso.adminOnlyNotice}
          </p>

          {ssoLoading ? (
            <div className="text-center py-12 text-gray-600">{t.loading}</div>
          ) : (
            <form onSubmit={handleSsoSave} className="card p-4 sm:p-6 space-y-6">

              {ssoSaved && (
                <div className="bg-green-50 border border-green-200 text-green-700 rounded-xl px-4 py-3 text-sm">
                  <CheckCircle2 size={15} className="inline align-[-0.15em] mr-1 text-green-600" aria-hidden="true" /> {t.sso.savedMsg}
                </div>
              )}
              {ssoError && (
                <div className="bg-red-50 border border-red-200 text-red-700 rounded-xl px-4 py-3 text-sm">
                  <AlertTriangle size={15} className="inline align-[-0.15em] mr-1 text-amber-600" aria-hidden="true" /> {ssoError}
                </div>
              )}

              {/* Bandeau "à venir" */}
              <div className="flex items-start gap-2 bg-blue-50 border border-blue-200 rounded-lg px-3 py-2">
                <Info size={16} className="mt-0.5 shrink-0 text-blue-700" aria-hidden="true" />
                <p className="text-sm text-blue-700">{t.sso.comingSoonNotice}</p>
              </div>

              {/* Avertissement secrets */}
              <p className="text-sm text-amber-700 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2">
                <AlertTriangle size={15} className="inline align-[-0.15em] mr-1 text-amber-600" aria-hidden="true" /> {t.sso.keysWarning}
              </p>

              {/* Toggle SSO activé */}
              <label className="flex items-center gap-3 cursor-pointer select-none group">
                {/* Vrai bouton role="switch" : focusable, activable par Espace et Entrée (WCAG 2.1.1). */}
                <Switch checked={sso.enabled} onToggle={() => setSso(s => ({ ...s, enabled: !s.enabled }))} label={t.sso.enableLabel} />
                <span className="text-sm font-medium text-gray-700 group-hover:text-gray-900">{t.sso.enableLabel}</span>
                <EtatInterrupteur actif={sso.enabled} />
              </label>

              {sso.enabled && (
                <div className="space-y-6 pl-2 border-l-2 border-ebios-100">

                  {/* Aide : brancher un LDAP via OIDC + exemple concret */}
                  <div className="rounded-xl border border-ebios-200 bg-ebios-50 px-4 py-3 text-sm">
                    <p className="font-semibold text-ebios-900 dark:text-ebios-100">{t.sso.ldapHelpTitle}</p>
                    <p className="text-ebios-800/90 dark:text-ebios-200 mt-1 text-sm leading-relaxed">{t.sso.ldapHelpIntro}</p>
                    <p className="font-medium text-ebios-900 dark:text-ebios-100 mt-2 text-sm">{t.sso.ldapHelpExampleTitle}</p>
                    <ul className="mt-1 space-y-0.5 text-sm text-ebios-800/90 dark:text-ebios-200 font-mono">
                      <li>• {t.sso.ldapHelpEx1}</li>
                      <li>• {t.sso.ldapHelpEx2}</li>
                      <li>• {t.sso.ldapHelpEx3}</li>
                    </ul>
                    <p className="text-sm text-ebios-800/90 dark:text-ebios-200 mt-1.5">{t.sso.ldapHelpEx4}</p>
                  </div>

                  {/* Sélecteur de protocole */}
                  <div>
                    <p className="text-sm font-medium text-gray-700 mb-2">{t.sso.protocolLabel}</p>
                    <div className="flex gap-4">
                      {(['SAML', 'OIDC'] as const).map(p => (
                        <label key={p} className="flex items-center gap-2 cursor-pointer">
                          <input
                            type="radio"
                            name="ssoProtocol"
                            value={p}
                            checked={sso.protocol === p}
                            onChange={() => setSso(s => ({ ...s, protocol: p }))}
                            className="accent-ebios-600"
                          />
                          <span className="text-sm font-medium text-gray-700">{p}</span>
                        </label>
                      ))}
                    </div>
                  </div>

                  {/* ── SAML ────────────────────────────────────────────── */}
                  {sso.protocol === 'SAML' && (
                    <div className="bg-gray-50 rounded-xl p-4 space-y-4 border border-gray-200">
                      <p className="text-sm font-semibold text-gray-800"><Lock size={15} className="inline align-[-0.15em] mr-1.5" aria-hidden="true" /> {t.sso.samlSection}</p>
                      <div className="rounded-lg bg-amber-50 border border-amber-200 px-3 py-2 text-sm text-amber-800">
                        {t.sso.samlMaintenanceNotice}
                      </div>

                      {/* SP Entity ID */}
                      <div>
                        <label htmlFor={fid('samlEntityId')} className="block text-sm font-medium text-gray-700 mb-1">{t.sso.samlEntityId}</label>
                        <input type="text" id={fid('samlEntityId')} value={sso.samlEntityId ?? ''} placeholder={t.sso.samlEntityIdPh}
                          onChange={e => setSso(s => ({ ...s, samlEntityId: e.target.value || null }))}
                          className="input text-sm" />
                        <p className="mt-1 text-sm text-gray-600">{t.sso.samlEntityIdHint}</p>
                      </div>

                      {/* IdP SSO URL */}
                      <div>
                        <label htmlFor={fid('samlSsoUrl')} className="block text-sm font-medium text-gray-700 mb-1">{t.sso.samlSsoUrl}</label>
                        <input type="url" id={fid('samlSsoUrl')} value={sso.samlSsoUrl ?? ''} placeholder={t.sso.samlSsoUrlPh}
                          onChange={e => setSso(s => ({ ...s, samlSsoUrl: e.target.value || null }))}
                          className="input text-sm" />
                        <p className="mt-1 text-sm text-gray-600">{t.sso.samlSsoUrlHint}</p>
                      </div>

                      {/* Certificat */}
                      <div>
                        <label htmlFor={fid('samlCertificate')} className="block text-sm font-medium text-gray-700 mb-1">{t.sso.samlCertificate}</label>
                        <textarea rows={5} id={fid('samlCertificate')} value={sso.samlCertificate ?? ''} placeholder={t.sso.samlCertPh}
                          onChange={e => setSso(s => ({ ...s, samlCertificate: e.target.value || null }))}
                          className="input text-xs font-mono resize-y" />
                        <p className="mt-1 text-sm text-gray-600">{t.sso.samlCertHint}</p>
                      </div>

                      {/* Algorithme de signature */}
                      <div>
                        <label htmlFor={fid('samlSignAlgo')} className="block text-sm font-medium text-gray-700 mb-1">{t.sso.samlSignAlgo}</label>
                        <select id={fid('samlSignAlgo')} value={sso.samlSignAlgorithm}
                          onChange={e => setSso(s => ({ ...s, samlSignAlgorithm: e.target.value as SsoSignAlgo }))}
                          className="input text-sm">
                          <option value="RSA-SHA256">RSA-SHA256 (recommandé)</option>
                          <option value="RSA-SHA1">RSA-SHA1 (legacy)</option>
                        </select>
                      </div>
                    </div>
                  )}

                  {/* ── OIDC ────────────────────────────────────────────── */}
                  {sso.protocol === 'OIDC' && (
                    <div className="bg-gray-50 rounded-xl p-4 space-y-4 border border-gray-200">
                      <p className="text-sm font-semibold text-gray-800"><Lock size={15} className="inline align-[-0.15em] mr-1.5" aria-hidden="true" /> {t.sso.oidcSection}</p>

                      {/* Issuer URL */}
                      <div>
                        <label htmlFor={fid('oidcIssuerUrl')} className="block text-sm font-medium text-gray-700 mb-1">{t.sso.oidcIssuerUrl}</label>
                        <input type="url" id={fid('oidcIssuerUrl')} value={sso.oidcIssuerUrl ?? ''} placeholder={t.sso.oidcIssuerUrlPh}
                          onChange={e => setSso(s => ({ ...s, oidcIssuerUrl: e.target.value || null }))}
                          className="input text-sm" />
                        <p className="mt-1 text-sm text-gray-600">{t.sso.oidcIssuerUrlHint}</p>
                      </div>

                      {/* Client ID */}
                      <div>
                        <label htmlFor={fid('oidcClientId')} className="block text-sm font-medium text-gray-700 mb-1">{t.sso.oidcClientId}</label>
                        <input type="text" id={fid('oidcClientId')} value={sso.oidcClientId ?? ''} placeholder={t.sso.oidcClientIdPh}
                          onChange={e => setSso(s => ({ ...s, oidcClientId: e.target.value || null }))}
                          className="input text-sm" autoComplete="off" />
                      </div>

                      {/* Client Secret */}
                      <div>
                        <label htmlFor={fid('oidcClientSecret')} className="block text-sm font-medium text-gray-700 mb-1">{t.sso.oidcClientSecret}</label>
                        <input type="password" id={fid('oidcClientSecret')} value={sso.oidcClientSecret ?? ''} placeholder="••••••••••••"
                          onChange={e => setSso(s => ({ ...s, oidcClientSecret: e.target.value || null }))}
                          className="input text-sm" autoComplete="new-password" />
                      </div>

                      {/* Scopes */}
                      <div>
                        <label htmlFor={fid('oidcScopes')} className="block text-sm font-medium text-gray-700 mb-1">{t.sso.oidcScopes}</label>
                        <input type="text" id={fid('oidcScopes')} value={sso.oidcScopes}
                          onChange={e => setSso(s => ({ ...s, oidcScopes: e.target.value }))}
                          className="input text-sm" />
                        <p className="mt-1 text-sm text-gray-600">{t.sso.oidcScopesHint}</p>
                      </div>

                      {/* Redirect URI (read-only) */}
                      <div>
                        <label htmlFor={fid('oidcRedirectUri')} className="block text-sm font-medium text-gray-700 mb-1">{t.sso.oidcRedirectUri}</label>
                        <input type="text" readOnly
                          id={fid('oidcRedirectUri')} value={typeof window !== 'undefined' ? `${window.location.origin}/api/auth/callback/sso` : '/api/auth/callback/sso'}
                          className="input text-sm bg-gray-100 text-gray-600 cursor-default select-all" />
                        <p className="mt-1 text-sm text-gray-600">{t.sso.oidcRedirectUriHint}</p>
                      </div>
                    </div>
                  )}

                  {/* ── Paramètres communs ───────────────────────────────── */}
                  <div className="border-t border-gray-100 pt-4 space-y-4">
                    <p className="text-sm font-semibold text-gray-800">{t.sso.commonSection}</p>

                    {/* Auto-provisioning */}
                    <label className="flex items-start gap-3 cursor-pointer select-none group">
                      <Switch checked={sso.autoProvision} onToggle={() => setSso(s => ({ ...s, autoProvision: !s.autoProvision }))}
                        label={t.sso.autoProvision} />
                      <div>
                        <span className="text-sm font-medium text-gray-700 group-hover:text-gray-900">{t.sso.autoProvision}</span>{' '}
                        <EtatInterrupteur actif={sso.autoProvision} />
                        <p className="text-sm text-gray-600 mt-0.5">{t.sso.autoProvisionDesc}</p>
                      </div>
                    </label>

                    {/* Rôle par défaut — visible si autoProvision */}
                    {sso.autoProvision && (
                      <div>
                        <label htmlFor={fid('defaultRole')} className="block text-sm font-medium text-gray-700 mb-1">{t.sso.defaultRole}</label>
                        <select id={fid('defaultRole')} value={sso.defaultRole}
                          onChange={e => setSso(s => ({ ...s, defaultRole: e.target.value as UserRoleEnum }))}
                          className="input text-sm">
                          {/* Libellés traduits ; la valeur envoyée reste le code du rôle. */}
                          {SSO_DEFAULT_ROLES.map(r => <option key={r} value={r}>{t.roles[r] ?? r}</option>)}
                        </select>
                        <p className="mt-1 text-sm text-gray-600">{t.sso.defaultRoleHint}</p>
                      </div>
                    )}

                    {/* Domaines autorisés */}
                    <div>
                      <label htmlFor={fid('allowedDomains')} className="block text-sm font-medium text-gray-700 mb-1">{t.sso.allowedDomains}</label>
                      <input type="text" id={fid('allowedDomains')} value={sso.allowedDomains ?? ''} placeholder={t.sso.allowedDomainsPh}
                        onChange={e => setSso(s => ({ ...s, allowedDomains: e.target.value || null }))}
                        className="input text-sm" />
                      <p className="mt-1 text-sm text-gray-600">{t.sso.allowedDomainsHint}</p>
                    </div>

                    {/* RBAC piloté par l'IdP : groupes → rôles */}
                    <div className="pt-2 border-t border-gray-100">
                      <p className="text-sm font-semibold text-gray-800 mb-2">{t.sso.rbacSection}</p>
                      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                        <div>
                          <label htmlFor={fid('groupsClaim')} className="block text-sm font-medium text-gray-700 mb-1">{t.sso.groupsClaim}</label>
                          <input type="text" id={fid('groupsClaim')} value={sso.oidcGroupsClaim ?? ''} placeholder="groups"
                            onChange={e => setSso(s => ({ ...s, oidcGroupsClaim: e.target.value || null }))}
                            className="input text-sm" />
                          <p className="mt-1 text-sm text-gray-600">{t.sso.groupsClaimHint}</p>
                        </div>
                        <div className="md:col-span-2">
                          <label htmlFor={fid('roleMapping')} className="block text-sm font-medium text-gray-700 mb-1">{t.sso.roleMapping}</label>
                          <textarea id={fid('roleMapping')} value={roleMappingText} rows={4} placeholder={t.sso.roleMappingPh}
                            onChange={e => setRoleMappingText(e.target.value)}
                            className="input text-sm font-mono" />
                          <p className="mt-1 text-sm text-gray-600">{t.sso.roleMappingHint}</p>
                        </div>
                      </div>
                    </div>
                  </div>
                </div>
              )}

              {/* Bouton sauvegarde */}
              <div className="pt-2">
                <button type="submit" disabled={ssoSaving} className="btn-primary">
                  {ssoSaving ? t.saving : t.sso.saveBtn}
                </button>
              </div>
            </form>
          )}
        </div>
      </EspaceParametres>
      </main>
    </div>
  )
}
