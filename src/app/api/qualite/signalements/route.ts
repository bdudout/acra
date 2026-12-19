import { NextResponse } from 'next/server'
import { z } from 'zod'
import { withAccess } from '@/lib/with-access.server'
import { getClientIp } from '@/lib/logger'
import { signalerDonnee } from '@/lib/double-validation.server'
import { resoudreCibleQualite } from '@/lib/qualite-cible.server'
import { validerPayloadRevue } from '@/lib/double-validation'

export const dynamic = 'force-dynamic'

const corps = z.object({ cibleType: z.string().max(40), cibleId: z.string().max(100), motif: z.string().max(40), commentaire: z.string().max(4000).optional().nullable() })

/**
 * POST /api/qualite/signalements — signaler une donnée jugée fausse (REVUE_DONNEE, drapeau « contestée »). Ouvert à tout
 * utilisateur qui peut lire la donnée, LECTEUR compris (D7). Organisation = celle de la cible (404 hors périmètre).
 * Limite connue : un utilisateur d'une autre organisation qui lit une analyse par partage crée la demande dans
 * l'organisation DE L'ANALYSE ; il ne la voit donc pas dans /validations (périmètre = ses organisations visibles).
 */
export const POST = withAccess({ org: 'none', rateLimit: { bucket: 'double-validation' }, body: corps }, async (req, { user, body }) => {
  const v = validerPayloadRevue(body)
  if (!v.ok) return NextResponse.json({ error: v.erreur }, { status: 400 })
  const cibleId = body.cibleId.trim()
  const c = cibleId ? await resoudreCibleQualite(user.id, user.role, v.payload.cibleType, cibleId) : null
  if (!c) return NextResponse.json({ error: 'not_found' }, { status: 404 })
  const r = await signalerDonnee({ organizationId: c.orgId, cibleId, payload: v.payload, demandeurId: user.id, demandeurRole: c.role, ip: getClientIp(req) })
  if (!r.ok) return NextResponse.json({ error: r.status === 404 ? 'not_found' : r.error }, { status: r.status })
  return NextResponse.json({ demandeId: r.demande.id, existante: r.existante })
})
