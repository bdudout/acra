import { NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { withAccess } from '@/lib/with-access.server'
import { getAnalyseScope, roleSurRessource } from '@/lib/org-context.server'
import { peutTrancher } from '@/lib/double-validation.server'
import { estCibleQualite, MOTIFS_REVUE } from '@/lib/double-validation'
import { canViewAnalyse } from '@/lib/permissions'

export const dynamic = 'force-dynamic'

/** Donnée golden : type de cible, étape (VALIDATION_4_YEUX) et motif (REVUE_DONNEE) lus dans le payload. */
function detailGolden(type: string, payload: unknown): { cibleType: string | null; etape: number | null; motifSignalement: string | null } {
  if (type !== 'VALIDATION_4_YEUX' && type !== 'REVUE_DONNEE') return { cibleType: null, etape: null, motifSignalement: null }
  const p = (payload && typeof payload === 'object' ? payload : {}) as Record<string, unknown>
  return {
    cibleType: estCibleQualite(p.cibleType) ? p.cibleType : null,
    etape: type === 'VALIDATION_4_YEUX' ? (p.etape === 2 ? 2 : 1) : null,
    motifSignalement: type === 'REVUE_DONNEE' && typeof p.motif === 'string' && (MOTIFS_REVUE as readonly string[]).includes(p.motif) ? p.motif : null,
  }
}

type DemandeLue = { type: string; cibleId: string; payload: unknown; demandeurId: string }
/** Analyse visée par une demande qualité (cible ANALYSE ou RISQUE), sinon null. */
function analyseVisee(d: DemandeLue, analyseDuRisque: Map<string, string>): string | null | undefined {
  if (d.type !== 'VALIDATION_4_YEUX' && d.type !== 'REVUE_DONNEE') return null
  const cibleType = ((d.payload && typeof d.payload === 'object' ? d.payload : {}) as Record<string, unknown>).cibleType
  if (cibleType === 'ANALYSE') return d.cibleId
  if (cibleType === 'RISQUE') return analyseDuRisque.get(d.cibleId) // undefined : risque disparu → masqué
  return null
}

/** Filtre de visibilité des demandes qualité sur une analyse (risques et analyses chargés en une requête chacun). */
async function demandesVisibles<D extends DemandeLue>(demandes: D[], userId: string, instanceRole: Parameters<typeof roleSurRessource>[1], roleDans: (orgId: string) => Promise<Parameters<typeof roleSurRessource>[1]>): Promise<D[]> {
  const estQualite = (d: D) => d.type === 'VALIDATION_4_YEUX' || d.type === 'REVUE_DONNEE'
  const cibleTypeDe = (d: D) => ((d.payload && typeof d.payload === 'object' ? d.payload : {}) as Record<string, unknown>).cibleType
  const risqueIds = [...new Set(demandes.filter(d => estQualite(d) && cibleTypeDe(d) === 'RISQUE' && d.demandeurId !== userId).map(d => d.cibleId))]
  const analyseDuRisque = new Map(risqueIds.length ? (await prisma.risque.findMany({ where: { id: { in: risqueIds } }, select: { id: true, analyseId: true } })).map(r => [r.id, r.analyseId]) : [])
  const aControler = demandes.filter(d => d.demandeurId !== userId && analyseVisee(d, analyseDuRisque) !== null)
  if (aControler.length === 0) return demandes
  const analyseIds = [...new Set(aControler.map(d => analyseVisee(d, analyseDuRisque)).filter((x): x is string => !!x))]
  const analyses = analyseIds.length ? await prisma.analyse.findMany({
    where: { id: { in: analyseIds } },
    select: { id: true, organizationId: true, userId: true, statut: true, deletedAt: true, accesUtilisateurs: { select: { userId: true, permission: true } } },
  }) : []
  const vues = new Set<string>()
  for (const a of analyses) {
    if (a.deletedAt) continue
    const role = a.organizationId ? await roleDans(a.organizationId) : instanceRole
    if (canViewAnalyse({ id: userId, role }, { userId: a.userId, accesUtilisateurs: a.accesUtilisateurs, statut: a.statut })) vues.add(a.id)
  }
  return demandes.filter(d => {
    if (d.demandeurId === userId) return true
    const id = analyseVisee(d, analyseDuRisque)
    return id === null || (id !== undefined && vues.has(id))
  })
}

/**
 * GET /api/validations — demandes de double validation des organisations VISIBLES (EN_ATTENTE par défaut ;
 * `?statut=toutes` = les 100 dernières). Chaque demande indique si l'utilisateur peut la trancher ou l'annuler.
 * Une demande qualité (VALIDATION_4_YEUX, REVUE_DONNEE) portant sur une analyse ou un de ses risques n'est listée que
 * si l'utilisateur peut voir l'analyse (canViewAnalyse, rôle effectif dans son organisation) ou en est le demandeur.
 */
export const GET = withAccess({ org: 'none' }, async (req, { user }) => {
  const scope = await getAnalyseScope(user.id, user.role)
  const orgIds = scope.scope.isSuperAdmin && scope.scope.visibleOrgIds.length === 0 ? null : scope.scope.visibleOrgIds
  const toutes = req.nextUrl.searchParams.get('statut') === 'toutes'
  const demandes = await prisma.demandeValidation.findMany({
    where: { ...(orgIds ? { organizationId: { in: orgIds } } : {}), ...(toutes ? {} : { statut: 'EN_ATTENTE' }) },
    orderBy: { createdAt: 'desc' }, take: 100,
  })
  const ids = [...new Set(demandes.flatMap(d => [d.demandeurId, d.valideurId].filter((x): x is string => !!x)))]
  const noms = new Map((await prisma.user.findMany({ where: { id: { in: ids } }, select: { id: true, name: true, email: true } })).map(u => [u.id, u.name || u.email]))
  const roles = new Map<string, Awaited<ReturnType<typeof roleSurRessource>>>()
  const roleDans = async (orgId: string) => {
    if (!roles.has(orgId)) roles.set(orgId, await roleSurRessource(user.id, user.role, orgId))
    return roles.get(orgId)!
  }
  const visibles = await demandesVisibles(demandes, user.id, user.role, roleDans)
  const lignes = await Promise.all(visibles.map(async d => {
    await roleDans(d.organizationId)
    const estDemandeur = d.demandeurId === user.id
    const peutDecider = d.statut === 'EN_ATTENTE' && !estDemandeur && await peutTrancher(d, roles.get(d.organizationId)!, user.id)
    return {
      id: d.id, type: d.type, libelle: d.libelle, statut: d.statut, createdAt: d.createdAt, decideLe: d.decideLe, motifDecision: d.motifDecision,
      commentaire: typeof (d.payload as Record<string, unknown>)?.commentaire === 'string' ? (d.payload as Record<string, string>).commentaire : null,
      ...detailGolden(d.type, d.payload),
      demandeur: noms.get(d.demandeurId) ?? null, valideur: d.valideurId ? noms.get(d.valideurId) ?? null : null,
      peutDecider, peutAnnuler: d.statut === 'EN_ATTENTE' && estDemandeur,
    }
  }))
  return NextResponse.json({ demandes: lignes, enAttente: lignes.filter(l => l.peutDecider).length })
})
