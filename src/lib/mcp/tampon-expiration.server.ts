// ─── Tampon MCP : expiration des propositions (cron des relances) ─────────────
// Une proposition EN_ATTENTE dont l'échéance (`expiresAt`, défaut dépôt + 30 j, cf. tampon.ts) est passée devient
// EXPIREE : plus acceptable ni rejetable, plus relancée. Passage par organisation, borné par le statut et l'échéance
// (une proposition traitée entre-temps n'est jamais touchée), journalisé par organisation. Testé :
// mcp-tampon-expiration.test.ts.
import { prisma } from '@/lib/prisma'
import { auditLog } from '@/lib/logger'
import { idsPourAudit } from './tampon'

export async function expirerPropositionsMcp(now: Date = new Date()): Promise<number> {
  const echues = await prisma.mcpProposal.findMany({
    where: { statut: 'EN_ATTENTE', expiresAt: { lt: now } },
    select: { organizationId: true },
    distinct: ['organizationId'],
    take: 10000,
  })
  let total = 0
  for (const organizationId of new Set(echues.map(e => e.organizationId))) {
    // Lignes réellement passées en EXPIREE (renvoyées par l'écriture gardée) : le journal cite leurs identifiants.
    const expirees = await prisma.mcpProposal.updateManyAndReturn({
      where: { organizationId, statut: 'EN_ATTENTE', expiresAt: { lt: now } },
      data: { statut: 'EXPIREE' },
      select: { id: true },
    })
    if (expirees.length) await auditLog('MCP_PROPOSAL_EXPIRED', { organizationId, targetType: 'mcp-proposal', details: { count: expirees.length, ...idsPourAudit(expirees.map(e => e.id)) } })
    total += expirees.length
  }
  return total
}
