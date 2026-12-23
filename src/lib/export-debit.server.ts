// ─── Limite de débit des exports générés (PDF, PPTX, Excel, CSV) ─────────────
// Générer un document coûte du CPU et de la mémoire : au plus LIMIT_EXPORT par utilisateur et par export.
// À appeler après le contrôle d'accès et AVANT de charger les données. Balayage : exports-debit.route.test.ts.

import { NextResponse } from 'next/server'
import { rateLimit, rateLimitHeaders, LIMIT_EXPORT } from '@/lib/rate-limit'

/** Réponse 429 si la limite de l'export `seau` est dépassée pour cet utilisateur, sinon null. */
export async function refusDebitExport(seau: string, userId: string): Promise<NextResponse | null> {
  const rl = await rateLimit(`export-${seau}:${userId}`, LIMIT_EXPORT.limit, LIMIT_EXPORT.windowMs)
  return rl.allowed ? null : NextResponse.json({ error: 'rate_limited' }, { status: 429, headers: rateLimitHeaders(rl.remaining, rl.resetAt) })
}
