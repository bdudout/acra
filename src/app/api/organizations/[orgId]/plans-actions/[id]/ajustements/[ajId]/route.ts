// ─── PATCH /api/organizations/[orgId]/plans-actions/[id]/ajustements/[ajId] — réponse ou avancement (R4) ──
// { statut, motifRefus? } → { ajustement }. Accepter / refuser : le responsable de l'action, quel que soit son rôle ;
// retenu ↔ fait : le responsable ou la gouvernance. Droits calculés par lib/plan-action-fiche.server (chargerPlan).
import { NextResponse } from 'next/server'
import { withAccess } from '@/lib/with-access.server'
import { getClientIp } from '@/lib/logger'
import { changerStatutAjustement } from '@/lib/plan-action-ajustements.server'

export const dynamic = 'force-dynamic'

export const PATCH = withAccess(
  { org: { param: 'orgId' }, rateLimit: { bucket: 'plans-actions' } },
  async (req, { user, role, orgId, params: { id, ajId } }) => {
    const r = await changerStatutAjustement(orgId, id, ajId, await req.json().catch(() => null), { id: user.id, role }, { ip: getClientIp(req), source: 'fiche' })
    return r.ok ? NextResponse.json({ ajustement: r.ajustement }) : NextResponse.json({ error: r.error }, { status: r.status })
  },
)
