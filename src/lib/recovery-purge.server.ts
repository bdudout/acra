// ─── Purge de la corbeille à l'échéance de rétention (30 jours) ──────────────
// Exécutée par la tâche quotidienne `cron/cleanup`, jamais par une lecture : un GET n'efface rien (audit 2026-12-23,
// constat 14). Indépendante de la bascule de nettoyage du cache : la rétention est une règle, pas une option.
import { prisma } from '@/lib/prisma'
import { purgeThreshold } from '@/lib/recovery'
import { auditLog } from '@/lib/logger'

export async function purgerCorbeille(now: Date = new Date()): Promise<{ analyses: number; elements: number }> {
  const seuil = purgeThreshold(now)
  const analyses = (await prisma.analyse.deleteMany({ where: { deletedAt: { not: null, lte: seuil } } })).count
  const elements = (await prisma.elementSupprime.deleteMany({ where: { supprimeLe: { lte: seuil } } })).count
  if (analyses + elements > 0) {
    await auditLog('ANALYSE_PURGED', { targetType: 'analyse', details: { origine: 'retention', analyses, elements } })
  }
  return { analyses, elements }
}
