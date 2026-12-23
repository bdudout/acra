// ─── Réinitialisation demandée par un ADMIN d'organisation : lien, jamais de mot de passe ──
// Audit 2026-12-23. Un mot de passe temporaire renvoyé à l'administrateur lui permettait d'ouvrir le compte de la
// personne. Seul le titulaire de l'adresse reçoit ici un lien à usage unique (même jeton que « mot de passe oublié »).

import { randomBytes } from 'crypto'
import { sendEmail } from '@/lib/email'
import { emailLayout } from '@/lib/email-html'
import { appUrl } from '@/lib/org-invitation.server'
import { hashResetToken, RESET_TOKEN_TTL_MS } from '@/lib/password-reset'
import { prisma } from '@/lib/prisma'

/**
 * Envoie le lien puis, SEULEMENT s'il est parti, révoque sessions et appareils de confiance (F04) et impose un nouveau
 * mot de passe. `false` : rien n'a changé sur le compte (messagerie ou NEXTAUTH_URL non configurée).
 */
export async function envoyerLienReinitialisationAdmin(user: { id: string; email: string }): Promise<boolean> {
  const jeton = randomBytes(32).toString('base64url')
  const lien = appUrl(`/auth/reset-password?token=${encodeURIComponent(jeton)}`)
  if (!lien) return false
  const tokenHash = hashResetToken(jeton)
  await prisma.passwordResetToken.create({ data: { userId: user.id, tokenHash, expiresAt: new Date(Date.now() + RESET_TOKEN_TTL_MS) } })
  const envoi = await sendEmail({
    to: user.email,
    subject: 'ACRA — Réinitialisation de votre mot de passe',
    text: `Un administrateur de votre organisation a demandé la réinitialisation de votre mot de passe ACRA.\n\nChoisissez un nouveau mot de passe : ${lien}\n\nCe lien est valable une heure et ne peut être utilisé qu'une fois.`,
    html: emailLayout({
      heading: 'Réinitialisez votre mot de passe',
      paragraphs: ['Un administrateur de votre organisation a demandé la réinitialisation de votre mot de passe ACRA.', `Ouvrez ce lien dans l’heure : ${lien}`],
      action: { label: 'Réinitialiser mon mot de passe', url: lien },
      items: [{ label: 'Ce lien expire dans une heure et ne peut servir qu’une fois.' }],
      tone: 'warning',
    }),
  }).catch(() => ({ ok: false }))
  if (!envoi.ok) {
    await prisma.passwordResetToken.updateMany({ where: { tokenHash, usedAt: null }, data: { usedAt: new Date() } })
    return false
  }
  await prisma.$transaction(async tx => {
    // Un nouveau lien annule les précédents.
    await tx.passwordResetToken.updateMany({ where: { userId: user.id, usedAt: null, tokenHash: { not: tokenHash } }, data: { usedAt: new Date() } })
    await tx.user.update({ where: { id: user.id }, data: { mustChangePassword: true, sessionVersion: { increment: 1 } } })
    await tx.trustedDevice.deleteMany({ where: { userId: user.id } })
  })
  return true
}
