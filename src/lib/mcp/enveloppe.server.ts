// ─── Enveloppe commune appliquée aux outils list_* (lot G5) ──────────────────
// Enveloppe la réponse existante d'un outil (conservée telle quelle dans `data`) ; la répartition par statut qualité
// est comptée sur tout le domaine, dans l'organisation de la clé uniquement. Une réponse en erreur passe telle quelle.
import { prisma } from '@/lib/prisma'
import { toolText, type McpTool, type McpToolResult } from './protocol'
import { envelopper, metaDepuisCharge, type LigneQualiteComptee } from './enveloppe'
import type { Domaine } from './domaines'
import type { McpContext } from './tools.server'

const versLignes = (gs: Array<{ statutQualite: string; contestee: boolean; _count: { _all: number } }>): LigneQualiteComptee[] =>
  gs.map(g => ({ statutQualite: g.statutQualite, contestee: g.contestee, n: g._count._all }))

export async function lignesQualiteOrg(modele: NonNullable<Domaine['qualite']>, organizationId: string): Promise<LigneQualiteComptee[]> {
  const where = { organizationId }
  if (modele === 'riskItem') {
    const gs = await prisma.riskItem.groupBy({ by: ['statutQualite', 'contestee'], where, _count: { _all: true } })
    return versLignes(gs)
  }
  if (modele === 'incident') {
    const gs = await prisma.incident.groupBy({ by: ['statutQualite', 'contestee'], where, _count: { _all: true } })
    return versLignes(gs)
  }
  const gs = await prisma.arrangementTic.groupBy({ by: ['statutQualite', 'contestee'], where, _count: { _all: true } })
  return versLignes(gs)
}

export function avecEnveloppe(tool: McpTool<McpContext>, dom: Pick<Domaine, 'qualite' | 'reponse'> | null): McpTool<McpContext>['handler'] {
  return async (args, ctx): Promise<McpToolResult> => {
    const res = await tool.handler(args, ctx)
    if (res.isError) return res
    let charge: unknown
    try { charge = JSON.parse(res.content[0]?.text ?? '') } catch { return res }
    const lignesQualite = dom?.qualite ? await lignesQualiteOrg(dom.qualite, ctx.organizationId) : null
    return toolText(envelopper({ data: charge, ...metaDepuisCharge(charge, dom?.reponse, args), asOf: new Date(), lignesQualite, organisation: ctx.organizationId, edition: null }))
  }
}
