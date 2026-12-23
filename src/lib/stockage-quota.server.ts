// ─── Quota de stockage : consommation réelle et refus d'un dépôt ─────────────
// Fichiers comptés : documents (bibliothèque et projets), rapports d'audit et de campagne de contrôle.
// Des dépôts simultanés peuvent dépasser le quota de quelques fichiers : écart borné par LIMIT_UPLOAD.

import { NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { quotaStockageOctets, tailleRapports } from '@/lib/stockage-quota'

/** Octets déjà stockés pour l'organisation. */
export async function octetsStockes(organizationId: string): Promise<number> {
  const where = { organizationId }
  const [docs, missions, campagnes] = await Promise.all([
    prisma.document.aggregate({ where, _sum: { taille: true } }),
    prisma.auditMission.findMany({ where, select: { rapports: true } }),
    prisma.campagneControle.findMany({ where, select: { rapports: true } }),
  ])
  return [...missions, ...campagnes].reduce((n, x) => n + tailleRapports(x.rapports), docs._sum.taille ?? 0)
}

/** Vrai si `taille` octets de plus dépassent le quota de l'organisation. */
export async function quotaDepasse(organizationId: string, taille: number): Promise<boolean> {
  return await octetsStockes(organizationId) + taille > quotaStockageOctets(process.env)
}

/** Réponse 413 `quota_stockage_depasse` si `taille` octets de plus dépassent le quota, sinon null. */
export async function refusQuotaStockage(organizationId: string, taille: number): Promise<NextResponse | null> {
  if (!(await quotaDepasse(organizationId, taille))) return null
  return NextResponse.json({ error: 'quota_stockage_depasse' }, { status: 413 })
}
