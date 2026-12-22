import { NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { getAnalyseScope } from '@/lib/org-context.server'
import { isAdminRole } from '@/lib/permissions'
import { withAccess } from '@/lib/with-access.server'
import { generateApiKey, hashApiKey, validerScopes, expirationParDefaut, maskApiKey } from '@/lib/api-key'
import { auditLog, getClientIp } from '@/lib/logger'
import { gardeFonctionDemo } from '@/lib/demo-garde-fous.server'

export const dynamic = 'force-dynamic'

// GET /api/config/api-keys — liste des clés (masquées) de l'organisation active (ADMIN).
// org: 'none' : sans organisation active, liste vide (et non 400).
export const GET = withAccess({ org: 'none' }, async (_req, { user }) => {
  const { role: userRole, activeOrgId: orgId } = await getAnalyseScope(user.id, user.role)
  if (!isAdminRole(userRole)) return NextResponse.json({ error: 'Rôle non autorisé' }, { status: 403 })
  if (!orgId) return NextResponse.json({ keys: [] })

  const rows = await prisma.apiKey.findMany({
    where: { organizationId: orgId },
    orderBy: [{ createdAt: 'desc' }],
    select: { id: true, name: true, prefix: true, scopes: true, createdAt: true, lastUsedAt: true, expiresAt: true, revokedAt: true },
  })
  const keys = rows.map(k => ({
    id: k.id, name: k.name, masque: maskApiKey(k.prefix), scopes: k.scopes,
    createdAt: k.createdAt, lastUsedAt: k.lastUsedAt, expiresAt: k.expiresAt,
    revoked: !!k.revokedAt, revokedAt: k.revokedAt,
  }))
  return NextResponse.json({ keys })
})

// POST /api/config/api-keys — crée une clé ; renvoie le SECRET une seule fois (ADMIN).
export const POST = withAccess({ org: 'active', allow: isAdminRole, rateLimit: { bucket: 'api-keys' } }, async (req, { user, role: userRole, orgId }) => {
  // Site de démonstration : pas de clé d'accès machine (surface d'abus, cf. spec site de test § 6).
  const refusDemo = await gardeFonctionDemo('CLES_API')
  if (refusDemo) return refusDemo
  const userId = user.id
  const body = await req.json().catch(() => ({}))
  const name = typeof body.name === 'string' && body.name.trim() ? body.name.trim().slice(0, 80) : 'Clé d\'API'
  // Une clé `mcp` ne porte jamais `write` ni `provision` : un agent n'écrit pas sans validation humaine (MCP-2).
  const valides = validerScopes(body.scopes)
  if (!valides.ok) return NextResponse.json({ error: valides.error }, { status: 400 })
  const scopes = valides.scopes
  const demandee = typeof body.expiresAt === 'string' && body.expiresAt
    ? (Number.isNaN(new Date(body.expiresAt).getTime()) ? null : new Date(body.expiresAt))
    : null
  // Clé `mcp` : 90 jours par défaut, 365 jours au plus (MCP-11).
  const expiresAt = expirationParDefaut(scopes, demandee)

  const gen = generateApiKey()
  const hashedKey = await hashApiKey(gen.plaintext)
  const created = await prisma.apiKey.create({
    data: { organizationId: orgId, name, prefix: gen.prefix, hashedKey, scopes, createdBy: userId, expiresAt },
    select: { id: true, name: true, prefix: true, scopes: true, createdAt: true, expiresAt: true },
  })
  await auditLog('ORGANIZATION_CONFIG_UPDATED', {
    userId, userRole, organizationId: orgId, ip: getClientIp(req),
    details: { scope: 'api-key', action: 'create', id: created.id, scopes },
  })
  // secret renvoyé UNE fois — non re-consultable ensuite.
  return NextResponse.json({ ...created, secret: gen.plaintext }, { status: 201 })
})
