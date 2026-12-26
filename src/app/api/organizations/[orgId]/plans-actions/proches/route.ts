// ─── GET /api/organizations/[orgId]/plans-actions/proches?titre= — « compléter avant de créer » (R1) ──
// Actions ouvertes proches d'un intitulé, 5 au plus, parmi celles que l'utilisateur lit en entier (mêmes droits que la
// liste, sans l'option de lecture des plans privés par la 2ᵉ ligne : la suggestion mène à une écriture).
import { NextResponse } from 'next/server'
import { withAccess } from '@/lib/with-access.server'
import { chercherActionsProches } from '@/lib/plan-action-fiche.server'

export const dynamic = 'force-dynamic'

export const GET = withAccess({ org: { param: 'orgId' } }, async (req, { user, role, orgId }) => {
  const titre = (req.nextUrl.searchParams.get('titre') ?? '').trim().slice(0, 200)
  return NextResponse.json({ actions: titre ? await chercherActionsProches(orgId, titre, { id: user.id, role }) : [] })
})
