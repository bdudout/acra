import { NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { getAnalyseScope } from '@/lib/org-context.server'
import { getOrgConfig } from '@/lib/org-config.server'
import { requireSession } from '@/lib/route-guard.server'
import { withAccess } from '@/lib/with-access.server'
import { indexPublishedRisks, mapAnalyseRisques, republicationRegistre } from '@/lib/risk-publication'
import { cleanAppetitConfig } from '@/lib/appetit'
import { instantaneRegistre, patchQualiteSurEdition } from '@/lib/double-validation'
import { quatreYeuxCouvre } from '@/lib/quatre-yeux-config'
import { annulerDemandesRegistreObsoletes, demanderAcceptationRegistre } from '@/lib/double-validation.server'
import { auditLog, getClientIp } from '@/lib/logger'
import { peutEcrireRegistreRisques } from '@/lib/permissions'

export const dynamic = 'force-dynamic'

// GET /api/risk-items/publish — analyses APPROUVÉES de l'org active, publiables
// vers le registre (avec nombre de risques et nombre déjà publiés).
// Sans organisation active : liste vide (pas d'erreur) → session seule, org active résolue ici.
export async function GET() {
  const g = await requireSession()
  if (g.error) return g.error
  const { activeOrgId: orgId } = await getAnalyseScope(g.user.id, g.user.role)
  if (!orgId) return NextResponse.json({ analyses: [] })
  const orgConfig = await getOrgConfig(orgId)
  if (!orgConfig.registreRisquesActive) return NextResponse.json({ analyses: [] })

  const analyses = await prisma.analyse.findMany({
    where: { organizationId: orgId, statut: 'APPROUVE', deletedAt: null },
    orderBy: [{ approuveLe: 'desc' }],
    select: { id: true, nom: true, organisation: true, approuveLe: true, _count: { select: { risques: true } } },
  })
  // Combien de risques de chaque analyse sont déjà présents dans le registre.
  const publies = await prisma.riskItem.groupBy({
    by: ['sourceId'],
    where: { organizationId: orgId, provenance: 'ACRA', sourceType: 'analyse', sourceId: { not: null } },
    _count: true,
  })
  const risqueIdsParAnalyse = analyses.length
    ? await prisma.risque.findMany({ where: { analyseId: { in: analyses.map(a => a.id) } }, select: { id: true, analyseId: true } })
    : []
  const publiedSourceIds = new Set(publies.map(p => p.sourceId))
  const dejaParAnalyse = new Map<string, number>()
  for (const r of risqueIdsParAnalyse) {
    if (publiedSourceIds.has(r.id)) dejaParAnalyse.set(r.analyseId, (dejaParAnalyse.get(r.analyseId) ?? 0) + 1)
  }

  return NextResponse.json({
    analyses: analyses.map(a => ({
      id: a.id, nom: a.nom, organisation: a.organisation, approuveLe: a.approuveLe,
      risquesCount: a._count.risques, dejaPublies: dejaParAnalyse.get(a.id) ?? 0,
    })),
  })
}

// POST /api/risk-items/publish { analyseId } — publie les risques d'une analyse
// APPROUVÉE dans le registre. Idempotent : upsert par (provenance, sourceType, sourceId).
export const POST = withAccess({ org: 'active', rateLimit: { bucket: 'risk-items' } }, async (req, { user, role: userRole, orgId }) => {
  const userId = user.id
  // Rôle EFFECTIF dans l'organisation active (pas le rôle d'instance) → A01/CWE-863.
  if (!peutEcrireRegistreRisques(userRole)) return NextResponse.json({ error: 'forbidden' }, { status: 403 })
  const orgConfig = await getOrgConfig(orgId)
  if (!orgConfig.registreRisquesActive) return NextResponse.json({ error: 'Module non activé' }, { status: 403 })

  const body = await req.json().catch(() => ({}))
  const analyseId = typeof body.analyseId === 'string' ? body.analyseId : ''
  if (!analyseId) return NextResponse.json({ error: 'analyse_requise' }, { status: 400 })

  const analyse = await prisma.analyse.findFirst({
    where: { id: analyseId, organizationId: orgId, deletedAt: null },
    select: { id: true, nom: true, organisation: true, statut: true, risques: {
      select: { id: true, nom: true, description: true, gravite: true, vraisemblance: true, graviteResiduelle: true, vraisemblanceResiduelle: true, domaine: true },
    } },
  })
  if (!analyse) return NextResponse.json({ error: 'analyse_introuvable' }, { status: 404 })
  if (analyse.statut !== 'APPROUVE') return NextResponse.json({ error: 'analyse_non_approuvee' }, { status: 400 })

  const appetit = cleanAppetitConfig(orgConfig.appetitRisque)
  const dvRegistre = quatreYeuxCouvre(orgConfig, 'ACCEPTATION_RISQUE_REGISTRE')
  const items = mapAnalyseRisques(analyse.risques, { id: analyse.id, nom: analyse.nom, organisation: analyse.organisation })

  // Verrou transactionnel par organisation + analyse : deux publications
  // concurrentes ne peuvent plus toutes deux lire « source absente » avant
  // createMany. Les doublons historiques éventuels sont signalés, pas écrasés.
  const sourceIds = items.map(i => i.sourceId).filter((s): s is string => !!s)
  const result = await prisma.$transaction(async (tx) => {
    // Le verrou est libéré automatiquement au commit/rollback, y compris en cas
    // d'erreur. Deux entiers hashés ne servent qu'à sélectionner la clé du verrou.
    await tx.$queryRaw`SELECT pg_advisory_xact_lock(hashtext(${orgId}), hashtext(${analyseId}))::text`
    const existants = sourceIds.length
      ? await tx.riskItem.findMany({
          where: { organizationId: orgId, provenance: 'ACRA', sourceType: 'analyse', sourceId: { in: sourceIds } },
        })
      : []
    const { idParSource, duplicateSourceIds } = indexPublishedRisks(existants)
    if (duplicateSourceIds.length) return { conflict: true as const, crees: 0, maj: 0, aDemander: [], recotes: [] }
    const parId = new Map(existants.map(e => [e.id, e]))

    const aCreer = items.filter(i => !idParSource.has(i.sourceId))
    const aMettreAJour = items.filter(i => idParSource.has(i.sourceId))
    if (aCreer.length) {
      await tx.riskItem.createMany({ data: aCreer.map(item => ({ ...item, organizationId: orgId })) })
    }
    // Rafraîchir libellés et cotations, en préservant le statut et la famille TIC décidés dans le registre — sauf, quatre
    // yeux couvrant l'acceptation du registre, un risque ACCEPTE re-coté hors appétit : il repasse EVALUE et une demande
    // est ouverte (même règle que la saisie directe, decisionAcceptationRegistre), sinon la republication contournerait
    // le contrôle d'appétit.
    // Donnée golden (G2d) : un risque validé dont les libellés ou cotations republiés changent redescend en BROUILLON.
    const aDemander: { id: string; intitule: string; etat: ReturnType<typeof instantaneRegistre> }[] = []
    const recotes: { id: string; etat: ReturnType<typeof instantaneRegistre> }[] = []
    await Promise.all(aMettreAJour.map(item => {
      const id = idParSource.get(item.sourceId)!
      const base = parId.get(id)!
      const r = republicationRegistre(item, base, dvRegistre, appetit)
      const etat = instantaneRegistre({ graviteResiduelle: r.data.graviteResiduelle, vraisemblanceResiduelle: r.data.vraisemblanceResiduelle, taxonomieCode: base.taxonomieCode })
      if (r.demander) aDemander.push({ id, intitule: r.data.intitule, etat })
      else if (dvRegistre) recotes.push({ id, etat })
      return tx.riskItem.update({ where: { id }, data: { ...r.data, ...patchQualiteSurEdition(base.statutQualite, base, r.data) } })
    }))
    return { conflict: false as const, crees: aCreer.length, maj: aMettreAJour.length, aDemander, recotes }
  }, { timeout: 30_000 })
  if (result.conflict) return NextResponse.json({ error: 'publication_source_dupliquee' }, { status: 409 })
  const { crees, maj } = result
  const ip = getClientIp(req)
  for (const x of result.aDemander) await demanderAcceptationRegistre({ organizationId: orgId, cibleId: x.id, libelle: x.intitule, etat: x.etat, demandeurId: userId, demandeurRole: userRole, ip })
  // Une demande en attente portant sur l'ancienne cotation est annulée (cible_modifiee).
  for (const x of result.recotes) await annulerDemandesRegistreObsoletes(x.id, x.etat, { userId, userRole, ip })
  await auditLog('ORGANIZATION_CONFIG_UPDATED', { userId, userRole, ip, details: { scope: 'risk-item', action: 'publish', analyseId, crees, maj, demandes: result.aDemander.length } })
  return NextResponse.json({ ok: true, crees, maj, total: items.length, demandesValidation: result.aDemander.length })
})
