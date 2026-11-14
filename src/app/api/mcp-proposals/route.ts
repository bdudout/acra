// ─── File de propositions MCP (lecture) ──────────────────────────────────────
// Liste les propositions EN_ATTENTE de l'organisation active, pour la file de
// validation UI. Org-scopé : un utilisateur ne voit que les propositions de son
// organisation active. L'acceptation/rejet passe par PATCH /api/mcp-proposals/[id]
// (garde RBAC sur l'analyse cible).

import { NextResponse } from 'next/server'
import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth'
import { prisma } from '@/lib/prisma'
import { getAnalyseScope } from '@/lib/org-context.server'
import type { UserRole } from '@/lib/permissions'
import { NATURES_PROPOSITION, STATUTS_PROPOSITION } from '@/lib/mcp/tampon'

export const dynamic = 'force-dynamic'

// GET /api/mcp-proposals — file d'entrée de l'organisation active. Par défaut : EN_ATTENTE non échues.
// Filtres facultatifs (valeurs inconnues ignorées) : nature, type, ancre (targetType), emetteur (apiKeyId), statut.
export async function GET(req?: Request) {
  const session = await getServerSession(authOptions)
  if (!session?.user) return NextResponse.json({ error: 'Non autorisé' }, { status: 401 })
  const userId = (session.user as { id: string }).id
  const instanceRole = ((session.user as { role?: string }).role ?? 'ANALYSTE') as UserRole

  const scope = await getAnalyseScope(userId, instanceRole)
  const orgId = scope.activeOrgId
  if (!orgId) return NextResponse.json({ proposals: [] })

  const q = req ? new URL(req.url).searchParams : new URLSearchParams()
  const motSur = (k: string) => { const v = q.get(k); return v && /^[A-Za-z0-9_.:-]{1,64}$/.test(v) ? v : null }
  const nature = (NATURES_PROPOSITION as readonly string[]).includes(q.get('nature') ?? '') ? q.get('nature') : null
  const statutDemande = (STATUTS_PROPOSITION as readonly string[]).includes(q.get('statut') ?? '') ? q.get('statut') : 'EN_ATTENTE'
  const type = motSur('type'), ancre = motSur('ancre'), emetteur = motSur('emetteur')
  const now = new Date()
  // Échues (échéance passée, pas encore marquées EXPIREE par le cron) : plus décidables, donc hors de la file en attente.
  const echeance = statutDemande === 'EN_ATTENTE'
    ? { statut: 'EN_ATTENTE', OR: [{ expiresAt: null }, { expiresAt: { gte: now } }] }
    : statutDemande === 'EXPIREE'
      ? { OR: [{ statut: 'EXPIREE' }, { statut: 'EN_ATTENTE', expiresAt: { lt: now } }] }
      : { statut: statutDemande as string }

  const rows = await prisma.mcpProposal.findMany({
    where: { organizationId: orgId, ...echeance, ...(nature ? { nature } : {}), ...(type ? { type } : {}), ...(ancre ? { targetType: ancre } : {}), ...(emetteur ? { apiKeyId: emetteur } : {}) },
    orderBy: { createdAt: 'desc' },
    take: 200,
    select: { id: true, type: true, nature: true, statut: true, targetType: true, targetId: true, payload: true, createdAt: true, expiresAt: true, apiKeyId: true },
  })

  // Enrichit avec le libellé de l'ANCRE quand c'est une analyse (org-scopé, sans
  // exposer d'autres orgs). Les autres types d'ancre afficheront leur type/id.
  const analyseIds = [...new Set(rows.filter(r => r.targetType === 'ANALYSE').map(r => r.targetId))]
  const analyses = analyseIds.length
    ? await prisma.analyse.findMany({
        where: { id: { in: analyseIds }, organizationId: orgId },
        select: { id: true, nom: true },
      })
    : []
  const nomById = new Map(analyses.map(a => [a.id, a.nom]))
  // Proposition de projet 360 : l'ancre est l'organisation de la clé (celle de la file).
  const orgNom = rows.some(r => r.targetType === 'ORGANISATION') ? (await prisma.organization.findUnique({ where: { id: orgId }, select: { nom: true } }))?.nom ?? null : null

  const proposals = rows.map(r => ({
    id: r.id, type: r.type, nature: r.nature, statut: r.statut, apiKeyId: r.apiKeyId, targetType: r.targetType, targetId: r.targetId, expiresAt: r.expiresAt,
    ancreNom: r.targetType === 'ANALYSE' ? (nomById.get(r.targetId) ?? null) : r.targetType === 'ORGANISATION' && r.targetId === orgId ? orgNom : null,
    payload: r.payload, createdAt: r.createdAt,
  }))
  return NextResponse.json({ proposals })
}
