// ─── Configuration NextAuth (authentification) ────────────────────────────────
//
// Options NextAuth de l'application : provider Credentials (email + mot de passe
// bcrypt), adaptateur Prisma, et toute la chaîne de sécurité à la connexion —
// rate-limiting, verrouillage après échecs (login-lockout), expiration de mot de
// passe (password-policy), vérification d'email, MFA (mfa/mfa-service),
// journalisation d'audit et cookie de session résolu (auth-cookies).
// Point d'entrée unique consommé par la route [...nextauth] et getServerSession.

import type { NextAuthOptions } from 'next-auth'
import type { Adapter, AdapterUser } from 'next-auth/adapters'
import CredentialsProvider from 'next-auth/providers/credentials'
import { PrismaAdapter } from '@auth/prisma-adapter'
import bcrypt from 'bcryptjs'
import { prisma } from '@/lib/prisma'
import { loginIpBloquee, enregistrerEchecConnexionIp } from '@/lib/login-ip-guard'
import { rateLimit } from '@/lib/rate-limit'
import { auditLog } from '@/lib/logger'
import { checkLockout, recordFailure, recordSuccess } from '@/lib/login-lockout'
import { resolveLoginPolicy, type LoginPolicy } from '@/lib/login-policy'
import { touchOrgActivityForUser, isDemoInstance } from '@/lib/demo-server'
import { requiresEmailVerification } from '@/lib/demo'
import { isPasswordExpired } from '@/lib/password-policy'
import { resolveSessionCookie } from '@/lib/auth-cookies'
import { isMfaRequired, resolveChannel } from '@/lib/mfa'
import { createAndSendChallenge, verifyChallenge } from '@/lib/mfa-service'
import { TRUSTED_DEVICE_COOKIE, cookieValue } from '@/lib/trusted-device'
import { hasValidTrustedDevice } from '@/lib/trusted-device.server'
import { SSO_PROVIDER_ID } from '@/lib/sso'
import { ssoSignInDecision, donneesCompteSso, syncSsoRoleFromClaims } from '@/lib/sso.server'

// 🔴 Cookie de session aligné sur le défaut de getToken (middleware) : sa
// sécurité dépend du SCHÉMA de NEXTAUTH_URL, pas de NODE_ENV. Sans cet
// alignement, le login pose `__Secure-...` (NODE_ENV=prod) alors que le
// middleware lit `next-auth.session-token` (schéma http) → pages protégées
// inaccessibles. Voir auth-cookies.ts.
const sessionCookie = resolveSessionCookie()

/**
 * Hash bcrypt (coût 12, celui des comptes créés) d'une valeur aléatoire jamais utilisée comme mot de passe : comparé quand l'adresse est inconnue,
 * pour que la réponse prenne le même temps qu'avec un compte existant (K9, pas d'énumération par le délai).
 */
const HASH_FACTICE = '$2b$12$YcnKoA/Jus.Syvpfpe9RYua1ZDxx2xiiVrVcodBK5UZkm2.bVwGCu'


/**
 * Charge la politique (verrouillage + expiration + MFA) configurée par
 * l'administrateur. Distingue une politique ABSENTE (neutre) d'une ERREUR DE
 * LECTURE (fail-closed : MFA imposée, cf. O01). Décision déléguée au résolveur
 * pur `resolveLoginPolicy` (testé sans base).
 */
async function loadLoginPolicy(): Promise<LoginPolicy> {
  try {
    const stored = await prisma.passwordPolicy.findUnique({ where: { id: 'global' } })
    return resolveLoginPolicy(stored, false)
  } catch {
    return resolveLoginPolicy(null, true)
  }
}

const adaptateur = PrismaAdapter(prisma) as Adapter & { createUser: (data: object) => Promise<AdapterUser> }

export const authOptions: NextAuthOptions = {
  adapter: {
    ...adaptateur,
    // Compte provisionné par SSO (rôle par défaut + e-mail vérifié) : initialisé ici, à la création, et non dans
    // events.createUser que next-auth émet aussi en LIANT un compte existant (son rôle serait remplacé).
    async createUser(data: Omit<AdapterUser, 'id'>) {
      const user = await adaptateur.createUser(await donneesCompteSso(data))
      await auditLog('LOGIN_SUCCESS', { userId: user.id, details: { via: 'sso', provisioned: true } })
      return user
    },
  },
  session: { strategy: 'jwt', maxAge: 8 * 60 * 60 }, // 8h au lieu de 30j
  pages: {
    signIn: '/auth/signin',
    error:  '/auth/signin',
  },
  // ── Cookies sécurisés ──────────────────────────────────────────────────────
  // HttpOnly + SameSite=Lax toujours ; le préfixe `__Secure-` et le flag `secure`
  // suivent le schéma de NEXTAUTH_URL (https → sécurisé), comme le middleware.
  useSecureCookies: sessionCookie.secure,
  cookies: {
    sessionToken: {
      name: sessionCookie.name,
      options: {
        httpOnly: true,
        sameSite: 'lax' as const,
        path: '/',
        secure: sessionCookie.secure,
      },
    },
  },
  providers: [
    CredentialsProvider({
      name: 'credentials',
      credentials: {
        email:      { label: 'Email',        type: 'email' },
        password:   { label: 'Mot de passe', type: 'password' },
        mfaCode:    { label: 'Code MFA',     type: 'text' },
        mfaChannel: { label: 'Canal MFA',    type: 'text' },
      },
      async authorize(credentials: Record<string, string> | undefined, req?: { headers?: Record<string, string> } | undefined) {
        // Adresse normalisée UNE fois : la même valeur sert aux compteurs, au verrouillage et à la recherche du
        // compte. Sinon « a@x », « a@x␠ »… désignent le même compte avec un compteur chacun (CWE-307).
        const email = typeof credentials?.email === 'string' ? credentials.email.toLowerCase().trim() : ''
        if (!credentials || !email || typeof credentials.password !== 'string' || !credentials.password) return null

        // Anti-brute-force à DEUX clés (audit R01 / CWE-307 / A07:2021) :
        //   (1) par EMAIL   : 10 tentatives / 15 min (bloque le ciblage d'un compte) ;
        //   (2) par IP      : 50 ÉCHECS / 15 min (LOGIN_IP_MAX_FAILURES ; bloque le credential-stuffing /
        //       password-spraying sur de nombreux emails depuis une même IP).
        // Le store est abstrait (rate-limit.ts, Redis-ready) : en multi-instance,
        // brancher un RedisRateLimitStore. L'IP provient des en-têtes de proxy — à
        // n'utiliser que derrière un reverse-proxy de confiance (voir README/ops).
        const emailKey = `login:email:${email}`
        const rl = await rateLimit(emailKey, 10, 15 * 60 * 1000)
        if (!rl.allowed) {
          await auditLog('LOGIN_RATE_LIMITED', { userEmail: email })
          throw new Error('TOO_MANY_ATTEMPTS')
        }

        // Clé par IP (en-têtes de proxy ; objet plat côté next-auth, pas un Headers).
        const xff = req?.headers?.['x-forwarded-for']
        const ip = (typeof xff === 'string' ? xff.split(',').map(v => v.trim()).filter(Boolean).at(-1) : undefined)
          || req?.headers?.['x-real-ip']
          || 'unknown'
        // Seuls les ÉCHECS comptent (lib/login-ip-guard) : une entreprise derrière une même IP de sortie
        // (NAT) n'est plus bloquée par ses propres connexions réussies.
        if (await loginIpBloquee(ip)) {
          await auditLog('LOGIN_RATE_LIMITED', { userEmail: email, ip })
          throw new Error('TOO_MANY_ATTEMPTS')
        }

        // Politique configurable (verrouillage + expiration)
        const loginPolicy = await loadLoginPolicy()
        const lockoutPolicy = loginPolicy
        const lockoutEnabled = lockoutPolicy.maxFailedAttempts > 0
        const existingLockout = lockoutEnabled ? await checkLockout(email) : null
        if (existingLockout?.locked) {
          await auditLog('LOGIN_LOCKED', { userEmail: email })
          throw new Error(`ACCOUNT_LOCKED::${existingLockout.retryAfterMs}`)
        }

        const user = await prisma.user.findUnique({
          where: { email },
          select: {
            id: true, email: true, name: true, role: true, phone: true,
            passwordHash: true, isActive: true, emailVerified: true,
            passwordChangedAt: true, mustChangePassword: true,
            emailVerificationRequired: true, sessionVersion: true,
          },
        })

        // Recette 2026-12-16 (K9) : aucune énumération des adresses. Adresse inconnue, mot de passe faux ou compte
        // suspendu (mot de passe faux) suivent le MÊME chemin : comparaison bcrypt toujours faite (délai uniforme, hash
        // factice sans compte), même compteur d'échecs par adresse, même verrouillage, même réponse.
        const valid = await bcrypt.compare(credentials.password, user?.passwordHash || HASH_FACTICE)
        if (!user?.passwordHash || !valid) {
          // Incrémente le compteur d'échecs et verrouille si le seuil est atteint
          if (lockoutEnabled) {
            const state = await recordFailure(email, lockoutPolicy)
            if (state.lockedUntil != null) {
              await auditLog('LOGIN_LOCKED', { userId: user?.id, userEmail: user?.email ?? email, details: { reason: 'max_failed_attempts' } })
              throw new Error(`ACCOUNT_LOCKED::${Math.max(0, state.lockedUntil - Date.now())}`)
            }
          }
          await auditLog('LOGIN_FAILED', user?.passwordHash
            ? { userId: user.id, userEmail: user.email, details: { reason: 'bad_password' } }
            : { userEmail: email, details: { reason: 'user_not_found' } })
          await enregistrerEchecConnexionIp(ip)
          return null
        }

        // ⛔ Compte suspendu — signalé seulement à qui connaît le mot de passe (sinon l'état révèle l'existence du compte)
        if (user.isActive === false) {
          await auditLog('LOGIN_FAILED', { userId: user.id, userEmail: user.email, details: { reason: 'account_suspended' } })
          throw new Error('ACCOUNT_SUSPENDED')
        }

        // Connexion réussie : on réinitialise le compteur d'échecs
        if (lockoutEnabled) await recordSuccess(email)

        // ── Vérification d'e-mail obligatoire en mode démo ────────────────────────
        // Le mot de passe est correct, mais tant que l'adresse n'est pas validée
        // (OTP reçu à l'inscription), la connexion est refusée. Gate isDemoInstance()
        // → aucun impact en production. L'UI redirige vers la page de vérification.
        if (requiresEmailVerification({
          demo: await isDemoInstance(),
          accountRequires: user.emailVerificationRequired === true,
          emailVerified: user.emailVerified,
        })) {
          await auditLog('LOGIN_FAILED', { userId: user.id, userEmail: user.email, details: { reason: 'email_not_verified' } })
          throw new Error('EMAIL_NOT_VERIFIED')
        }

        // ── Authentification multi-facteurs (si exigée par la politique) ──────────
        // Pattern next-auth « credentials 2 étapes » : 1re soumission (sans code) →
        // on génère et envoie un code, puis on lève MFA_REQUIRED ; 2e soumission
        // (avec mfaCode) → on vérifie le code avant d'émettre la session.
        let mfaVerifiedAt: number | undefined
        const trustedToken = cookieValue(req?.headers?.cookie, TRUSTED_DEVICE_COOKIE)
        const mfaRequired = isMfaRequired(loginPolicy.mfa, user.role)
        const trustedDevice = mfaRequired && loginPolicy.mfa.trustedDeviceEnabled && loginPolicy.mfa.mfaMethodEmail
          ? await hasValidTrustedDevice(user.id, trustedToken)
          : false
        if (mfaRequired && !trustedDevice) {
          const code = (credentials.mfaCode ?? '').trim()
          if (!code) {
            const channel = resolveChannel(loginPolicy.mfa, !!user.phone, credentials.mfaChannel)
            if (!channel) {
              await auditLog('LOGIN_FAILED', { userId: user.id, userEmail: user.email, details: { reason: 'mfa_no_channel' } })
              throw new Error('MFA_NO_METHOD')
            }
            const destination = channel === 'SMS' ? (user.phone as string) : user.email
            const sent = await createAndSendChallenge({ userId: user.id, channel, destination })
            if (sent.limited) {
              await auditLog('LOGIN_RATE_LIMITED', { userId: user.id, userEmail: user.email, details: { reason: 'mfa_sends' } })
              throw new Error('TOO_MANY_ATTEMPTS')
            }
            if (!sent.ok) {
              await auditLog('LOGIN_FAILED', { userId: user.id, userEmail: user.email, details: { reason: 'mfa_send_failed', error: sent.error } })
              throw new Error('MFA_SEND_FAILED')
            }
            await auditLog('MFA_CHALLENGE_SENT', { userId: user.id, userEmail: user.email, details: { channel } })
            // Encode canal + destination masquée pour l'UI (séparateur ::)
            const trustEligible = loginPolicy.mfa.trustedDeviceEnabled && channel === 'EMAIL'
            throw new Error(`MFA_REQUIRED::${channel}::${sent.masked ?? ''}::${trustEligible ? 'TRUSTED_DEVICE' : ''}`)
          }
          const verified = await verifyChallenge(user.id, code)
          if (!verified.ok) {
            await auditLog('LOGIN_FAILED', { userId: user.id, userEmail: user.email, details: { reason: 'mfa_invalid', mfa: verified.error } })
            await enregistrerEchecConnexionIp(ip)
            throw new Error(`MFA_INVALID::${verified.error ?? 'invalid'}`)
          }
          await auditLog('MFA_VERIFIED', { userId: user.id, userEmail: user.email })
          mfaVerifiedAt = Date.now()
        } else if (mfaRequired && trustedDevice) {
          await auditLog('MFA_TRUSTED_DEVICE_USED', { userId: user.id, userEmail: user.email })
        }

        // #11 — expiration du mot de passe : force le changement à la connexion
        const expired = isPasswordExpired(user.passwordChangedAt, loginPolicy.maxAgeDays)
        const mustChange = user.mustChangePassword === true || expired

        // Met à jour la dernière connexion (#12) et marque le changement forcé si expiré
        await prisma.user.update({
          where: { id: user.id },
          data: {
            lastLoginAt: new Date(),
            ...(expired && !user.mustChangePassword ? { mustChangePassword: true } : {}),
          },
        }).catch(() => { /* best-effort */ })

        await auditLog('LOGIN_SUCCESS', { userId: user.id, userEmail: user.email, userRole: user.role })
        // Mode démo : la connexion compte comme activité (repousse la purge). No-op hors démo.
        await touchOrgActivityForUser(user.id).catch(() => { /* best-effort */ })
        return { id: user.id, email: user.email, name: user.name, role: user.role, mustChangePassword: mustChange, mfaVerifiedAt, sessionVersion: user.sessionVersion ?? 0 }
      },
    }),
  ],
  callbacks: {
    // Gate d'admission SSO : n'affecte QUE le provider 'sso' (login classique
    // et Credentials inchangés). Applique allowlist de domaines + email vérifié
    // + règle d'auto-provisioning. Un refus redirige avec un code d'erreur.
    async signIn(params: any) {
      const { account, profile, user } = params
      if (!account || account.provider !== SSO_PROVIDER_ID) return true
      const decision = await ssoSignInDecision({
        email: profile?.email ?? user?.email,
        name: profile?.name ?? user?.name,
        email_verified: profile?.email_verified,
      }, account.providerAccountId)
      // Refus → false : NextAuth redirige vers la page d'erreur (motif déjà audité).
      return decision.ok
    },
    async jwt({ token, user, account, profile }: { token: any; user: any; account?: any; profile?: any }) {
      if (user) {
        token.id = user.id
        token.role = (user as any).role ?? 'ANALYSTE'
        token.mustChangePassword = (user as any).mustChangePassword === true
        token.mfaVerifiedAt = (user as any).mfaVerifiedAt
        // F04 (CWE-613) : fige la version de session à l'émission du JWT.
        token.sessionVersion = (user as any).sessionVersion ?? 0
        // RBAC piloté par l'IdP : à la connexion SSO, synchronise le rôle depuis
        // les groupes du jeton (no-op si aucun mapping de groupes n'est configuré).
        if (account?.provider === SSO_PROVIDER_ID) {
          const mapped = await syncSsoRoleFromClaims(user.id, profile)
          if (mapped) token.role = mapped
        }
      }
      // Rafraîchir le rôle, isActive ET mustChangePassword depuis la DB à chaque requête
      if (token.id && !user) {
        const dbUser = await prisma.user.findUnique({
          where: { id: token.id as string },
          select: { role: true, isActive: true, mustChangePassword: true, sessionVersion: true },
        })
        // Si l'utilisateur est suspendu ou supprimé, invalider le token
        if (!dbUser || dbUser.isActive === false) {
          return { ...token, suspended: true }
        }
        // F04 (CWE-613) : un JWT dont la version est antérieure à celle du compte a
        // été révoqué (changement/réinitialisation de mot de passe, suspension) →
        // on l'invalide, sans attendre son expiration.
        if ((dbUser.sessionVersion ?? 0) !== (token.sessionVersion ?? 0)) {
          return { ...token, suspended: true }
        }
        token.role = dbUser.role
        token.suspended = false
        token.mustChangePassword = dbUser.mustChangePassword === true
      }
      return token
    },
    async session({ session, token }: { session: any; token: any }) {
      // Refuser la session si le compte est suspendu (force re-login)
      if (token.suspended) return { ...session, user: undefined as unknown as typeof session.user }
      if (session.user) {
        (session.user as any).id   = token.id   as string
        ;(session.user as any).role = token.role as string
        ;(session.user as any).mustChangePassword = token.mustChangePassword === true
        ;(session.user as any).mfaVerifiedAt = token.mfaVerifiedAt as number | undefined
      }
      return session
    },
  },
  secret: process.env.NEXTAUTH_SECRET,
}
