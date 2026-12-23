// ─── SSO OIDC — couche serveur (câblage NextAuth de la config d'instance) ─────
// Lit le singleton SSOConfig 'global' (réglé dans /admin/security), déchiffre le
// secret, construit le provider OIDC NextAuth et applique le provisioning JIT.
// TOUT est gardé : SSO désactivé (défaut) ⇒ aucun provider ajouté, aucun effet.

import type { OAuthConfig } from 'next-auth/providers/oauth'
import { prisma } from '@/lib/prisma'
import type { UserRole } from '@prisma/client'
import { decryptSecret } from '@/lib/secret-crypto'
import { auditLog } from '@/lib/logger'
import {
  isSafeIssuerUrl,
  resolveJitProvisioning,
  resolveSsoRole,
  SSO_ASSIGNABLE_ROLES,
  SSO_PROVIDER_ID,
  type OidcClaims,
} from '@/lib/sso'

/** Configuration SSO OIDC résolue (issuer, client, endpoints) pour câbler NextAuth au fournisseur d'entreprise. */
export interface SsoOidcConfig {
  issuer: string
  clientId: string
  clientSecret: string
  scopes: string
  autoProvision: boolean
  defaultRole: string
  allowedDomains: string | null
  groupsClaim: string
  roleMapping: unknown
}

/**
 * Charge la config OIDC effective, ou null si le SSO ne doit pas être actif
 * (désactivé, protocole non-OIDC, config incomplète, ou issuer non sûr).
 * Best-effort : toute erreur (table absente) ⇒ null (login classique intact).
 */
export async function loadSsoOidcConfig(): Promise<SsoOidcConfig | null> {
  try {
    const c = await prisma.sSOConfig.findUnique({ where: { id: 'global' } })
    if (!c || c.enabled !== true || c.protocol !== 'OIDC') return null
    const issuer = (c.oidcIssuerUrl ?? '').trim().replace(/\/$/, '')
    const clientId = (c.oidcClientId ?? '').trim()
    const clientSecret = (decryptSecret(c.oidcClientSecret) ?? '').trim()
    if (!issuer || !clientId || !clientSecret) return null
    if (!isSafeIssuerUrl(issuer)) return null
    return {
      issuer, clientId, clientSecret,
      scopes: (c.oidcScopes ?? 'openid email profile').trim() || 'openid email profile',
      autoProvision: c.autoProvision !== false,
      defaultRole: c.defaultRole ?? 'ANALYSTE',
      allowedDomains: c.allowedDomains ?? null,
      groupsClaim: (c.oidcGroupsClaim ?? 'groups') || 'groups',
      roleMapping: c.roleMapping ?? {},
    }
  } catch {
    return null
  }
}

/** True si un SSO OIDC est actif (pour afficher le bouton de connexion). */
export async function ssoEnabled(): Promise<boolean> {
  return (await loadSsoOidcConfig()) !== null
}

/** Construit le provider OIDC NextAuth à partir de la config chargée. */
export function buildSsoProvider(cfg: SsoOidcConfig): OAuthConfig<Record<string, unknown>> {
  const provider = {
    id: SSO_PROVIDER_ID,
    name: 'SSO',
    type: 'oauth',
    // Découverte OIDC : NextAuth lit {issuer}/.well-known/openid-configuration.
    wellKnown: `${cfg.issuer}/.well-known/openid-configuration`,
    clientId: cfg.clientId,
    clientSecret: cfg.clientSecret,
    authorization: { params: { scope: cfg.scopes } },
    idToken: true,
    checks: ['pkce', 'state'] as const,
    // Lie une identité OIDC à un compte existant de MÊME e-mail (cas JIT « link »).
    // Borné par ssoSignInDecision : allowlist de domaines + email_verified = true exigé pour toute nouvelle identité.
    allowDangerousEmailAccountLinking: true,
    // Le rôle par défaut est persisté dès la création (évite un décalage de session).
    profile(profile: Record<string, unknown>) {
      return {
        id: String(profile.sub ?? ''),
        // Même normalisation que ssoSignInDecision : NextAuth doit chercher le compte qui a été contrôlé.
        email: typeof profile.email === 'string' ? profile.email.toLowerCase().trim() : '',
        name: typeof profile.name === 'string' ? profile.name : null,
        role: cfg.defaultRole,
      }
    },
  }
  return provider as unknown as OAuthConfig<Record<string, unknown>>
}

/**
 * Décision d'admission SSO (gate du callback signIn). Applique l'allowlist de
 * domaines, la vérification d'e-mail et la règle d'auto-provisioning selon
 * l'existence d'un utilisateur. Renvoie true, ou un code de refus (i18n).
 */
export async function ssoSignInDecision(claims: OidcClaims, providerAccountId?: string): Promise<{ ok: true } | { ok: false; reason: string }> {
  const cfg = await loadSsoOidcConfig()
  if (!cfg) return { ok: false, reason: 'sso_desactive' }
  const email = typeof claims.email === 'string' ? claims.email.toLowerCase().trim() : ''
  let userExists = false
  let alreadyLinked = false
  if (email) {
    let lectureEnErreur = false
    const u = await prisma.user.findUnique({
      where: { email },
      select: { id: true, role: true, accounts: { where: { provider: SSO_PROVIDER_ID }, select: { providerAccountId: true } } },
    }).catch(() => { lectureEnErreur = true; return null })
    // Compte illisible : on ne sait pas si une liaison aurait lieu → refus.
    if (lectureEnErreur) return { ok: false, reason: 'lecture_compte_impossible' }
    userExists = !!u
    // NextAuth reconnaît d'abord l'identité (provider + sub) : si elle est déjà rattachée, aucune liaison par e-mail.
    alreadyLinked = !!providerAccountId && !!(await prisma.account.findUnique({
      where: { provider_providerAccountId: { provider: SSO_PROVIDER_ID, providerAccountId } },
      select: { userId: true },
    }).catch(() => null))
    // Audit 2026-10-01 (T24) : la liaison automatique par e-mail (allowDangerousEmailAccountLinking)
    // ne capture jamais un compte SUPER_ADMIN. Seule une identité DÉJÀ liée à ce compte est admise ;
    // sinon un IdP mal configuré (e-mail modifiable) donnerait l'administration de l'instance.
    if (u && isSsoLinkRefused(u.role, (u.accounts ?? []).map(a => a.providerAccountId), providerAccountId)) {
      await auditLog('LOGIN_FAILED', { userId: u.id, userEmail: email, details: { reason: 'sso_liaison_super_admin_refusee' } })
      return { ok: false, reason: 'sso_liaison_super_admin_refusee' }
    }
  }
  const decision = resolveJitProvisioning(
    { autoProvision: cfg.autoProvision, defaultRole: cfg.defaultRole, allowedDomains: cfg.allowedDomains, trustMissingEmailVerified: process.env.SSO_TRUST_UNVERIFIED_EMAIL === '1' },
    claims,
    userExists,
    alreadyLinked,
  )
  if (decision.action === 'deny') {
    await auditLog('LOGIN_FAILED', { userEmail: email || undefined, details: { reason: `sso_${decision.reason}` } })
    return { ok: false, reason: decision.reason }
  }
  return { ok: true }
}

/**
 * Synchronise le rôle ACRA depuis les groupes de l'IdP (RBAC piloté par l'IdP).
 * Appelé à CHAQUE connexion SSO (callback jwt) avec les claims bruts. Renvoie le
 * rôle effectif appliqué, ou null si aucune gouvernance par groupes n'est
 * configurée (dans ce cas on ne modifie pas le rôle existant).
 */
export async function syncSsoRoleFromClaims(userId: string, profile: Record<string, unknown> | undefined): Promise<string | null> {
  const cfg = await loadSsoOidcConfig()
  if (!cfg || !profile) return null
  const resolved = resolveSsoRole(profile[cfg.groupsClaim], cfg.roleMapping, cfg.defaultRole)
  const role = asSsoAssignableRole(resolved)
  if (!role) return null
  // Un SUPER_ADMIN n'est jamais rétrogradé par l'IdP (audit 2026-10-01) : sinon une
  // simple connexion SSO sans groupe mappé faisait perdre l'administration de l'instance.
  await prisma.user.updateMany({ where: { id: userId, role: { not: 'SUPER_ADMIN' } }, data: { role } }).catch(() => { /* best-effort */ })
  return role
}

/**
 * Données d'un compte CRÉÉ par SSO : rôle par défaut de la config (validé) et e-mail vérifié — l'admission
 * (ssoSignInDecision) a déjà exigé email_verified ou l'option de l'exploitant. À appliquer à la création seulement :
 * l'événement `createUser` de next-auth part aussi lors d'une liaison et écraserait le rôle du compte existant.
 */
export async function donneesCompteSso<T extends object>(data: T): Promise<T & { role?: UserRole; emailVerified?: Date | null }> {
  const cfg = await loadSsoOidcConfig()
  if (!cfg) return data
  return { ...data, role: asSsoAssignableRole(cfg.defaultRole) ?? 'ANALYSTE', emailVerified: new Date() }
}

/** Rôle global assignable par le SSO (jamais SUPER_ADMIN), validé à l'exécution. */
function asSsoAssignableRole(role: string | null | undefined): Exclude<UserRole, 'SUPER_ADMIN'> | null {
  return role && (SSO_ASSIGNABLE_ROLES as readonly string[]).includes(role) ? role as Exclude<UserRole, 'SUPER_ADMIN'> : null
}

/** Liaison SSO refusée : compte SUPER_ADMIN non encore lié à CETTE identité de l'IdP (pur, testé). */
export function isSsoLinkRefused(role: string, linkedAccountIds: string[], providerAccountId: string | undefined): boolean {
  if (role !== 'SUPER_ADMIN') return false
  return !providerAccountId || !linkedAccountIds.includes(providerAccountId)
}
