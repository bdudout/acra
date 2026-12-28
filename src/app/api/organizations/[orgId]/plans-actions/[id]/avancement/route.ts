// ─── PATCH /api/organizations/[orgId]/plans-actions/[id]/avancement — avancement seul ──
// { statut } → { statut }. Le responsable de l'action (compte désigné, quel que soit son rôle) ou la gouvernance ; tout
// autre champ est ignoré. Droits calculés par lib/plan-action-fiche.server (chargerPlan).
import { NextResponse } from 'next/server'
import { withAccess } from '@/lib/with-access.server'
import { getClientIp } from '@/lib/logger'
import { changerAvancement } from '@/lib/plan-action-ajustements.server'

export const dynamic = 'force-dynamic'

export const PATCH = withAccess(
  { org: { param: 'orgId' }, rateLimit: { bucket: 'plans-actions' } },
  async (req, { user, role, orgId, params: { id } }) => {
    const r = await changerAvancement(orgId, id, await req.json().catch(() => null), { id: user.id, role }, { ip: getClientIp(req), source: 'fiche' })
    return r.ok ? NextResponse.json({ statut: r.statut }) : NextResponse.json({ error: r.error }, { status: r.status })
  },
)
