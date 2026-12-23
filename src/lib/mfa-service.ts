/**
 * mfa-service.ts — Couche d'orchestration MFA (DB + envoi). Crée un challenge
 * OTP, l'envoie par le canal demandé (SMS/e-mail) et le vérifie. S'appuie sur
 * les primitives pures de `mfa.ts`, l'envoi `sms.ts` / `email.ts`.
 * Appelée par la connexion (`authorize`) et par la vérification d'e-mail.
 */
import { prisma } from '@/lib/prisma'
import { generateCode, hashCode, verifyCode, isExpired, MFA_TTL_MS, MFA_MAX_ATTEMPTS } from '@/lib/mfa'
import { sendSms } from '@/lib/sms'
import { sendEmail } from '@/lib/email'
import { emailLayout } from '@/lib/email-html'
import { getRateLimitStore, rateLimit } from '@/lib/rate-limit'

// Plafonds par UTILISATEUR, indépendants du défi : redemander un code ne redonne pas d'essais.
export const MFA_FENETRE_MS = 15 * 60 * 1000
export const MFA_MAX_ESSAIS_UTILISATEUR = 10
export const MFA_MAX_ENVOIS = 5
const cleEssais = (userId: string) => `mfa:essais:${userId}`
const cleEnvois = (userId: string) => `mfa:envois:${userId}`

/** Canal d'envoi d'un défi MFA : SMS ou e-mail. */
export type MfaChannel = 'SMS' | 'EMAIL'

function secret(): string {
  return process.env.SECRETS_ENCRYPTION_KEY || process.env.NEXTAUTH_SECRET || 'dev-mfa-secret'
}

/** Masque une destination pour l'affichage : a***@ex.com / +33•••••89. */
export function maskDestination(channel: MfaChannel, dest: string): string {
  if (channel === 'EMAIL') {
    const [u, d] = dest.split('@')
    if (!d) return '***'
    return `${u.slice(0, 1)}***@${d}`
  }
  const tail = dest.slice(-2)
  return `${dest.slice(0, 3)}•••••${tail}`
}

/** Résultat de création d'un défi MFA (succès + canal utilisé / message d'erreur). */
export interface CreateChallengeResult {
  ok: boolean
  masked?: string
  error?: string
  /** true si le plafond d'envois de l'utilisateur est atteint (rien n'a été envoyé). */
  limited?: boolean
}

/**
 * Génère un code, l'envoie via le canal demandé et persiste le challenge
 * (les challenges non consommés précédents sont invalidés). `destination` =
 * numéro (SMS) ou e-mail (EMAIL).
 */
export async function createAndSendChallenge(opts: {
  userId: string
  channel: MfaChannel
  destination: string
  appName?: string
}): Promise<CreateChallengeResult> {
  const { userId, channel, destination, appName = 'ACRA' } = opts
  if (!destination) return { ok: false, error: 'Destination manquante' }
  if (!(await rateLimit(cleEnvois(userId), MFA_MAX_ENVOIS, MFA_FENETRE_MS)).allowed) {
    return { ok: false, limited: true, error: 'too_many_sends' }
  }

  const code = generateCode()
  const codeHash = hashCode(code, secret())
  const expiresAt = new Date(Date.now() + MFA_TTL_MS)

  // Envoi avant persistance : si l'envoi échoue, pas de challenge orphelin.
  const text = `${appName} — Votre code de vérification : ${code} (valable 5 minutes).`
  const sent = channel === 'SMS'
    ? await sendSms(destination, text)
    : await sendEmail({
        to: destination,
        subject: `${appName} — Code de vérification`,
        text,
        html: emailLayout({
          heading: 'Code de vérification',
          code: { value: code, label: 'Votre code :' },
          footer: 'Valable 5 minutes. Ne le partagez avec personne.',
        }),
      })

  if (!sent.ok) {
    return { ok: false, error: sent.skipped ? `Canal ${channel} non configuré` : (sent.error ?? 'Échec de l’envoi') }
  }

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const p = prisma as any
  await p.mfaChallenge.updateMany({ where: { userId, consumedAt: null }, data: { consumedAt: new Date() } })
  await p.mfaChallenge.create({ data: { userId, codeHash, channel, destination: maskDestination(channel, destination), expiresAt } })

  return { ok: true, masked: maskDestination(channel, destination) }
}

/** Résultat de vérification d'un code MFA (succès / échec + motif). */
export interface VerifyResult {
  ok: boolean
  error?: 'no_challenge' | 'expired' | 'too_many_attempts' | 'invalid'
  remaining?: number
}

/** Vérifie le code soumis contre le challenge actif le plus récent. */
export async function verifyChallenge(userId: string, code: string): Promise<VerifyResult> {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const p = prisma as any
  const ch = await p.mfaChallenge.findFirst({ where: { userId, consumedAt: null }, orderBy: { createdAt: 'desc' } })
  if (!ch) return { ok: false, error: 'no_challenge' }
  if (isExpired(ch.expiresAt)) return { ok: false, error: 'expired' }
  if (!(await rateLimit(cleEssais(userId), MFA_MAX_ESSAIS_UTILISATEUR, MFA_FENETRE_MS)).allowed) return { ok: false, error: 'too_many_attempts' }

  // L'essai est RÉSERVÉ avant la comparaison, en une écriture conditionnelle : des requêtes simultanées
  // ne peuvent pas comparer plus de MFA_MAX_ATTEMPTS codes (CWE-362).
  const reserve = await p.mfaChallenge.updateMany({
    where: { id: ch.id, consumedAt: null, attempts: { lt: MFA_MAX_ATTEMPTS } },
    data: { attempts: { increment: 1 } },
  })
  if (reserve.count !== 1) return { ok: false, error: 'too_many_attempts' }

  if (!verifyCode(code, ch.codeHash, secret())) {
    return { ok: false, error: 'invalid', remaining: Math.max(0, MFA_MAX_ATTEMPTS - ch.attempts - 1) }
  }

  // F05 (CWE-362) : consommation ATOMIQUE et conditionnelle → usage unique garanti
  // même sous concurrence. Seule la requête qui bascule consumedAt de null → date
  // gagne (updateMany où consumedAt:null) ; toute course perdante échoue.
  const consumed = await p.mfaChallenge.updateMany({
    where: { id: ch.id, consumedAt: null },
    data: { consumedAt: new Date() },
  })
  if (consumed.count !== 1) return { ok: false, error: 'invalid' }
  await Promise.all([getRateLimitStore().reset(cleEssais(userId)), getRateLimitStore().reset(cleEnvois(userId))])
  return { ok: true }
}
