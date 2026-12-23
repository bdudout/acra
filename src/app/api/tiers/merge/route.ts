import { NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import {
  analyseWhereClause,
  canEditAnalyse,
  type UserRole,
} from '@/lib/permissions'
import { withAccess } from '@/lib/with-access.server'
import { getAnalyseScope, roleSurRessource } from '@/lib/org-context.server'
import { validateMergeRequest, planTierRename } from '@/lib/tiers'
import { auditLog, getClientIp } from '@/lib/logger'

export const dynamic = 'force-dynamic'

/**
 * POST /api/tiers/merge — fusionne des tiers en doublon (issue #46, étape 2b) :
 * renomme vers `cible` toutes les parties prenantes portant l'un des `noms`,
 * dans TOUTES les analyses que l'utilisateur peut éditer. L'harmonisation d'un
 * nom de tiers est un renommage COSMÉTIQUE (aucune cotation modifiée) : elle est
 * donc autorisée même sur une analyse finalisée (soumise/approuvée/terminée),
 * afin de pouvoir résoudre les doublons transverses. Seules les parties prenantes
 * hors du périmètre d'ÉDITION de l'utilisateur sont laissées intactes (`blocked`).
 * Les PP situées dans des analyses verrouillées ou hors périmètre d'édition sont
 * laissées intactes et comptées dans `blocked`. Écriture auditée.
 */
// `org: 'none'` : périmètre visible via getAnalyseScope ; droit d'édition sur le rôle EFFECTIF dans l'organisation de
// chaque analyse (audit 2026-12-23, constat 8), jamais sur le rôle d'instance.
// Rate limiting (#118) : borne la fréquence des fusions comme les autres écritures.
export const POST = withAccess({ org: 'none', rateLimit: { bucket: 'tiers-merge' } }, async (request, { user: sessionUser }) => {
  const userId = sessionUser.id
  const userRole = sessionUser.role

  let body: { noms?: unknown; cible?: unknown }
  try {
    body = await request.json()
  } catch {
    return NextResponse.json({ error: 'Corps de requête invalide' }, { status: 400 })
  }

  const noms = Array.isArray(body.noms) ? body.noms.filter((n): n is string => typeof n === 'string') : []
  const cible = typeof body.cible === 'string' ? body.cible : ''

  const erreur = validateMergeRequest(noms, cible)
  if (erreur) return NextResponse.json({ error: erreur }, { status: 400 })

  const target = cible.trim()
  const { role, scope } = await getAnalyseScope(userId, userRole)

  // Candidats : PP au nom ciblé, dans le périmètre VISIBLE (lecture). Le filtrage
  // d'ÉDITION est appliqué ensuite, par analyse (le scope lecture est plus large).
  const rows = await prisma.partiePrenante.findMany({
    where: {
      nom: { in: noms },
      analyse: analyseWhereClause(userId, role, scope),
    },
    select: {
      id: true,
      nom: true,
      analyse: {
        select: {
          statut: true,
          userId: true,
          organizationId: true,
          accesUtilisateurs: { select: { userId: true, permission: true } },
        },
      },
    },
  })

  const roles = new Map<string, UserRole>()
  for (const orgId of new Set(rows.map(r => r.analyse.organizationId))) roles.set(orgId, await roleSurRessource(userId, userRole, orgId))

  const { renameIds, blocked } = planTierRename(
    rows,
    target,
    // Renommage cosmétique : autorisé sur toute analyse ÉDITABLE par l'utilisateur,
    // y compris finalisée (aucune cotation touchée).
    (r) =>
      canEditAnalyse({ id: userId, role: roles.get(r.analyse.organizationId) ?? 'LECTEUR' }, {
        userId: r.analyse.userId,
        accesUtilisateurs: r.analyse.accesUtilisateurs,
      }),
  )

  if (renameIds.length > 0) {
    await prisma.partiePrenante.updateMany({
      where: { id: { in: renameIds } },
      data: { nom: target },
    })
  }

  await auditLog('TIERS_MERGED', {
    userId,
    userRole,
    targetType: 'tiers',
    ip: getClientIp(request),
    details: { noms, cible: target, renamed: renameIds.length, blocked },
  })

  return NextResponse.json({ renamed: renameIds.length, blocked, cible: target })
})
