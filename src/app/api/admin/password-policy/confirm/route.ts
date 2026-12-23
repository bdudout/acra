/**
 * POST /api/admin/password-policy/confirm
 *
 * Confirme manuellement que la configuration MFA est opérationnelle.
 * Annule la fenêtre de confirmation (mfaPendingConfirmation=false).
 * Accessible au SUPER_ADMIN uniquement.
 */
import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { auditLog, getClientIp } from '@/lib/logger'
import { maskSecret } from '@/lib/secret-crypto'
import { requireInstanceAdmin } from '@/lib/route-guard.server'

// POST /api/admin/password-policy/confirm — confirme un changement de politique de mot de passe en attente (MFA) — SUPER_ADMIN.
export async function POST(req: NextRequest) {
  // Réglage d'INSTANCE → SUPER_ADMIN (garde commune, lib/route-guard.server.ts).
  const guard = await requireInstanceAdmin()
  if (guard.error) return guard.error
  const session = guard.session

  const current = await prisma.passwordPolicy.findUnique({ where: { id: 'global' } })

  // Si le MFA n'est pas en attente de confirmation, rien à faire
  if (!current?.mfaPendingConfirmation) {
    return NextResponse.json({ ok: true, alreadyConfirmed: true })
  }

  const policy = await prisma.passwordPolicy.update({
    where: { id: 'global' },
    data: {
      mfaPendingConfirmation:  false,
      mfaConfirmationDeadline: null,
    },
  })

  const userId   = (session.user as { id: string }).id
  const userRole = (session.user as { role?: string }).role ?? 'SUPER_ADMIN'
  await auditLog('MFA_CONFIRMED', { userId, userRole, ip: getClientIp(req) })

  // Secrets SMS masqués, comme GET / PUT password-policy : jamais renvoyés, même chiffrés.
  return NextResponse.json({ ok: true, policy: { ...policy, smsApiKey: maskSecret(policy.smsApiKey), smsApiSecret: maskSecret(policy.smsApiSecret) } })
}
