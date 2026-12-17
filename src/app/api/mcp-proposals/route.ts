// ─── File de propositions MCP (lecture) ──────────────────────────────────────
// Liste les propositions de l'organisation active (par défaut EN_ATTENTE non échues ;
// filtres nature/type/ancre/emetteur/statut), pour la file d'entrée UI. Org-scopé : un utilisateur ne voit que les propositions de son
// organisation active, ET seulement celles qu'il peut décider (MCP-4) : même règle
// que PATCH /api/mcp-proposals/[id] (édition de l'analyse cible, ou rôle de
// l'organisation selon le type — `peutValiderPropositionOrg`).
// A6 (recette 2026-12-17) : un valideur (RM / RSSI / ADMIN) qui LIT seulement l'analyse cible voit aussi les propositions
// qu'il peut REJETER (`decisionPropositionAnalysePermise`), avec `peutAccepter: false` ; aucun droit d'écriture élargi.

import { NextResponse } from 'next/server'
import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth'
import { prisma } from '@/lib/prisma'
import { getAnalyseScope, roleSurRessource } from '@/lib/org-context.server'
import { optionsStructure } from '@/lib/org-config.server'
import { canEditAnalyse, canViewAnalyse, type UserRole } from '@/lib/permissions'
import type { Prisma } from '@prisma/client'
import { decisionPropositionAnalysePermise, libererReservationsEchues, peutValiderPropositionOrg, TYPES_ENFANT_ANALYSE } from '@/lib/mcp-proposal-review.server'
import { PROPOSAL_TYPES } from '@/lib/mcp/proposals'
import { NATURES_PROPOSITION, STATUTS_PROPOSITION } from '@/lib/mcp/tampon'

export const dynamic = 'force-dynamic'

/** Taille d'un lot lu, propositions renvoyées au plus, lots lus au plus (borne la requête). */
const TAILLE_LOT = 200
const FILE_MAX = 100
const LOTS_MAX = 10

// GET /api/mcp-proposals — file d'entrée de l'organisation active. Par défaut : EN_ATTENTE non échues.
// Filtres facultatifs (valeurs inconnues ignorées) : nature, type, ancre (targetType), emetteur (apiKeyId), statut.
// Quel que soit le filtre, seules les propositions que le relecteur peut valider sont renvoyées (MCP-4).
export async function GET(req: Request) {
  const session = await getServerSession(authOptions)
  if (!session?.user) return NextResponse.json({ error: 'Non autorisé' }, { status: 401 })
  const userId = (session.user as { id: string }).id
  const instanceRole = ((session.user as { role?: string }).role ?? 'ANALYSTE') as UserRole

  const scope = await getAnalyseScope(userId, instanceRole)
  const orgId = scope.activeOrgId
  if (!orgId) return NextResponse.json({ proposals: [] })

  const q = new URL(req.url).searchParams
  const motSur = (k: string) => { const v = q.get(k); return v && /^[A-Za-z0-9_.:-]{1,64}$/.test(v) ? v : null }
  const nature = (NATURES_PROPOSITION as readonly string[]).includes(q.get('nature') ?? '') ? q.get('nature') : null
  const statutDemande = (STATUTS_PROPOSITION as readonly string[]).includes(q.get('statut') ?? '') ? q.get('statut') : 'EN_ATTENTE'
  const type = motSur('type'), ancre = motSur('ancre'), emetteur = motSur('emetteur')
  const now = new Date()
  // Échues (échéance passée, pas encore marquées EXPIREE par le cron) : plus décidables, donc hors de la file en attente.
  const echeance: Prisma.McpProposalWhereInput = statutDemande === 'EN_ATTENTE'
    ? { statut: 'EN_ATTENTE', OR: [{ expiresAt: null }, { expiresAt: { gte: now } }] }
    : statutDemande === 'EXPIREE'
      ? { OR: [{ statut: 'EXPIREE' }, { statut: 'EN_ATTENTE', expiresAt: { lt: now } }] }
      : { statut: statutDemande as string }

  // Réservations abandonnées par une acceptation interrompue : rendues à la file avant lecture.
  await libererReservationsEchues(prisma, { organizationId: orgId })

  // Droits du relecteur sur la ressource cible (rôle effectif dans l'organisation de la file).
  const role = await roleSurRessource(userId, instanceRole, orgId)
  const opts = await optionsStructure(orgId)
  // Types ancrés à l'organisation : filtrés DANS la requête ; enfants d'analyse : selon l'analyse,
  // vérifiés lot par lot (une file pleine de propositions non validables ne masque pas les autres).
  const typesOrg = PROPOSAL_TYPES.filter(t => !TYPES_ENFANT_ANALYSE.includes(t) && peutValiderPropositionOrg(t, role, userId, opts))
  const where: Prisma.McpProposalWhereInput = {
    organizationId: orgId,
    ...(nature ? { nature } : {}), ...(type ? { type } : {}), ...(ancre ? { targetType: ancre } : {}), ...(emetteur ? { apiKeyId: emetteur } : {}),
    AND: [
      echeance,
      { OR: [{ type: { in: typesOrg } }, { type: { in: [...TYPES_ENFANT_ANALYSE] }, targetType: 'ANALYSE' }] },
    ],
  }
  const select = { id: true, type: true, nature: true, statut: true, targetType: true, targetId: true, payload: true, createdAt: true, expiresAt: true, apiKeyId: true } as const
  type Row = Prisma.McpProposalGetPayload<{ select: typeof select }>

  const visibles: Row[] = []
  const nomById = new Map<string, string>()
  /** Analyses cibles que le relecteur peut éditer (acceptation permise) ; les autres listées ne sont que rejetables. */
  const editables = new Set<string>()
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
          select: { id: true, nom: true, userId: true, statut: true, accesUtilisateurs: { select: { userId: true, permission: true } } },
        })
      : []
    // Décidables (même règle que PATCH /api/mcp-proposals/[id]) : rejet permis = édition, ou valideur qui lit l'analyse.
    const rejetables = new Set<string>()
    for (const a of analyses) {
      nomById.set(a.id, a.nom)
      const editable = canEditAnalyse({ id: userId, role }, a)
      const lisible = canViewAnalyse({ id: userId, role }, a)
      if (editable) editables.add(a.id)
      if (decisionPropositionAnalysePermise('reject', role, { editable, lisible })) rejetables.add(a.id)
    }
    const validable = (r: Row) => TYPES_ENFANT_ANALYSE.includes(r.type)
      ? r.targetType === 'ANALYSE' && rejetables.has(r.targetId)
      : peutValiderPropositionOrg(r.type, role, userId, opts)
    visibles.push(...rows.filter(validable).slice(0, FILE_MAX - visibles.length))
    if (rows.length < TAILLE_LOT) break
    curseur = rows[rows.length - 1].id
  }
  // Proposition de projet 360 : l'ancre est l'organisation de la clé (celle de la file).
  const orgNom = visibles.some(r => r.targetType === 'ORGANISATION') ? (await prisma.organization.findUnique({ where: { id: orgId }, select: { nom: true } }))?.nom ?? null : null

  const proposals = visibles.map(r => ({
    id: r.id, type: r.type, nature: r.nature, statut: r.statut, apiKeyId: r.apiKeyId, targetType: r.targetType, targetId: r.targetId, expiresAt: r.expiresAt,
    ancreNom: r.targetType === 'ANALYSE' ? (nomById.get(r.targetId) ?? null) : r.targetType === 'ORGANISATION' && r.targetId === orgId ? orgNom : null,
    payload: r.payload, createdAt: r.createdAt,
    // A6 : false = le relecteur peut seulement rejeter (analyse lisible, non éditable).
    peutAccepter: TYPES_ENFANT_ANALYSE.includes(r.type) ? editables.has(r.targetId) : true,
  }))
  return NextResponse.json({ proposals })
}
