import { NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { canViewAnalyse, canEditAnalyse } from '@/lib/permissions'
import { withAccess } from '@/lib/with-access.server'
import { getOrgConfig } from '@/lib/org-config.server'
import { analyseGelee } from '@/lib/gel-analyse'
import { auditLog, getClientIp } from '@/lib/logger'
import { normalizeCycle, nextVersion, formatVersion } from '@/lib/version-analyse'
import { reouvertureNouvelleVersion, nouvelleVersionPermise, estApprouvee, STATUT_APPROUVEE_RESERVE } from '@/lib/analyse-statut-transition'
import { chargerDroitsApprobation } from '@/lib/droits-approbation.server'

// Accès à l'analyse (404 hors périmètre ou en corbeille) : `withAccess` (mode analyse, sans `write` :
// ouvrir une révision doit rester possible sur une analyse gelée — c'est ce qui la rouvre).
const lireVersion = (id: string) => prisma.analyse.findFirst({ where: { id }, select: { versionMajeure: true, versionMineure: true, statut: true, approuveLe: true, approbateurId: true } })

// GET /api/analyses/:id/revisions — historique des révisions (label EBIOS RM §3.4)
export const GET = withAccess({ org: { analyse: 'id' } }, async (_req, { analyse }) => {
  // Droit de lecture (rôle EFFECTIF) déjà vérifié par withAccess (droitLectureAnalyse) : 403 sinon.
  const id = analyse.id
  const v = await lireVersion(id)
  if (!v) return NextResponse.json({ error: 'Analyse introuvable' }, { status: 404 })

  const revisions = await prisma.revisionAnalyse.findMany({
    where: { analyseId: id },
    orderBy: { createdAt: 'desc' },
  })
  return NextResponse.json({
    version: formatVersion(v.versionMajeure, v.versionMineure),
    revisions,
  })
})

// POST /api/analyses/:id/revisions — enregistre une nouvelle révision x.y
export const POST = withAccess({ org: { analyse: 'id' }, rateLimit: { bucket: 'revisions' } }, async (req, { user, role: effRole, analyse }) => {
  const id = analyse.id
  const userId = user.id
  // F01 (CWE-863) : rôle EFFECTIF dans l'organisation de l'analyse, pas le rôle d'instance (résolu par withAccess).
  const v = await lireVersion(id)
  if (!v) return NextResponse.json({ error: 'Analyse introuvable' }, { status: 404 })
  // Suite N-1 (recette 2026-12-16) : sur une analyse approuvée, la nouvelle version annule l'approbation → réservée,
  // comme l'annulation, à qui peut approuver (`droitsApprobation`, A7, ADMIN compris), ou à
  // l'auteur quand aucun autre valideur n'existe (B2, journalisé) ; sinon, droit d'édition comme avant.
  const sessionEff = { id: userId, role: effRole }
  const editable = canEditAnalyse(sessionEff, analyse)
  const approuvee = estApprouvee(v.statut, !!v.approuveLe)
  const droits = approuvee ? await chargerDroitsApprobation(sessionEff, analyse) : null
  const peutApprouver = droits?.revenir ?? false
  if (!nouvelleVersionPermise(v.statut, v.approuveLe, { editable, peutApprouver })) {
    return approuvee
      ? NextResponse.json({ error: STATUT_APPROUVEE_RESERVE }, { status: 403 })
      : NextResponse.json({ error: 'Accès refusé — édition non autorisée' }, { status: 403 })
  }

  const body = await req.json().catch(() => ({}))
  const cycle = normalizeCycle(body.cycle)
  const note = body.note != null ? String(body.note).slice(0, 2000) : null
  // Ateliers concernés : entiers 1..5, dédoublonnés et triés.
  const rawAteliers: unknown[] = Array.isArray(body.ateliers) ? body.ateliers : []
  const ateliers: number[] = Array.from(new Set(
    rawAteliers
      .map((n) => Math.floor(Number(n)))
      .filter((n) => Number.isInteger(n) && n >= 1 && n <= 5)
  )).sort((a, b) => a - b)

  const { maj, min } = nextVersion(v.versionMajeure, v.versionMineure, cycle)
  const version = formatVersion(maj, min)

  // Réouverture d'une analyse gelée : une nouvelle version invalide l'acceptation
  // des risques résiduels et rend l'analyse de nouveau modifiable → statut « en attente ».
  const orgConfig = await getOrgConfig(analyse.organizationId).catch(() => null)
  const rouvreGel = analyseGelee(analyse.risquesResiduelsStatut, orgConfig?.gelApresAcceptationActive ?? false)
  const resetAcceptation = rouvreGel
    ? { risquesResiduelsStatut: 'EN_ATTENTE', risquesResiduelsPar: null, risquesResiduelsLe: null, risquesResiduelsCommentaire: null }
    : {}

  // Recette 2026-12-16 (KO-7) : la nouvelle version d'une analyse approuvée repasse EN_COURS (modifiable) et devra être
  // de nouveau soumise ; l'approbation de la version précédente reste tracée (ANALYSE_APPROVED et détails ci-dessous).
  const reouverture = reouvertureNouvelleVersion(v.statut, v.approuveLe)

  const [, revision] = await prisma.$transaction([
    prisma.analyse.update({
      where: { id },
      data: { versionMajeure: maj, versionMineure: min, updatedAt: new Date(), ...resetAcceptation, ...(reouverture ?? {}) },
    }),
    prisma.revisionAnalyse.create({
      data: { analyseId: id, version, cycle, note, ateliers, createdById: userId },
    }),
  ])

  await auditLog('ANALYSE_REVISED', {
    userId,
    targetId: id,
    targetType: 'analyse',
    ip: getClientIp(req),
    details: {
      version, cycle, ateliers,
      ...(reouverture ? { statutPrecedent: v.statut, approbateurPrecedent: v.approbateurId ?? null, approuveLePrecedent: v.approuveLe ?? null, ...(droits?.revenirSansAutreValideur ? { sansAutreValideur: true } : {}) } : {}),
    },
  })

  // A1 (rejeu v2 2026-12-16) : droits inchangés ; l'interface renvoie vers la liste si l'auteur de la nouvelle version
  // ne la voit plus (version EN_COURS non publiée, ni propriétaire ni partage : ex. RISK_MANAGER qui l'a rouverte).
  const visibleApres = canViewAnalyse(sessionEff, { userId: analyse.userId, accesUtilisateurs: analyse.accesUtilisateurs, statut: reouverture?.statut ?? v.statut })
  return NextResponse.json({ version, revision, visibleApres })
})
