import { NextRequest, NextResponse } from 'next/server'
import { cronRoute } from '@/lib/cron-route.server'
import { envoyerRecapsMesActions } from '@/lib/recap-mes-actions.server'

export const dynamic = 'force-dynamic'

/**
 * POST /api/cron/recap-mes-actions — récapitulatif périodique « Mes actions » par e-mail (lot G5b). Appelé chaque jour :
 * n'envoie qu'aux personnes dont le récapitulatif est dû (fréquence 'MES-ACTIONS' du catalogue, hebdomadaire par défaut).
 * `Authorization: Bearer <CRON_SECRET>` ; 503 sans secret, 401 si invalide.
 */
// Authentification + une seule exécution simultanée (bail « recap-mes-actions »).
export const POST = cronRoute('recap-mes-actions', async (_req: NextRequest) => {
  return NextResponse.json({ ok: true, ...(await envoyerRecapsMesActions()) })
})
