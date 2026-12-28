// GET /api/strategies/modeles — référentiels actifs de l'organisation dont les familles peuvent devenir les axes d'une stratégie.
import { NextResponse } from 'next/server'
import { withAccess } from '@/lib/with-access.server'
import { peutRedigerStrategie } from '@/lib/permissions'
import { getServerLocale } from '@/lib/i18n'
import { configStrategie, echec } from '@/lib/strategie.server'
import { referentielsProposes } from '@/lib/strategie-modeles.server'

export const dynamic = 'force-dynamic'

export const GET = withAccess({ org: 'active', allow: peutRedigerStrategie }, async (_req, { orgId }) => {
  if (!(await configStrategie(orgId))) return echec(404, 'module_inactif')
  return NextResponse.json({ referentiels: await referentielsProposes(orgId, await getServerLocale()) })
})
