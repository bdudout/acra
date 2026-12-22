// ─── Demandes de validation visibles et à traiter (page Validations, « Mes actions » G5a) ────────────────────────────
// `demandesVisibles` : règle unique de visibilité d'une demande qualité (VALIDATION_4_YEUX, REVUE_DONNEE) portant sur une
// analyse ou un de ses risques — listée seulement si l'utilisateur peut voir l'analyse (canViewAnalyse, rôle effectif
// dans son organisation) ou en est le demandeur. Partagée par GET /api/validations et GET /api/actions?mine=1.
// `validationsAFaire` : demandes EN_ATTENTE des organisations données qui reviennent à l'utilisateur (lib/mes-actions,
// doitTraiterDemande + peutTrancher, rôle effectif dans l'organisation de la demande), hors demandes non décidables
// (`motifNonDecidable` : valideur déjà compté, analyse non validable — VALIDATION_4_YEUX comme REVUE_DONNEE).
import type { DemandeValidation } from '@prisma/client'
import { prisma } from '@/lib/prisma'
import { roleSurRessource } from '@/lib/org-context.server'
import { etatsCiblesQualite, peutTrancher } from '@/lib/double-validation.server'
import { getOrgConfig } from '@/lib/org-config.server'
import { estCibleQualite } from '@/lib/double-validation'
import { motifNonDecidable } from '@/lib/qualite-demande'
import { canViewAnalyse, type UserRole } from '@/lib/permissions'
import { doitTraiterDemande, LIEN_VALIDATIONS, type ValidationAFaire } from '@/lib/mes-actions'

type DemandeLue = { type: string; cibleId: string; payload: unknown; demandeurId: string }

const estQualite = (d: DemandeLue) => d.type === 'VALIDATION_4_YEUX' || d.type === 'REVUE_DONNEE'
const cibleTypeDe = (d: DemandeLue) => ((d.payload && typeof d.payload === 'object' ? d.payload : {}) as Record<string, unknown>).cibleType

/** Analyse visée par une demande qualité (cible ANALYSE ou RISQUE), sinon null ; undefined : risque disparu (masqué). */
function analyseVisee(d: DemandeLue, analyseDuRisque: Map<string, string>): string | null | undefined {
  if (!estQualite(d)) return null
  const cibleType = cibleTypeDe(d)
  if (cibleType === 'ANALYSE') return d.cibleId
  if (cibleType === 'RISQUE') return analyseDuRisque.get(d.cibleId)
  return null
}

/**
 * Filtre de visibilité des demandes qualité sur une analyse (risques et analyses chargés en une requête chacun).
 * `statutsAnalyse` (facultatif) reçoit le statut des analyses lues (demandes d'autrui), pour ne pas les relire.
 */
export async function demandesVisibles<D extends DemandeLue>(demandes: D[], userId: string, instanceRole: UserRole, roleDans: (orgId: string) => Promise<UserRole>, statutsAnalyse?: Map<string, string>): Promise<D[]> {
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
    statutsAnalyse?.set(a.id, a.statut)
    const role = a.organizationId ? await roleDans(a.organizationId) : instanceRole
    if (canViewAnalyse({ id: userId, role }, { userId: a.userId, accesUtilisateurs: a.accesUtilisateurs, statut: a.statut })) vues.add(a.id)
  }
  return demandes.filter(d => {
    if (d.demandeurId === userId) return true
    const id = analyseVisee(d, analyseDuRisque)
    return id === null || (id !== undefined && vues.has(id))
  })
}

/** Taille d'un lot de lecture, nombre maximal de demandes retenues, borne dure de demandes lues. */
export const VALIDATIONS_LOT = 100
export const VALIDATIONS_A_FAIRE_MAX = 100
export const VALIDATIONS_LUES_MAX = 1000

/**
 * Demandes EN_ATTENTE des organisations `orgIds` (et d'elles seules) qui reviennent à l'utilisateur : valideur désigné
 * ou non désignées, et qu'il a le droit de trancher ; jamais les siennes. Les plus récentes d'abord. Lecture par lots
 * (curseur) jusqu'à VALIDATIONS_A_FAIRE_MAX retenues ou épuisement, sans dépasser VALIDATIONS_LUES_MAX lues : un lot
 * de demandes non tranchables ne masque pas les suivantes.
 */
export async function validationsAFaire(userId: string, instanceRole: UserRole, orgIds: string[]): Promise<ValidationAFaire[]> {
  if (!orgIds.length) return []
  const roles = new Map<string, UserRole>()
  const roleDans = async (orgId: string) => {
    if (!roles.has(orgId)) roles.set(orgId, await roleSurRessource(userId, instanceRole, orgId))
    return roles.get(orgId)!
  }
  const out: ValidationAFaire[] = []
  // Statut des analyses visées, lu par `demandesVisibles` (KO-O7a) : une analyse non validable rend la demande non décidable.
  const statutsAnalyse = new Map<string, string>()
  let lues = 0
  let curseur: string | null = null
  while (out.length < VALIDATIONS_A_FAIRE_MAX && lues < VALIDATIONS_LUES_MAX) {
    const take = Math.min(VALIDATIONS_LOT, VALIDATIONS_LUES_MAX - lues)
    const lot: DemandeValidation[] = await prisma.demandeValidation.findMany({
      where: { organizationId: { in: orgIds }, statut: 'EN_ATTENTE', demandeurId: { not: userId }, OR: [{ valideurId: userId }, { valideurId: null }] },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }], take,
      ...(curseur ? { cursor: { id: curseur }, skip: 1 } : {}),
    })
    lues += lot.length
    // Défense en profondeur : rien hors des organisations demandées, même si la requête était élargie.
    const visibles = await demandesVisibles(lot.filter(d => orgIds.includes(d.organizationId)), userId, instanceRole, roleDans, statutsAnalyse)
    const dejaComptes = await valideursDejaComptes(visibles)
    for (const d of visibles) {
      if (out.length >= VALIDATIONS_A_FAIRE_MAX) break
      // Recette 2026-12-16 D-6 : le valideur de l'étape 1 ne peut pas trancher l'étape 2 (le serveur refuserait en 409) ;
      // KO-O7a : ni une demande quatre yeux sur une analyse non validable (EN_COURS, REJETE, ARCHIVE…), même règle que
      // GET /api/validations. Limites connues 1.0.6 : même règle pour une REVUE_DONNEE sur une analyse non validable.
      const statutAnalyse = estQualite(d) && cibleTypeDe(d) === 'ANALYSE' ? statutsAnalyse.get(d.cibleId) ?? null : null
      if (motifNonDecidable({ userId, dejaComptes: dejaComptes.get(d.id) ?? [], statutAnalyse })) continue
      const peut = await peutTrancher(d, await roleDans(d.organizationId), userId)
      if (doitTraiterDemande(d, userId, peut)) out.push({ id: d.id, type: d.type, libelle: d.libelle, createdAt: d.createdAt, lien: LIEN_VALIDATIONS })
    }
    if (lot.length < take) break
    curseur = lot[lot.length - 1].id
  }
  return out
}

/**
 * Valideurs déjà comptés (étape 1) de chaque demande VALIDATION_4_YEUX du lot (clé = id de la demande) : une lecture de
 * configuration par organisation et une requête par (organisation, type de cible).
 */
async function valideursDejaComptes(demandes: readonly DemandeValidation[]): Promise<Map<string, string[]>> {
  const groupes = new Map<string, { org: string; type: Parameters<typeof etatsCiblesQualite>[0]; demandes: DemandeValidation[] }>()
  for (const d of demandes) {
    const cibleType = cibleTypeDe(d)
    if (d.type !== 'VALIDATION_4_YEUX' || !estCibleQualite(cibleType)) continue
    const cle = `${d.organizationId}|${cibleType}`
    const g = groupes.get(cle) ?? { org: d.organizationId, type: cibleType, demandes: [] }
    g.demandes.push(d)
    groupes.set(cle, g)
  }
  const out = new Map<string, string[]>()
  const cfgs = new Map<string, Awaited<ReturnType<typeof getOrgConfig>>>()
  for (const g of groupes.values()) {
    if (!cfgs.has(g.org)) cfgs.set(g.org, await getOrgConfig(g.org))
    const etats = await etatsCiblesQualite(g.type, g.demandes.map(d => d.cibleId), g.org, cfgs.get(g.org)!)
    for (const d of g.demandes) out.set(d.id, etats.get(d.cibleId)?.dejaComptes ?? [])
  }
  return out
}
