// ─── POST /api/organizations/[orgId]/plans-actions/[id]/vu — le responsable a ouvert la fiche (R4) ──
// Ses ajustements ne sont plus « nouveaux ». Sans effet si la personne n'est pas le responsable.
import { NextResponse } from 'next/server'
import { withAccess } from '@/lib/with-access.server'
import { getClientIp } from '@/lib/logger'
import { marquerVus } from '@/lib/plan-action-ajustements.server'

export const dynamic = 'force-dynamic'

export const POST = withAccess(
  { org: { param: 'orgId' }, rateLimit: { bucket: 'plans-actions' } },
  async (req, { user, role, orgId, params: { id } }) =>
    (await marquerVus(orgId, id, { id: user.id, role }, { ip: getClientIp(req), source: 'fiche' }))
      ? NextResponse.json({ ok: true })
      : NextResponse.json({ error: 'Plan d\'action introuvable' }, { status: 404 }),
)
