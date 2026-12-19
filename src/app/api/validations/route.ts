import { NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { withAccess } from '@/lib/with-access.server'
import { getAnalyseScope, roleSurRessource } from '@/lib/org-context.server'
import { etatsCiblesQualite, peutTrancherLot, type EtatCibleQualite } from '@/lib/double-validation.server'
import { demandeVisible, estCibleQualite, MOTIFS_REVUE, type CibleQualite } from '@/lib/double-validation'
import { demandesVisibles } from '@/lib/validations-a-faire.server'
import { getOrgConfig } from '@/lib/org-config.server'
import { actionQuatreYeuxDeCible, quatreYeuxCouvre } from '@/lib/quatre-yeux-config'
import { etapesValidationQualite, motifNonDecidable } from '@/lib/qualite-demande'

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

/**
 * GET /api/validations — demandes de double validation des organisations VISIBLES (EN_ATTENTE par défaut ;
 * `?statut=toutes` = les 100 dernières). Filtrées par droits : seules celles que l'utilisateur a émises, a tranchées ou
 * peut trancher (rôle effectif dans l'organisation de la demande, `peutTrancherLot` : configuration une fois par
 * organisation, analyses en une requête) sont renvoyées. En plus, une demande qualité (VALIDATION_4_YEUX, REVUE_DONNEE)
 * portant sur une analyse ou un de ses risques n'est listée que si l'utilisateur peut voir l'analyse (canViewAnalyse,
 * rôle effectif dans son organisation) ou en est le demandeur (`demandesVisibles`, règle partagée avec
 * GET /api/actions?mine=1). Chaque demande indique si l'utilisateur peut la trancher ou l'annuler.
 */
export const GET = withAccess({ org: 'none' }, async (req, { user }) => {
  const scope = await getAnalyseScope(user.id, user.role)
  const orgIds = scope.scope.isSuperAdmin && scope.scope.visibleOrgIds.length === 0 ? null : scope.scope.visibleOrgIds
  const toutes = req.nextUrl.searchParams.get('statut') === 'toutes'
  const demandes = await prisma.demandeValidation.findMany({
    where: { ...(orgIds ? { organizationId: { in: orgIds } } : {}), ...(toutes ? {} : { statut: 'EN_ATTENTE' }) },
    orderBy: { createdAt: 'desc' }, take: 500,
  })
  // Rôle effectif mémorisé par organisation.
  const roles = new Map<string, Awaited<ReturnType<typeof roleSurRessource>>>()
  const roleDans = async (orgId: string) => {
    if (!roles.has(orgId)) roles.set(orgId, await roleSurRessource(user.id, user.role, orgId))
    return roles.get(orgId)!
  }
  // Visibilité qualité (analyse visible), puis droits : émise, tranchée ou tranchable par l'utilisateur.
  // Statut des analyses lues au passage (recette 2026-12-16 KO-O7a), sans seconde requête.
  const statutsAnalyse = new Map<string, string>()
  const lisibles = await demandesVisibles(demandes, user.id, user.role, roleDans, statutsAnalyse)
  const habilites = await peutTrancherLot(lisibles, roleDans, user.id)
  const evaluees = lisibles.map((d, i) => ({ d, habilite: habilites[i] }))
  const visibles = evaluees.filter(x => demandeVisible(x.d, user.id, x.habilite)).slice(0, 100)
  const ids = [...new Set(visibles.map(x => x.d).flatMap(d => [d.demandeurId, d.valideurId].filter((x): x is string => !!x)))]
  const noms = new Map((await prisma.user.findMany({ where: { id: { in: ids } }, select: { id: true, name: true, email: true } })).map(u => [u.id, u.name || u.email]))
  // Audit UX B1 : « Étape n/total » et mention « quatre yeux » selon la configuration EFFECTIVE de l'organisation de la
  // demande (lue une fois par organisation, seulement pour les validations qualité).
  const orgsQualite = [...new Set(visibles.filter(x => x.d.type === 'VALIDATION_4_YEUX').map(x => x.d.organizationId))]
  const cfgs = new Map(await Promise.all(orgsQualite.map(async o => [o, await getOrgConfig(o)] as const)))
  // Recette 2026-12-16 B-K6 / D-6 : périmètre RÉEL par objet (exigeQuatreYeux) et valideurs déjà comptés, chargés par
  // (organisation, type de cible) en une requête chacun.
  const groupes = new Map<string, { org: string; type: CibleQualite; ids: string[] }>()
  for (const { d } of visibles) {
    const g = detailGolden(d.type, d.payload)
    if (d.type !== 'VALIDATION_4_YEUX' || d.statut !== 'EN_ATTENTE' || !g.cibleType || !estCibleQualite(g.cibleType) || !cfgs.has(d.organizationId)) continue
    const cle = `${d.organizationId}|${g.cibleType}`
    const gr = groupes.get(cle) ?? { org: d.organizationId, type: g.cibleType, ids: [] }
    gr.ids.push(d.cibleId)
    groupes.set(cle, gr)
  }
  const etats = new Map<string, EtatCibleQualite>()
  await Promise.all([...groupes.values()].map(async gr => {
    for (const [id, e] of await etatsCiblesQualite(gr.type, gr.ids, gr.org, cfgs.get(gr.org)!)) etats.set(`${gr.org}|${gr.type}|${id}`, e)
  }))
  const etatDe = (d: { organizationId: string; cibleId: string }, golden: ReturnType<typeof detailGolden>) => etats.get(`${d.organizationId}|${golden.cibleType}|${d.cibleId}`)
  const perimetre = (d: { type: string; organizationId: string; cibleId: string }, golden: ReturnType<typeof detailGolden>): { etapes: number | null; quatreYeux: boolean | null } => {
    const cfg = cfgs.get(d.organizationId)
    if (d.type !== 'VALIDATION_4_YEUX' || !cfg || !golden.cibleType || !estCibleQualite(golden.cibleType)) return { etapes: null, quatreYeux: null }
    const quatreYeux = quatreYeuxCouvre(cfg, actionQuatreYeuxDeCible(golden.cibleType))
    const quatreYeuxRequis = etatDe(d, golden)?.quatreYeuxRequis ?? false
    return { etapes: etapesValidationQualite({ etape: golden.etape === 2 ? 2 : 1, quatreYeuxRequis }), quatreYeux }
  }
  const lignes = visibles.map(({ d, habilite }) => {
    const estDemandeur = d.demandeurId === user.id
    const golden = detailGolden(d.type, d.payload)
    // Valideur déjà compté (étape 1) ou analyse non validable : « Approuver » n'est pas proposé, motif lisible (le serveur
    // refuserait en 409). Une REVUE_DONNEE sur une analyse non validable suit la même règle que « Mes actions »
    // (validationsAFaire) : non proposée, pour que les deux écrans comptent pareil.
    const motif = (d.type === 'VALIDATION_4_YEUX' || d.type === 'REVUE_DONNEE') && d.statut === 'EN_ATTENTE' && !estDemandeur && habilite
      ? motifNonDecidable({ userId: user.id, dejaComptes: etatDe(d, golden)?.dejaComptes ?? [], statutAnalyse: golden.cibleType === 'ANALYSE' ? statutsAnalyse.get(d.cibleId) ?? null : null }) : null
    const peutDecider = d.statut === 'EN_ATTENTE' && !estDemandeur && habilite && !motif
    return {
      id: d.id, type: d.type, libelle: d.libelle, statut: d.statut, createdAt: d.createdAt, decideLe: d.decideLe, motifDecision: d.motifDecision,
      commentaire: typeof (d.payload as Record<string, unknown>)?.commentaire === 'string' ? (d.payload as Record<string, string>).commentaire : null,
      ...golden,
      ...perimetre(d, golden),
      demandeur: noms.get(d.demandeurId) ?? null, valideur: d.valideurId ? noms.get(d.valideurId) ?? null : null,
      peutDecider, motifNonDecidable: motif, peutAnnuler: d.statut === 'EN_ATTENTE' && estDemandeur,
    }
  })
  return NextResponse.json({ demandes: lignes, enAttente: lignes.filter(l => l.peutDecider).length })
})
