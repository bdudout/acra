import { NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { z } from 'zod'
import { auditLog, getClientIp } from '@/lib/logger'
import { isDemoInstance } from '@/lib/demo-server'
import { canSelfDeleteAccount } from '@/lib/self-service-account'
import { withAccess } from '@/lib/with-access.server'

// Nom, téléphone et préférence du récapitulatif « Mes actions » (G5b), chacun facultatif, au moins un. Aucun
// identifiant n'est lu dans le corps : seul l'utilisateur de la session est modifié.
const Schema = z.object({
  name: z.string().min(1).max(100).optional(),
  // Téléphone optionnel (format E.164 souple, ex. +33612345678) — pour le MFA par SMS
  phone: z.string().trim().max(32).regex(/^\+?[0-9 .()-]*$/, 'Téléphone invalide').optional(),
  recapActionsActif: z.boolean().optional(),
}).refine(b => b.name !== undefined || b.phone !== undefined || b.recapActionsActif !== undefined)

// GET /api/user/profile — lit le profil de l'utilisateur connecté.
export const GET = withAccess({ org: 'none' }, async (_req, { user: sessionUser }) => {
  const userId = sessionUser.id
  const [user, demo, policy] = await Promise.all([
    prisma.user.findUnique({ where: { id: userId }, select: { id: true, name: true, email: true, role: true, phone: true, recapActionsActif: true } }),
    isDemoInstance(),
    prisma.passwordPolicy.findUnique({ where: { id: 'global' }, select: { selfServiceAccountDeletion: true } }),
  ])
  return NextResponse.json({
    user,
    selfServiceAccountDeletion: canSelfDeleteAccount({ demo, enabled: policy?.selfServiceAccountDeletion === true, authenticated: true }),
  })
})

// PATCH /api/user/profile — met à jour le profil de l'utilisateur connecté (nom, langue…).
export const PATCH = withAccess({ org: 'none', rateLimit: { bucket: 'user-profile' } }, async (req, { user: sessionUser }) => {
  const userId = sessionUser.id
  const body = await req.json()
  const parsed = Schema.safeParse(body)
  if (!parsed.success) {
    return NextResponse.json({ error: 'Données invalides (nom 1–100 caractères, téléphone optionnel)' }, { status: 400 })
  }

  const { name, phone, recapActionsActif } = parsed.data
  const user = await prisma.user.update({
    where: { id: userId },
    data: {
      ...(name !== undefined ? { name } : {}),
      ...(phone !== undefined ? { phone: phone.trim() || null } : {}),
      ...(recapActionsActif !== undefined ? { recapActionsActif } : {}),
    },
    select: { id: true, name: true, email: true, phone: true, recapActionsActif: true },
  })

  await auditLog('PROFILE_UPDATED', {
    userId, userEmail: user.email,
    ip: getClientIp(req),
    details: { action: 'profile updated', ...(recapActionsActif !== undefined ? { recapActionsActif } : {}) },
  })

  return NextResponse.json({ ok: true, user })
})
