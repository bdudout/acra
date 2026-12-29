'use client'

import { useState, useEffect } from 'react'
import { AlertTriangle, Check, CheckCircle2, Globe, Lock, Monitor, Moon, Palette, Sun, User, type LucideIcon } from 'lucide-react'
import Navbar from '@/components/Navbar'
import { useTranslation } from '@/lib/i18n/context'
import { apiErrorMessage } from '@/lib/api-error'
import { rouvrirSession } from '@/lib/rouvrir-session'
import { LOCALES, LOCALE_LABELS } from '@/lib/i18n'
import { useTheme, type ThemeMode } from '@/lib/theme'
import SelfServiceDeletionPanel from '@/components/SelfServiceDeletionPanel'
import RecapActionsToggle from '@/components/RecapActionsToggle'
import EnTetePage from '@/components/ui/EnTetePage'
import Illustration from '@/components/ui/Illustration'

// Validation locale de la politique de mots de passe (miroir de src/lib/password-policy.ts)
interface PolicyShape {
  minLength: number
  requireUppercase: boolean
  requireLowercase: boolean
  requireNumbers: boolean
  requireSpecial: boolean
}

const DEFAULT_POLICY: PolicyShape = {
  minLength: 12,
  requireUppercase: true,
  requireLowercase: true,
  requireNumbers: true,
  requireSpecial: true,
}

function checkPassword(password: string, policy: PolicyShape, l: { ruleMinLength: string; ruleUppercase: string; ruleLowercase: string; ruleDigit: string; ruleSpecial: string }) {
  return [
    { ok: password.length >= policy.minLength,         label: l.ruleMinLength.replace('{min}', String(policy.minLength)) },
    { ok: !policy.requireUppercase || /[A-Z]/.test(password), label: l.ruleUppercase },
    { ok: !policy.requireLowercase || /[a-z]/.test(password), label: l.ruleLowercase },
    { ok: !policy.requireNumbers  || /[0-9]/.test(password), label: l.ruleDigit },
    { ok: !policy.requireSpecial  || /[^A-Za-z0-9]/.test(password), label: l.ruleSpecial },
  ]
}

const THEME_OPTIONS: { value: ThemeMode; Icon: LucideIcon }[] = [
  { value: 'light',  Icon: Sun },
  { value: 'dark',   Icon: Moon },
  { value: 'system', Icon: Monitor },
]

export default function ProfilePage() {
  const { t, locale, setLocale } = useTranslation()
  const { theme, setTheme } = useTheme()

  // ── État profil ──────────────────────────────────────────────────────
  const [name,        setName]        = useState('')
  const [email,       setEmail]       = useState('')
  const [phone,       setPhone]       = useState('')
  const [savingProfile, setSavingProfile] = useState(false)
  const [profileSuccess, setProfileSuccess] = useState(false)
  const [profileError,   setProfileError]   = useState('')
  const [selfServiceAccountDeletion, setSelfServiceAccountDeletion] = useState(false)
  // G5b : préférence du récapitulatif « Mes actions » (null tant que le profil n'est pas chargé).
  const [recapActionsActif, setRecapActionsActif] = useState<boolean | null>(null)

  // ── État mot de passe ────────────────────────────────────────────────
  const [currentPassword, setCurrentPassword] = useState('')
  const [newPassword,     setNewPassword]     = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [savingPwd,    setSavingPwd]    = useState(false)
  const [pwdSuccess,   setPwdSuccess]   = useState(false)
  const [pwdError,     setPwdError]     = useState('')

  // ── Politique de mots de passe (récupérée depuis l'API admin) ────────
  const [policy, setPolicy] = useState<PolicyShape>(DEFAULT_POLICY)

  useEffect(() => {
    // Charger les infos de l'utilisateur courant
    fetch('/api/user/profile')
      .then(r => r.json())
      .then(d => {
        if (d.user) {
          setName(d.user.name || '')
          setEmail(d.user.email || '')
          setPhone(d.user.phone || '')
          setSelfServiceAccountDeletion(d.selfServiceAccountDeletion === true)
          setRecapActionsActif(d.user.recapActionsActif !== false)
        }
      })
      .catch(() => {})

    // Charger la politique de mots de passe active
    fetch('/api/auth/password-policy')
      .then(r => r.json())
      .then(d => { if (d && typeof d.minLength === 'number') setPolicy(d) })
      .catch(() => {})
  }, [])

  // Indicateurs de force du mot de passe
  const pwdChecks = newPassword ? checkPassword(newPassword, policy, t.passwordPolicy) : []
  const pwdStrong = pwdChecks.length > 0 && pwdChecks.every(c => c.ok)

  async function handleProfileSubmit(e: React.FormEvent) {
    e.preventDefault()
    setProfileError('')
    setProfileSuccess(false)
    setSavingProfile(true)
    const res = await fetch('/api/user/profile', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name, phone }),
    })
    setSavingProfile(false)
    if (res.ok) {
      setProfileSuccess(true)
    } else {
      const d = await res.json()
      setProfileError(apiErrorMessage(d.error, t, t.error))
    }
  }

  async function handlePasswordSubmit(e: React.FormEvent) {
    e.preventDefault()
    setPwdError('')
    setPwdSuccess(false)

    if (newPassword !== confirmPassword) {
      setPwdError(t.profile.mismatch)
      return
    }
    if (!pwdStrong) {
      setPwdError(t.passwordPolicy.policyError)
      return
    }

    setSavingPwd(true)
    const res = await fetch('/api/user/password', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ currentPassword, newPassword }),
    })
    const session = res.ok && await rouvrirSession(email, newPassword)
    setSavingPwd(false)

    if (res.ok) {
      if (!session) return
      setPwdSuccess(true)
      setCurrentPassword('')
      setNewPassword('')
      setConfirmPassword('')
    } else {
      const d = await res.json()
      setPwdError(d.error === 'PASSWORD_POLICY' ? t.passwordPolicy.policyError : apiErrorMessage(d.error, t, t.error))
    }
  }

  return (
    <div className="min-h-screen bg-gray-50">
      <Navbar />
      <main id="main-content" tabIndex={-1} className="cadre py-8">
        <EnTetePage titre={t.profile.title} actions={<Illustration id="B7" className="h-[84px] w-28 max-sm:hidden!" />} />

        <div className="grid items-start gap-6 lg:grid-cols-2">
        <div className="min-w-0 space-y-6">
        {/* ── Section identité ──────────────────────────────────────── */}
        <div className="card p-4 sm:p-6">
          <h2 className="text-xl font-semibold text-gray-900 mb-4"><User size={20} className="inline align-[-0.15em] mr-2" aria-hidden="true" /> {t.profile.identityTitle}</h2>

          {profileSuccess && (
            <div className="mb-4 bg-green-50 border border-green-200 text-green-700 rounded-xl px-4 py-3 text-sm">
              <CheckCircle2 size={15} className="inline align-[-0.15em] mr-1 text-green-600" aria-hidden="true" /> {t.profile.identitySuccess}
            </div>
          )}
          {profileError && (
            <div className="mb-4 bg-red-50 border border-red-200 text-red-700 rounded-xl px-4 py-3 text-sm">
              <AlertTriangle size={15} className="inline align-[-0.15em] mr-1 text-amber-600" aria-hidden="true" /> {profileError}
            </div>
          )}

          <form onSubmit={handleProfileSubmit} className="space-y-4">
            <div>
              <label htmlFor="profile-name" className="block text-sm font-medium text-gray-700 mb-1">
                {t.profile.nameLabel}
              </label>
              <input
                id="profile-name"
                autoComplete="name"
                type="text"
                value={name}
                onChange={e => setName(e.target.value)}
                placeholder={t.profile.namePh}
                required
                className="input w-full"
              />
            </div>
            <div>
              <label htmlFor="profile-email" className="block text-sm font-medium text-gray-700 mb-1">
                {t.profile.emailLabel}
              </label>
              <input
                id="profile-email"
                type="email"
                value={email}
                disabled
                className="input w-full bg-gray-50 text-gray-500 cursor-not-allowed"
                title={t.a11y.emailReadonly}
              />
              <p className="text-sm text-gray-600 mt-1">{t.profile.emailHint}</p>
            </div>
            <div>
              <label htmlFor="profile-phone" className="block text-sm font-medium text-gray-700 mb-1">
                {t.profile.phoneLabel}
              </label>
              <input
                id="profile-phone"
                autoComplete="tel"
                type="tel"
                value={phone}
                onChange={e => setPhone(e.target.value)}
                className="input w-full"
                placeholder="+33 6 12 34 56 78"
              />
              <p className="text-sm text-gray-600 mt-1">{t.profile.phoneHint}</p>
            </div>
            <button
              type="submit"
              disabled={savingProfile}
              className="btn-primary max-sm:w-full"
            >
              {savingProfile ? t.saving : t.profile.saveIdentityBtn}
            </button>
          </form>
        </div>

        {/* ── Section mot de passe ──────────────────────────────────── */}
        <div className="card p-4 sm:p-6">
          <h2 className="text-xl font-semibold text-gray-900 mb-4"><Lock size={20} className="inline align-[-0.15em] mr-2" aria-hidden="true" /> {t.profile.changePassword}</h2>

          {pwdSuccess && (
            <div className="mb-4 bg-green-50 border border-green-200 text-green-700 rounded-xl px-4 py-3 text-sm">
              <CheckCircle2 size={15} className="inline align-[-0.15em] mr-1 text-green-600" aria-hidden="true" /> {t.profile.successMsg}
            </div>
          )}
          {pwdError && (
            <div className="mb-4 bg-red-50 border border-red-200 text-red-700 rounded-xl px-4 py-3 text-sm">
              <AlertTriangle size={15} className="inline align-[-0.15em] mr-1 text-amber-600" aria-hidden="true" /> {pwdError}
            </div>
          )}

          <form onSubmit={handlePasswordSubmit} className="space-y-4">
            <div>
              <label htmlFor="profile-current-password" className="block text-sm font-medium text-gray-700 mb-1">
                {t.profile.currentPassword}
              </label>
              <input
                id="profile-current-password"
                autoComplete="current-password"
                type="password"
                value={currentPassword}
                onChange={e => setCurrentPassword(e.target.value)}
                placeholder={t.profile.currentPh}
                required
                className="input w-full"
              />
            </div>
            <div>
              <label htmlFor="profile-new-password" className="block text-sm font-medium text-gray-700 mb-1">
                {t.profile.newPassword}
              </label>
              <input
                id="profile-new-password"
                autoComplete="new-password"
                type="password"
                value={newPassword}
                onChange={e => setNewPassword(e.target.value)}
                placeholder={t.profile.newPh}
                required
                className={`input w-full ${newPassword && (pwdStrong ? 'border-green-400' : 'border-orange-400')}`}
              />
              {/* Indicateurs de politique en temps réel */}
              {newPassword && (
                <div className="mt-2 space-y-1">
                  {pwdChecks.map((c, i) => (
                    <div key={i} className={`flex items-center gap-2 text-sm ${c.ok ? 'text-green-700' : 'text-orange-700'}`}>
                      <span>{c.ok ? '✓' : '✗'}</span>
                      <span>{c.label}</span>
                    </div>
                  ))}
                </div>
              )}
            </div>
            <div>
              <label htmlFor="profile-confirm-password" className="block text-sm font-medium text-gray-700 mb-1">
                {t.profile.confirmPassword}
              </label>
              <input
                id="profile-confirm-password"
                autoComplete="new-password"
                type="password"
                value={confirmPassword}
                onChange={e => setConfirmPassword(e.target.value)}
                placeholder={t.profile.confirmPh}
                required
                className={`input w-full ${
                  confirmPassword
                    ? confirmPassword === newPassword ? 'border-green-400' : 'border-red-400'
                    : ''
                }`}
              />
              {confirmPassword && confirmPassword !== newPassword && (
                <p className="text-sm text-red-700 mt-1">{t.profile.mismatch}</p>
              )}
            </div>
            <button
              type="submit"
              disabled={savingPwd || !pwdStrong || newPassword !== confirmPassword}
              className="btn-primary max-sm:w-full disabled:opacity-50 disabled:cursor-not-allowed"
            >
              {savingPwd ? t.saving : t.profile.updateBtn}
            </button>
          </form>
        </div>
        </div>

        <div className="min-w-0 space-y-6">
        {/* ── Récapitulatif « Mes actions » par e-mail (G5b) ─────────── */}
        {recapActionsActif !== null && <RecapActionsToggle initial={recapActionsActif} />}

        {/* ── Section langue ────────────────────────────────────────── */}
        <div className="card p-4 sm:p-6">
          <h2 id="profile-langue" className="text-xl font-semibold text-gray-900 mb-4"><Globe size={20} className="inline align-[-0.15em] mr-2" aria-hidden="true" /> {t.interfaceLanguage}</h2>
          <div role="group" aria-labelledby="profile-langue" className="grid grid-cols-2 sm:grid-cols-3 gap-2">
            {LOCALES.map(l => (
              <button
                key={l}
                type="button"
                aria-pressed={l === locale}
                onClick={() => setLocale(l)}
                className={`flex items-center gap-2 px-3 py-2.5 rounded-xl border text-sm font-medium transition-colors ${
                  l === locale
                    ? 'bg-ebios-50 border-ebios-300 text-ebios-700 shadow-xs'
                    : 'bg-white border-gray-200 text-gray-700 hover:border-gray-300 hover:bg-gray-50'
                }`}
              >
                <span>{LOCALE_LABELS[l]}</span>
                {l === locale && <Check size={16} className="ml-auto shrink-0 text-ebios-700" aria-hidden="true" />}
              </button>
            ))}
          </div>
        </div>

        {/* ── Section thème ─────────────────────────────────────────── */}
        <div className="card p-4 sm:p-6">
          <h2 id="profile-theme" className="text-xl font-semibold text-gray-900 mb-4"><Palette size={20} className="inline align-[-0.15em] mr-2" aria-hidden="true" /> {t.profile.themeTitle}</h2>
          <div role="group" aria-labelledby="profile-theme" className="grid grid-cols-1 sm:grid-cols-3 gap-2">
            {THEME_OPTIONS.map(({ value, Icon }) => {
              const label = value === 'light'
                ? t.profile.themeLight
                : value === 'dark'
                  ? t.profile.themeDark
                  : t.profile.themeSystem
              const desc = value === 'light'
                ? t.profile.themeLightDesc
                : value === 'dark'
                  ? t.profile.themeDarkDesc
                  : t.profile.themeSystemDesc
              return (
                <button
                  key={value}
                  type="button"
                  aria-pressed={value === theme}
                  onClick={() => setTheme(value)}
                  className={`flex flex-col items-center gap-1 px-3 py-3 rounded-xl border text-sm font-medium transition-colors ${
                    value === theme
                      ? 'bg-ebios-50 border-ebios-300 text-ebios-700 shadow-xs'
                      : 'bg-white border-gray-200 text-gray-700 hover:border-gray-300 hover:bg-gray-50'
                  }`}
                >
                  <Icon size={20} aria-hidden="true" />
                  <span>{label}</span>
                  <span className={`text-sm text-center leading-tight font-normal ${value === theme ? 'text-ebios-700' : 'text-gray-600'}`}>{desc}</span>
                  {value === theme && <Check size={16} className="text-ebios-700" aria-hidden="true" />}
                </button>
              )
            })}
          </div>
        </div>
        </div>
        </div>

        {/* Suppression autonome (option d'instance) : après les réglages courants. */}
        <div className="mt-6">
        <SelfServiceDeletionPanel
          enabled={selfServiceAccountDeletion}
          labels={{
            title: t.profile.deleteAccountTitle,
            description: t.profile.deleteAccountDesc,
            confirmation: t.profile.deleteAccountConfirm,
            button: t.profile.deleteAccountButton,
            error: t.profile.deleteAccountError,
            password: t.profile.currentPassword,
          }}
        />
        </div>
      </main>
    </div>
  )
}
