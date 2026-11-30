// ─── File de propositions MCP (lecture) ──────────────────────────────────────
// Liste les propositions EN_ATTENTE de l'organisation active, pour la file de
// validation UI. Org-scopé : un utilisateur ne voit que les propositions de son
// organisation active, ET seulement celles qu'il peut valider (MCP-4) : même règle
// que PATCH /api/mcp-proposals/[id] (édition de l'analyse cible, ou rôle de
// l'organisation selon le type — `peutValiderPropositionOrg`).

import { NextResponse } from 'next/server'
import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth'
import { prisma } from '@/lib/prisma'
import { getAnalyseScope, roleSurRessource } from '@/lib/org-context.server'
import { optionsStructure } from '@/lib/org-config.server'
import { canEditAnalyse, type UserRole } from '@/lib/permissions'
import type { Prisma } from '@prisma/client'
import { libererReservationsEchues, peutValiderPropositionOrg, STATUT_EN_ATTENTE, TYPES_ENFANT_ANALYSE } from '@/lib/mcp-proposal-review.server'
import { PROPOSAL_TYPES } from '@/lib/mcp/proposals'

export const dynamic = 'force-dynamic'

/** Taille d'un lot lu, propositions renvoyées au plus, lots lus au plus (borne la requête). */
const TAILLE_LOT = 200
const FILE_MAX = 100
const LOTS_MAX = 10

// GET /api/mcp-proposals — propositions EN_ATTENTE de l'organisation active.
export async function GET() {
  const session = await getServerSession(authOptions)
  if (!session?.user) return NextResponse.json({ error: 'Non autorisé' }, { status: 401 })
  const userId = (session.user as { id: string }).id
  const instanceRole = ((session.user as { role?: string }).role ?? 'ANALYSTE') as UserRole

  const scope = await getAnalyseScope(userId, instanceRole)
  const orgId = scope.activeOrgId
  if (!orgId) return NextResponse.json({ proposals: [] })

  // Réservations abandonnées par une acceptation interrompue : rendues à la file avant lecture.
  await libererReservationsEchues(prisma, { organizationId: orgId })

  // Droits du relecteur sur la ressource cible (rôle effectif dans l'organisation de la file).
  const role = await roleSurRessource(userId, instanceRole, orgId)
  const opts = await optionsStructure(orgId)
  // Types ancrés à l'organisation : filtrés DANS la requête ; enfants d'analyse : selon l'analyse,
  // vérifiés lot par lot (une file pleine de propositions non validables ne masque pas les autres).
  const typesOrg = PROPOSAL_TYPES.filter(t => !TYPES_ENFANT_ANALYSE.includes(t) && peutValiderPropositionOrg(t, role, userId, opts))
  const where = {
    organizationId: orgId, statut: STATUT_EN_ATTENTE,
    OR: [{ type: { in: typesOrg } }, { type: { in: [...TYPES_ENFANT_ANALYSE] }, targetType: 'ANALYSE' }],
  }
  const select = { id: true, type: true, targetType: true, targetId: true, payload: true, createdAt: true, apiKeyId: true } as const
  type Row = Prisma.McpProposalGetPayload<{ select: typeof select }>

  const visibles: Row[] = []
  const nomById = new Map<string, string>()
  let curseur: string | undefined
  for (let lot = 0; lot < LOTS_MAX && visibles.length < FILE_MAX; lot++) {
    const rows: Row[] = await prisma.mcpProposal.findMany({
      where, select, orderBy: [{ createdAt: 'desc' }, { id: 'desc' }], take: TAILLE_LOT,
      ...(curseur ? { cursor: { id: curseur }, skip: 1 } : {}),
    })
    // Libellé de l'ANCRE quand c'est une analyse (org-scopé, sans exposer d'autres orgs) et droit d'édition.
    const analyseIds = [...new Set(rows.filter(r => r.targetType === 'ANALYSE').map(r => r.targetId))]
    const analyses = analyseIds.length
      ? await prisma.analyse.findMany({
          where: { id: { in: analyseIds }, organizationId: orgId, deletedAt: null },
          select: { id: true, nom: true, userId: true, accesUtilisateurs: { select: { userId: true, permission: true } } },
        })
      : []
    for (const a of analyses) nomById.set(a.id, a.nom)
    const editables = new Set(analyses.filter(a => canEditAnalyse({ id: userId, role }, a)).map(a => a.id))
    const validable = (r: Row) => TYPES_ENFANT_ANALYSE.includes(r.type)
      ? r.targetType === 'ANALYSE' && editables.has(r.targetId)
      : peutValiderPropositionOrg(r.type, role, userId, opts)
    visibles.push(...rows.filter(validable).slice(0, FILE_MAX - visibles.length))
    if (rows.length < TAILLE_LOT) break
    curseur = rows[rows.length - 1].id
  }
  // Proposition de projet 360 : l'ancre est l'organisation de la clé (celle de la file).
  const orgNom = visibles.some(r => r.targetType === 'ORGANISATION') ? (await prisma.organization.findUnique({ where: { id: orgId }, select: { nom: true } }))?.nom ?? null : null

  const proposals = visibles.map(r => ({
    id: r.id, type: r.type, targetType: r.targetType, targetId: r.targetId,
    ancreNom: r.targetType === 'ANALYSE' ? (nomById.get(r.targetId) ?? null) : r.targetType === 'ORGANISATION' && r.targetId === orgId ? orgNom : null,
    payload: r.payload, createdAt: r.createdAt,
  }))
  return NextResponse.json({ proposals })
}
