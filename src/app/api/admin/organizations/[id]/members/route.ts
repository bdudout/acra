import { detacherMembre, orgsSansAutreAdmin } from '@/lib/detachement-membre.server'
import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { z } from 'zod'
import { auditLog, getClientIp } from '@/lib/logger'
import { isAdminRole, ROLES_ATTRIBUABLES } from '@/lib/permissions'
import { requireInstanceAdmin } from '@/lib/route-guard.server'

/** Code d'API traduit par l'écran (`t.apiErrors.LAST_ORG_ADMIN`). */
const dernierAdmin = () => NextResponse.json({ error: 'LAST_ORG_ADMIN', code: 'LAST_ORG_ADMIN' }, { status: 400 })

// GET — membres d'une organisation
export async function GET(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const auth = await requireInstanceAdmin()
  if (auth.error) return auth.error
  const { id } = await params

  const members = await prisma.orgMembership.findMany({
    where: { organizationId: id },
    orderBy: { createdAt: 'asc' },
    select: { id: true, role: true, scope: true, user: { select: { id: true, name: true, email: true } } },
  })
  return NextResponse.json({ members })
}

const addSchema = z.object({
  email: z.string().email(),
  role: z.enum(ROLES_ATTRIBUABLES),
  scope: z.enum(['NODE', 'SUBTREE']).default('NODE'),
})

// POST — ajouter (ou mettre à jour) une appartenance par e-mail
export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const auth = await requireInstanceAdmin()
  if (auth.error) return auth.error
  const { id } = await params

  let data: z.infer<typeof addSchema>
  try {
    data = addSchema.parse(await req.json())
  } catch {
    return NextResponse.json({ error: 'Requête invalide' }, { status: 400 })
  }

  const org = await prisma.organization.findUnique({ where: { id }, select: { id: true } })
  if (!org) return NextResponse.json({ error: 'Organisation introuvable' }, { status: 404 })

  const user = await prisma.user.findUnique({ where: { email: data.email.toLowerCase().trim() }, select: { id: true } })
  if (!user) return NextResponse.json({ error: 'Aucun compte avec cet e-mail' }, { status: 404 })

  // Une organisation ne perd pas son dernier ADMIN, y compris par rétrogradation.
  const existing = await prisma.orgMembership.findUnique({ where: { userId_organizationId: { userId: user.id, organizationId: id } }, select: { role: true } })
  if (existing?.role === 'ADMIN' && !isAdminRole(data.role) && (await orgsSansAutreAdmin(user.id, [id])).length) return dernierAdmin()

  const membership = await prisma.orgMembership.upsert({
    where: { userId_organizationId: { userId: user.id, organizationId: id } },
    create: { userId: user.id, organizationId: id, role: data.role, scope: data.scope },
    update: { role: data.role, scope: data.scope },
    select: { id: true, role: true, scope: true, user: { select: { id: true, name: true, email: true } } },
  })

  await auditLog('ORG_MEMBER_ADDED', {
    userId: auth.user.id,
    targetId: id, targetType: 'organization',
    ip: getClientIp(req),
    details: { memberEmail: data.email, role: data.role, scope: data.scope },
  })
  return NextResponse.json({ membership }, { status: 201 })
}

// DELETE — retirer une appartenance (?membershipId=...)
export async function DELETE(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const auth = await requireInstanceAdmin()
  if (auth.error) return auth.error
  const { id } = await params
  const membershipId = new URL(req.url).searchParams.get('membershipId')
  if (!membershipId) return NextResponse.json({ error: 'membershipId requis' }, { status: 400 })

  const m = await prisma.orgMembership.findFirst({ where: { id: membershipId, organizationId: id }, select: { id: true, userId: true } })
  if (!m) return NextResponse.json({ error: 'Appartenance introuvable' }, { status: 404 })

  // Le dernier ADMIN n'est retirable que s'il est aussi le dernier membre (organisation vidée avant sa suppression).
  const sortie = await detacherMembre({ userId: m.userId, organizationIds: [id], acteur: auth.user, dernierAdmin: 'si-seul-membre', ip: getClientIp(req) })
  if (!sortie.ok) return dernierAdmin()
  await auditLog('ORG_MEMBER_REMOVED', {
    userId: auth.user.id,
    targetId: id, targetType: 'organization',
    ip: getClientIp(req),
    details: { membershipId, memberId: m.userId, analysesReattribuees: sortie.analysesReattribuees, analysesSansRepreneur: sortie.analysesSansRepreneur, accesSupprimes: sortie.accesSupprimes, roleInstance: sortie.roleInstanceAbaisse },
  })
  return NextResponse.json({ ok: true })
}
