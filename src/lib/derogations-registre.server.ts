// ─── Registre des dérogations : lignes visibles (page /derogations et GET /api/derogations?page=…) ──
// Dérogations de toutes les analyses accessibles (analyseWhereClause) OU autonomes d'une organisation visible,
// PLUS celles qui concernent le décideur (à trancher ou déjà tranchées) même sur une analyse qu'il ne lit pas
// (analyse EN_COURS, règle n° 63) — recette 2026-12-16, C-1. File de décision unique : chargerFileDerogations
// (badge de la navbar, registre, « À traiter »).
import { prisma } from '@/lib/prisma'
import { analyseWhereClause, type OrgScopeContext, type UserRole } from '@/lib/permissions'
import { getEffectiveRoleForOrg } from '@/lib/org-context.server'
import { getOrgConfig } from '@/lib/org-config.server'
import { canTrancherDerogation, DEROGATION_STATUTS_REVUE, type DerogationStatut } from '@/lib/derogation'
import { aTrancheDerogation, fusionnerRegistre, type RegistreRow } from '@/lib/derogations-registre'

/** Périmètre d'organisations de la file : `all` (super-admin non focalisé) ou liste d'organisations. */
export interface PerimetreDerogations { all: boolean; orgIds: string[] }

/** Ligne de la file : ligne du registre + organisation et dates d'attente (« À traiter »). */
export interface LigneDecideur extends RegistreRow {
  organizationId: string
  organisationNom: string
  createdAt: Date
  avisRssiLe: Date | null
  doubleRegardLe: Date | null
  prolongationDemandee: Date | null
  prolongations: unknown
}

const SELECT_DECIDEUR = {
  id: true, analyseId: true, organizationId: true, portee: true, referentiel: true, ref: true, intitule: true, statut: true, dateFin: true,
  demandeurId: true, avisRssiPar: true, doubleRegardPar: true, valideePar: true, rejeteePar: true, revoqueePar: true,
  createdAt: true, avisRssiLe: true, doubleRegardLe: true, prolongationDemandee: true, prolongations: true,
  analyse: { select: { nom: true } }, organization: { select: { nom: true } },
} as const

/**
 * Dérogations qui concernent `userId` dans le périmètre : à trancher (même règle que les transitions, rôle EFFECTIF dans
 * l'organisation de la dérogation, options de l'organisation) et, si `inclureTranchees`, déjà tranchées par lui.
 * Analyses en corbeille exclues ; organisations où le module est désactivé exclues.
 */
async function chargerConcernees(userId: string, role: UserRole, perimetre: PerimetreDerogations, inclureTranchees: boolean): Promise<{ aTrancher: LigneDecideur[]; tranchees: LigneDecideur[] }> {
  if (!perimetre.all && perimetre.orgIds.length === 0) return { aTrancher: [], tranchees: [] }
  const revue = { statut: { in: DEROGATION_STATUTS_REVUE } }
  const rows = await prisma.derogation.findMany({
    where: {
      ...(perimetre.all ? {} : { organizationId: { in: perimetre.orgIds } }),
      ...(inclureTranchees
        ? { OR: [revue, { avisRssiPar: userId }, { doubleRegardPar: userId }, { valideePar: userId }, { rejeteePar: userId }, { revoqueePar: userId }] }
        : revue),
      AND: [{ OR: [{ analyseId: null }, { analyse: { deletedAt: null } }] }],
    },
    orderBy: [{ statut: 'asc' }, { dateFin: 'asc' }, { createdAt: 'desc' }],
    select: SELECT_DECIDEUR,
  })
  // Configuration et rôle effectif résolus une fois par organisation.
  const parOrg = new Map<string, { actif: boolean; role: UserRole; petiteStructure: boolean; secondeLigneActive: boolean }>()
  for (const orgId of new Set(rows.map(r => r.organizationId))) {
    const cfg = await getOrgConfig(orgId)
    parOrg.set(orgId, {
      actif: !!cfg?.derogationsActive,
      role: (await getEffectiveRoleForOrg(userId, role, orgId)) ?? 'LECTEUR',
      petiteStructure: !!cfg?.petiteStructure,
      secondeLigneActive: cfg?.secondeLigneActive !== false,
    })
  }
  const aTrancher: LigneDecideur[] = []
  const tranchees: LigneDecideur[] = []
  for (const d of rows) {
    const o = parOrg.get(d.organizationId)
    if (!o?.actif) continue
    const ligne: LigneDecideur = {
      id: d.id, analyseId: d.analyseId, analyseNom: d.analyseId ? (d.analyse?.nom ?? '—') : null,
      portee: d.portee, referentiel: d.referentiel, ref: d.ref, intitule: d.intitule, statut: d.statut,
      dateFin: d.dateFin ? d.dateFin.toISOString() : null,
      organizationId: d.organizationId, organisationNom: d.organization?.nom ?? '',
      createdAt: d.createdAt, avisRssiLe: d.avisRssiLe, doubleRegardLe: d.doubleRegardLe,
      prolongationDemandee: d.prolongationDemandee, prolongations: d.prolongations,
    }
    const rbac = { statut: d.statut as DerogationStatut, demandeurId: d.demandeurId, avisRssiPar: d.avisRssiPar }
    if (canTrancherDerogation({ id: userId, role: o.role }, rbac, o)) aTrancher.push(ligne)
    else if (inclureTranchees && aTrancheDerogation(userId, d)) tranchees.push(ligne)
  }
  return { aTrancher, tranchees }
}

/** File de décision de `userId` : dérogations qui attendent SON avis / sa validation. Source unique du badge, du registre et de « À traiter ». */
export async function chargerFileDerogations(userId: string, role: UserRole, perimetre: PerimetreDerogations): Promise<LigneDecideur[]> {
  return (await chargerConcernees(userId, role, perimetre, false)).aTrancher
}

/** Périmètre de la file à partir de la portée d'organisation (organisation active et sous-arbre). */
export function perimetreDeScope(scope: OrgScopeContext): PerimetreDerogations {
  return { all: !!scope.isSuperAdmin, orgIds: scope.visibleOrgIds }
}

export async function chargerRegistreDerogations(userId: string, role: UserRole, scope: OrgScopeContext): Promise<RegistreRow[]> {
  const analyses = await prisma.analyse.findMany({
    where: analyseWhereClause(userId, role, scope),
    select: { id: true, nom: true },
  })
  const byId = new Map(analyses.map(a => [a.id, a.nom]))
  const orgLevel = scope.isSuperAdmin
    ? { analyseId: null }
    : { analyseId: null, organizationId: { in: scope.visibleOrgIds } }
  const derogations = await prisma.derogation.findMany({
    where: { OR: [{ analyseId: { in: analyses.map(a => a.id) } }, orgLevel] },
    orderBy: [{ statut: 'asc' }, { dateFin: 'asc' }, { createdAt: 'desc' }],
    select: { id: true, analyseId: true, portee: true, referentiel: true, ref: true, intitule: true, statut: true, dateFin: true },
  })
  const visibles: RegistreRow[] = derogations.map(d => ({
    id: d.id,
    analyseId: d.analyseId,
    analyseNom: d.analyseId ? (byId.get(d.analyseId) ?? '—') : null,
    portee: d.portee,
    referentiel: d.referentiel,
    ref: d.ref,
    intitule: d.intitule,
    statut: d.statut,
    dateFin: d.dateFin ? d.dateFin.toISOString() : null,
  }))
  const { aTrancher, tranchees } = await chargerConcernees(userId, role, perimetreDeScope(scope), true)
  const versLigne = (l: LigneDecideur): RegistreRow => ({ id: l.id, analyseId: l.analyseId, analyseNom: l.analyseNom, portee: l.portee, referentiel: l.referentiel, ref: l.ref, intitule: l.intitule, statut: l.statut, dateFin: l.dateFin })
  return fusionnerRegistre(visibles, [...aTrancher, ...tranchees].map(versLigne))
}
