// ─── POST /api/organizations/[orgId]/plans-actions/[id]/ajustements — compléter une action (R2) ──
// { intitule, motif?, echeanceSouhaitee?, lien? } → 201 { ajustement }. Même droit que créer une action, plus la lecture
// de l'action complétée et de l'objet rattaché (404 sinon). Ajoute aussi le lien s'il manque.
import { NextResponse } from 'next/server'
import { withAccess } from '@/lib/with-access.server'
import { peutGererPlansAction } from '@/lib/permissions'
import { getClientIp } from '@/lib/logger'
import { lireSaisieAjustement } from '@/lib/plan-action-ajustement'
import { ajouterAjustement } from '@/lib/plan-action-ajustements.server'

export const dynamic = 'force-dynamic'

export const POST = withAccess(
  { org: { param: 'orgId' }, allow: peutGererPlansAction, rateLimit: { bucket: 'plans-actions' } },
  async (req, { user, role, orgId, params: { id } }) => {
    const saisie = lireSaisieAjustement(await req.json().catch(() => null))
    if (!saisie.ok) return NextResponse.json({ error: saisie.error }, { status: 400 })
    const r = await ajouterAjustement(orgId, id, saisie.value, { id: user.id, role }, { ip: getClientIp(req), source: 'fiche' })
    return r.ok ? NextResponse.json({ ajustement: r.ajustement }, { status: 201 }) : NextResponse.json({ error: r.error }, { status: r.status })
  },
)
