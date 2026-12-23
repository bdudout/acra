import { NextRequest, NextResponse } from 'next/server'
import { authenticateApiRequest } from '@/lib/api-auth.server'
import { auditLog, getClientIp } from '@/lib/logger'
import { scimUserToAcra, parseScimUserNameFilter, scimListResponse, scimError } from '@/lib/scim'
import { scimFindByEmail, scimProvision } from '@/lib/scim.server'
import { rateLimit, rateLimitHeaders } from '@/lib/rate-limit'
import { getMembershipMode } from '@/lib/org-invitation.server'
import { gardeInvitationDemo } from '@/lib/demo-garde-fous.server'

export const dynamic = 'force-dynamic'

const SCIM_CT = { 'Content-Type': 'application/scim+json' }
const scimJson = (body: unknown, status = 200) => NextResponse.json(body, { status, headers: SCIM_CT })

// GET /api/scim/v2/Users?filter=userName eq "x" — liste (0 ou 1) dans l'org de la clé.
export async function GET(req: NextRequest) {
  const auth = await authenticateApiRequest(req, 'provision')
  if (!auth.ok) return scimJson(scimError(auth.status, auth.error), auth.status)

  const filter = req.nextUrl.searchParams.get('filter')
  const email = parseScimUserNameFilter(filter)
  if (filter && !email) return scimJson(scimListResponse([], 0)) // filtre non supporté → vide
  const resources = email ? [await scimFindByEmail(auth.organizationId, email)].filter(Boolean) : []
  return scimJson(scimListResponse(resources, resources.length))
}

// POST /api/scim/v2/Users — provisionne un compte dans l'org de la clé (201), ou l'invite si l'instance exige le
// consentement (202, ressource inactive jusqu'à l'acceptation).
export async function POST(req: NextRequest) {
  const auth = await authenticateApiRequest(req, 'provision')
  if (!auth.ok) return scimJson(scimError(auth.status, auth.error), auth.status)

  const body = await req.json().catch(() => ({}))
  const fields = scimUserToAcra(body)
  if (!fields) return scimJson(scimError(400, 'userName (e-mail) requis'), 400)

  // Mode INVITATION : chaque appel envoie un e-mail, mêmes plafonds que l'écran des membres.
  if ((await getMembershipMode()).mode === 'INVITATION') {
    const [parCle, parDest] = await Promise.all([
      rateLimit(`org-invite:apikey:${auth.keyId}`, 30, 60 * 60 * 1000),
      rateLimit(`org-invite-dest:${fields.email.toLowerCase().trim()}`, 3, 60 * 60 * 1000),
    ])
    const refus = !parCle.allowed ? parCle : !parDest.allowed ? parDest : null
    if (refus) return NextResponse.json(scimError(429, 'trop d’invitations, réessayez plus tard'), { status: 429, headers: { ...SCIM_CT, ...rateLimitHeaders(refus.remaining, refus.resetAt) } })
    const refusDemo = await gardeInvitationDemo(auth.organizationId)
    if (refusDemo) return scimJson(scimError(403, 'plafond d’invitations du site de démonstration atteint'), 403)
  }

  const { conflict, invited, resource } = await scimProvision(auth.organizationId, fields, auth.actorUserId ?? `apikey:${auth.keyId}`)
  if (conflict) return scimJson(scimError(409, 'utilisateur déjà présent dans l’organisation'), 409)
  await auditLog('ORGANIZATION_CONFIG_UPDATED', {
    userId: `apikey:${auth.keyId}`, userRole: 'API', organizationId: auth.organizationId, ip: getClientIp(req),
    details: { scope: 'scim', action: invited ? 'invite' : 'provision', email: fields.email },
  })
  return scimJson(resource, invited ? 202 : 201)
}
