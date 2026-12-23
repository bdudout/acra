'use client'

import { Suspense, useState, useEffect } from 'react'
import { signIn } from 'next-auth/react'
import { useRouter, useSearchParams } from 'next/navigation'
import Image from 'next/image'
import Link from 'next/link'
import { useTranslation } from '@/lib/i18n/context'
import { useBranding } from '@/components/BrandingProvider'
import { cheminRetourSur } from '@/lib/callback-url'
import LanguageSwitcher from '@/components/LanguageSwitcher'

function SignInForm() {
  const router = useRouter()
  const params = useSearchParams()
  const { t } = useTranslation()
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)
  // ── Étape MFA (déclenchée si la politique l'exige) ──
  const [step, setStep] = useState<'credentials' | 'mfa'>('credentials')
  const [mfaCode, setMfaCode] = useState('')
  const [mfaChannel, setMfaChannel] = useState('EMAIL')
  const [mfaMasked, setMfaMasked] = useState('')
  const [mfaTrustEligible, setMfaTrustEligible] = useState(false)
  const [trustDevice, setTrustDevice] = useState(false)

  // Évalué au clic (navigateur) : jamais d'adresse externe après la connexion.
  const destination = () => cheminRetourSur(params.get('callbackUrl'), window.location.origin)

  // SSO d'entreprise : bouton affiché seulement si un provider est configuré et actif.
  const [ssoOn, setSsoOn] = useState(false)
  useEffect(() => {
    fetch('/api/auth/sso-enabled').then(r => r.ok ? r.json() : { enabled: false }).then(d => setSsoOn(!!d.enabled)).catch(() => {})
    // Un refus SSO redirige ici avec ?error= → message générique.
    if (params.get('error')) setError(t.auth.signIn.ssoError)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  function handleResult(res: { error?: string | null } | undefined) {
    if (res?.error) {
      const err = res.error
      if (err.includes('MFA_REQUIRED')) {
        const parts = err.split('::')
        setMfaChannel(parts[1] || 'EMAIL')
        setMfaMasked(parts[2] || '')
        setMfaTrustEligible(parts[3] === 'TRUSTED_DEVICE')
        setTrustDevice(false)
        setStep('mfa'); setMfaCode(''); setError('')
        return
      }
      if (err.includes('MFA_INVALID'))     { setError(t.auth.signIn.mfaInvalid); return }
      if (err.includes('MFA_SEND_FAILED')) { setError(t.auth.signIn.mfaErrorSend); return }
      if (err.includes('MFA_NO_METHOD'))   { setError(t.auth.signIn.mfaNoMethod); return }
      // Démo : adresse non vérifiée → rediriger vers la saisie du code de vérification.
      if (err.includes('EMAIL_NOT_VERIFIED')) {
        router.push(`/auth/verify-email?email=${encodeURIComponent(email)}`)
        return
      }
      if (err.includes('ACCOUNT_LOCKED::')) {
        const ms = Number(err.split('::')[1])
        const minutes = Number.isFinite(ms) ? Math.max(1, Math.ceil(ms / 60_000)) : 1
        setError(t.auth.signIn.errorLockedFor(minutes))
        return
      }
      // Store partagé (Redis) injoignable : connexion refusée (comportement « fermé »), message dédié
      // plutôt que « mot de passe incorrect » (code stable de lib/redis-resp.ts).
      if (err.includes('redis_indisponible')) { setError(t.auth.signIn.errorUnavailable); return }
      const blocked = ['ACCOUNT_LOCKED', 'ACCOUNT_SUSPENDED', 'TOO_MANY_ATTEMPTS']
      setError(blocked.some(c => err.includes(c)) ? t.auth.signIn.errorBlocked : t.auth.signIn.error)
    } else {
      router.push(destination())
    }
  }

  async function submitCredentials(e: React.FormEvent) {
    e.preventDefault(); setError(''); setLoading(true)
    const res = await signIn('credentials', { email, password, redirect: false })
    setLoading(false); handleResult(res ?? undefined)
  }

  async function submitMfa(e: React.FormEvent) {
    e.preventDefault(); setError(''); setLoading(true)
    const res = await signIn('credentials', { email, password, mfaCode, mfaChannel, redirect: false })
    setLoading(false)
    if (!res?.error) {
      if (trustDevice) await fetch('/api/auth/trusted-device', { method: 'POST' }).catch(() => {})
      router.push(destination())
      return
    }
    handleResult(res)
  }

  async function resendCode() {
    setError(''); setLoading(true)
    const res = await signIn('credentials', { email, password, mfaChannel, redirect: false })
    setLoading(false); handleResult(res ?? undefined)
  }

  // ── Étape 2 : saisie du code MFA ──
  if (step === 'mfa') {
    return (
      <>
        <h2 className="text-xl font-semibold text-gray-800 mb-1">{t.auth.signIn.mfaTitle}</h2>
        <p className="text-sm text-gray-500 mb-5">
          {t.auth.signIn.mfaSentTo} <span className="font-medium text-gray-700">{mfaMasked}</span>
        </p>

        {error && (
          <div className="bg-red-50 border border-red-200 text-red-700 rounded-lg px-4 py-3 text-sm mb-4">{error}</div>
        )}

        <form onSubmit={submitMfa} className="space-y-4">
          <div>
            <label htmlFor="signin-mfa-code" className="block text-sm font-medium text-gray-700 mb-1">{t.auth.signIn.mfaCodeLabel}</label>
            <input
              id="signin-mfa-code"
              type="text" inputMode="numeric" autoComplete="one-time-code" autoFocus required
              maxLength={6} value={mfaCode}
              onChange={e => setMfaCode(e.target.value.replace(/\D/g, ''))}
              className="w-full border border-gray-300 rounded-lg px-3 py-2.5 text-center text-lg tracking-[0.4em] font-mono focus:outline-hidden focus:ring-2 focus:ring-ebios-500 focus:border-transparent"
              placeholder="••••••"
            />
          </div>

          <button type="submit" disabled={loading || mfaCode.length < 6}
            className="w-full bg-ebios-600 hover:bg-ebios-700 disabled:opacity-60 text-white font-medium py-2.5 rounded-lg transition-colors">
            {loading ? t.auth.signIn.submitting : t.auth.signIn.mfaSubmit}
          </button>

          {mfaTrustEligible && (
            <label className="flex cursor-pointer items-start gap-2 rounded-lg border border-ebios-100 bg-ebios-50 p-3 text-sm text-gray-700">
              <input
                type="checkbox"
                checked={trustDevice}
                onChange={e => setTrustDevice(e.target.checked)}
                className="mt-0.5 h-4 w-4 accent-ebios-600"
              />
              <span>{t.auth.signIn.trustDevice}</span>
            </label>
          )}
        </form>

        <div className="flex items-center justify-between mt-4 text-sm">
          <button type="button" onClick={() => { setStep('credentials'); setError(''); setMfaCode('') }}
            className="text-gray-500 hover:text-ebios-600 hover:underline">
            {t.auth.signIn.mfaBack}
          </button>
          <button type="button" onClick={resendCode} disabled={loading}
            className="text-ebios-600 hover:underline font-medium disabled:opacity-60">
            {t.auth.signIn.mfaResend}
          </button>
        </div>
      </>
    )
  }

  // ── Étape 1 : identifiants ──
  return (
    <>
      <h2 className="text-xl font-semibold text-gray-800 mb-6">{t.auth.signIn.title}</h2>

      {params.get('invitation') === '1' && !error && (
        <div role="status" className="bg-green-50 border border-green-200 text-green-800 rounded-lg px-4 py-3 text-sm mb-4">
          {t.invitations.created}
        </div>
      )}

      {error && (
        <div className="bg-red-50 border border-red-200 text-red-700 rounded-lg px-4 py-3 text-sm mb-4">
          {error}
        </div>
      )}

      <form onSubmit={submitCredentials} className="space-y-4">
        <div>
          <label htmlFor="signin-email" className="block text-sm font-medium text-gray-700 mb-1">{t.auth.email}</label>
          <input
            id="signin-email"
            autoComplete="username"
            type="email"
            required
            value={email}
            onChange={e => setEmail(e.target.value)}
            className="w-full border border-gray-300 rounded-lg px-3 py-2.5 text-sm focus:outline-hidden focus:ring-2 focus:ring-ebios-500 focus:border-transparent"
            placeholder={t.auth.emailPh}
          />
        </div>

        <div>
          <label htmlFor="signin-password" className="block text-sm font-medium text-gray-700 mb-1">{t.auth.password}</label>
          <input
            id="signin-password"
            autoComplete="current-password"
            type="password"
            required
            value={password}
            onChange={e => setPassword(e.target.value)}
            className="w-full border border-gray-300 rounded-lg px-3 py-2.5 text-sm focus:outline-hidden focus:ring-2 focus:ring-ebios-500 focus:border-transparent"
            placeholder={t.auth.passwordPh}
          />
        </div>

        <button
          type="submit"
          disabled={loading}
          className="w-full bg-ebios-600 hover:bg-ebios-700 disabled:opacity-60 text-white font-medium py-2.5 rounded-lg transition-colors"
        >
          {loading ? t.auth.signIn.submitting : t.auth.signIn.submit}
        </button>
      </form>

      {ssoOn && (
        <>
          <div className="flex items-center gap-3 my-4">
            <span className="h-px flex-1 bg-gray-200" />
            <span className="text-xs uppercase text-gray-400">{t.auth.signIn.ssoOr}</span>
            <span className="h-px flex-1 bg-gray-200" />
          </div>
          <button
            type="button"
            onClick={() => signIn('sso', { callbackUrl: destination() })}
            className="w-full border border-gray-300 hover:bg-gray-50 text-gray-700 font-medium py-2.5 rounded-lg transition-colors"
          >
            {t.auth.signIn.ssoButton}
          </button>
        </>
      )}

      <p className="text-center text-sm mt-4">
        <Link href="/auth/forgot-password" className="text-gray-500 hover:text-ebios-600 hover:underline">
          {t.auth.signIn.forgotPassword}
        </Link>
      </p>

      <p className="text-center text-sm text-gray-600 mt-4">
        {t.auth.signIn.noAccount}{' '}
        <Link href="/auth/register" className="text-ebios-600 hover:underline font-medium">
          {t.auth.signIn.createLink}
        </Link>
      </p>
    </>
  )
}

export default function SignInPage() {
  const { t } = useTranslation()
  const branding = useBranding()

  return (
    <div className="min-h-screen bg-linear-to-br from-ebios-950 to-ebios-800 flex items-center justify-center p-4">
      <div className="bg-white rounded-2xl shadow-2xl w-full max-w-md p-8">
        <div className="text-center mb-8">
          <Image src="/logo-mark.png" alt="" width={334} height={384} priority className="h-16 w-auto mx-auto mb-3" />
          <h1 className="text-2xl font-bold text-gray-900">{branding.nom}</h1>
          <p className="text-gray-500 text-sm mt-1">{branding.baseline}</p>
        </div>

        <Suspense fallback={
          <div className="flex items-center justify-center py-8">
            <div className="animate-spin w-6 h-6 border-2 border-ebios-500 border-t-transparent rounded-full" />
          </div>
        }>
          <SignInForm />
        </Suspense>

      <div className="flex justify-center mt-6">
        <LanguageSwitcher />
      </div>
      <Link href="/" className="mt-4 flex min-h-11 items-center justify-center rounded-lg border border-gray-200 px-4 text-sm font-medium text-gray-600 transition-colors hover:bg-gray-50 hover:text-ebios-700">
        {t.auth.signIn.backToHome}
      </Link>
    </div>
    </div>
  )
}
