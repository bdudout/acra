/**
 * org-context.server.ts — Résolution SERVEUR du contexte d'organisation
 * (multi-organisation). S'appuie sur la logique pure de `org-context.ts`.
 *
 * Côté serveur uniquement : lit les appartenances en base, l'organisation active
 * (cookie `acra_org`), et produit le `OrgScopeContext` consommé par
 * `analyseWhereClause(userId, role, ctx)`.
 *
 * Rétrocompatible : si l'utilisateur n'a qu'une appartenance (instance mono-org),
 * le contexte couvre simplement son organisation racine.
 */

import { cookies } from 'next/headers'
import type { Prisma } from '@prisma/client'
import { prisma } from '@/lib/prisma'
import { ancetresDepuisChemin } from '@/lib/changement-role'
import { isAdminRole, type UserRole, type OrgScopeContext } from '@/lib/permissions'
import {
  visibleOrgIds,
  subtreeIds,
  appartenanceCouvrante,
  roleEffectifDansOrg,
  type Membership,
  type OrgNode,
} from '@/lib/org-context'

export const ACTIVE_ORG_COOKIE = 'acra_org'

/** Contexte d'organisation résolu pour une requête : appartenances + périmètre visible (org active/sous-arbre). */
export interface ResolvedOrgContext {
  /** Appartenances de l'utilisateur (organisation + rôle + portée). */
  memberships: (Membership & { nom: string })[]
  /** Organisation active retenue (ou null si aucune appartenance). */
  activeOrgId: string | null
  /** Rôle EFFECTIF dans l'organisation active (rôle d'appartenance). */
  role: UserRole | null
  /** Organisations visibles (nœud actif + descendants si portée SUBTREE). */
  visibleOrgIds: string[]
  /** Niveau instance : voit toutes les organisations. */
  isSuperAdmin: boolean
  /** Vue d'instance NON restreinte (super-administrateur qui n'a pas choisi une organisation parmi plusieurs). */
  vueInstance: boolean
}

const ORG_NODE_SELECT = { id: true, path: true, parentId: true } as const

/**
 * Charge UNIQUEMENT les organisations utiles à une décision d'accès (audit 2026-09-30,
 * T12) : celles des appartenances, leurs sous-arbres pour une portée SUBTREE, et les
 * organisations `extraIds` (cible). Auparavant, chaque appel chargeait TOUTES les
 * organisations de l'instance (coût croissant avec chaque inscription démo).
 * Les fonctions pures (`visibleOrgIds`, `subtreeIds`, `isInSubtree`) n'ont besoin
 * que de ces nœuds : un nœud absent ne peut être ni visible ni couvert.
 */
async function loadRelevantOrgs(memberRows: { organizationId: string; scope: string }[], extraIds: string[] = []): Promise<OrgNode[]> {
  const ids = [...new Set([...memberRows.map(m => m.organizationId), ...extraIds.filter(Boolean)])]
  if (ids.length === 0) return []
  const base = await prisma.organization.findMany({ where: { id: { in: ids } }, select: ORG_NODE_SELECT })
  const subtreeRootIds = new Set(memberRows.filter(m => m.scope === 'SUBTREE').map(m => m.organizationId))
  const roots = base.filter(o => subtreeRootIds.has(o.id))
  if (roots.length === 0) return base
  const descendants = await prisma.organization.findMany({
    where: { OR: roots.map(r => ({ path: { startsWith: r.path } })) },
    select: ORG_NODE_SELECT,
  })
  const byId = new Map<string, OrgNode>()
  for (const o of [...base, ...descendants]) byId.set(o.id, { id: o.id, path: o.path, parentId: o.parentId })
  return [...byId.values()]
}

/**
 * Résout le contexte d'organisation d'un utilisateur. `instanceRole` est le rôle
 * porté par la session (User.role) — sert à détecter le SUPER_ADMIN.
 * `requestedOrgId` force une organisation active (sinon : cookie puis principale).
 */
export async function resolveOrgContext(
  userId: string,
  instanceRole: UserRole,
  requestedOrgId?: string | null,
): Promise<ResolvedOrgContext> {
  const isSuperAdmin = instanceRole === 'SUPER_ADMIN'

  const memberRows = await prisma.orgMembership.findMany({
    where: { userId },
    select: { organizationId: true, role: true, scope: true, organization: { select: { nom: true } } },
    orderBy: { createdAt: 'asc' },
  })
  // SUPER_ADMIN : périmètre = toute l'instance (ou le sous-arbre focalisé) → toutes les orgs ;
  // sinon seulement les organisations de ses appartenances (T12).
  const allOrgs = isSuperAdmin
    ? await prisma.organization.findMany({ select: ORG_NODE_SELECT })
    : await loadRelevantOrgs(memberRows)

  const memberships: (Membership & { nom: string })[] = memberRows.map(m => ({
    organizationId: m.organizationId,
    role: m.role as UserRole,
    scope: m.scope as Membership['scope'],
    nom: m.organization?.nom ?? '',
  }))

  const orgs: OrgNode[] = allOrgs.map(o => ({ id: o.id, path: o.path, parentId: o.parentId }))

  // Organisation active : cookie si non précisée explicitement.
  const cookieStore = await cookies()
  const cookieOrg = requestedOrgId ?? cookieStore.get(ACTIVE_ORG_COOKIE)?.value ?? null

  // SUPER_ADMIN : « toutes les organisations » par défaut, ou FOCALISE une org (drill-down)
  // si le cookie pointe vers une organisation valide → périmètre = sous-arbre de cette org.
  // Une SEULE organisation : elle est active d'office (rien à choisir), sans restreindre la vue d'instance —
  // les comptes et analyses sans organisation restent visibles.
  if (isSuperAdmin) {
    const unique = orgs.length === 1 ? orgs[0].id : null
    const active = unique ?? (cookieOrg && orgs.some(o => o.id === cookieOrg) ? cookieOrg : null)
    const node = active ? orgs.find(o => o.id === active) : null
    return {
      memberships,
      activeOrgId: active,
      role: 'SUPER_ADMIN',
      visibleOrgIds: node ? subtreeIds(orgs, node.path) : orgs.map(o => o.id),
      isSuperAdmin: true,
      vueInstance: !!unique || !active,
    }
  }

  if (memberships.length === 0) {
    // Aucune appartenance : ne voit rien (sécurité).
    return { memberships, activeOrgId: null, role: null, visibleOrgIds: [], isSuperAdmin: false, vueInstance: false }
  }

  // Ensemble ACCESSIBLE = union des portées des appartenances (NODE ou SUBTREE).
  const accessible = new Set<string>()
  for (const m of memberships) visibleOrgIds(m, orgs).forEach(id => accessible.add(id))

  // Organisation active : cookie si accessible (permet la focalisation d'une sous-entité
  // par un membre « groupe » SUBTREE), sinon l'appartenance principale.
  const activeId = cookieOrg && accessible.has(cookieOrg) ? cookieOrg : memberships[0].organizationId
  const activeNode = orgs.find(o => o.id === activeId)
  // Périmètre = sous-arbre de l'org active, restreint à l'accessible.
  const visible = activeNode ? subtreeIds(orgs, activeNode.path).filter(id => accessible.has(id)) : [activeId]

  // Rôle effectif : appartenance directe sur l'org active, sinon SUBTREE de l'ancêtre le plus proche.
  const covering = appartenanceCouvrante(activeId, memberships, orgs)

  return {
    memberships,
    activeOrgId: activeId,
    role: covering?.role ?? 'LECTEUR',
    visibleOrgIds: visible,
    isSuperAdmin: false,
    vueInstance: false,
  }
}

/**
 * Rôle EFFECTIF d'un utilisateur dans une organisation DONNÉE (pas l'org active) :
 * appartenance directe sur l'org, sinon appartenance SUBTREE de l'ancêtre le plus proche,
 * sinon `null` (aucun accès). SUPER_ADMIN → 'SUPER_ADMIN'. Sert aux routes ciblant
 * un orgId en PARAMÈTRE (A01/CWE-863) : le gate doit refléter le rôle DANS cet org,
 * pas le rôle d'instance ni celui de l'organisation active.
 */
export async function getEffectiveRoleForOrg(userId: string, instanceRole: UserRole, orgId: string): Promise<UserRole | null> {
  if (instanceRole === 'SUPER_ADMIN') return 'SUPER_ADMIN'
  const memberRows = await prisma.orgMembership.findMany({ where: { userId }, select: { organizationId: true, role: true, scope: true } })
  // Seuls l'org cible et les orgs des appartenances sont nécessaires (pas les sous-arbres) — T12.
  const orgs: OrgNode[] = await prisma.organization.findMany({
    where: { id: { in: [orgId, ...memberRows.map(m => m.organizationId)] } },
    select: ORG_NODE_SELECT,
  })
  return (appartenanceCouvrante(orgId, memberRows, orgs)?.role as UserRole | undefined) ?? null
}

/**
 * Rôle à appliquer à une RESSOURCE trouvée dans le périmètre visible (contrôle, mission, risque,
 * KRI…) : rôle EFFECTIF dans l'organisation DE LA RESSOURCE, jamais celui de l'organisation active
 * (CWE-863, 2026-10-16 : un ADMIN « sous-arbre » de A, LECTEUR direct d'une filiale C, pouvait
 * modifier les ressources de C). Aucune appartenance couvrante → LECTEUR (moindre privilège).
 */
export async function roleSurRessource(userId: string, instanceRole: UserRole, resourceOrgId: string): Promise<UserRole> {
  return (await getEffectiveRoleForOrg(userId, instanceRole, resourceOrgId)) ?? 'LECTEUR'
}

/**
 * Ensemble des organisations accessibles à un utilisateur, UNION de toutes ses
 * appartenances (NODE → l'org ; SUBTREE → l'org + descendants). Sert au contrôle
 * d'accès à une analyse par id (au-delà de la seule organisation active).
 * SUPER_ADMIN → `all: true` (toutes).
 */
export async function getAccessibleOrgIds(userId: string, instanceRole: UserRole): Promise<{ all: boolean; ids: string[] }> {
  if (instanceRole === 'SUPER_ADMIN') return { all: true, ids: [] }
  const memberRows = await prisma.orgMembership.findMany({ where: { userId }, select: { organizationId: true, scope: true } })
  const orgs: OrgNode[] = await loadRelevantOrgs(memberRows)
  const set = new Set<string>()
  for (const m of memberRows) {
    visibleOrgIds({ organizationId: m.organizationId, role: 'ANALYSTE', scope: m.scope as Membership['scope'] }, orgs)
      .forEach(id => set.add(id))
  }
  return { all: false, ids: [...set] }
}

/**
 * Clause WHERE des COMPTES partageant le périmètre d'organisation du demandeur (annuaire
 * d'invitation, partage d'analyse) : membres d'une organisation qui lui est accessible, ou membres
 * « sous-arbre » d'un ancêtre de celle-ci (ils y ont déjà accès). Jamais une organisation sœur ni
 * un autre client. SUPER_ADMIN → `{}` (vue instance) ; aucune organisation → `null` (aucun compte).
 */
export async function comptesDuPerimetreWhere(userId: string, instanceRole: UserRole): Promise<Prisma.UserWhereInput | null> {
  const { all, ids } = await getAccessibleOrgIds(userId, instanceRole)
  if (all) return {}
  if (ids.length === 0) return null
  const orgs = await prisma.organization.findMany({ where: { id: { in: ids } }, select: { id: true, path: true } })
  const ancetres = [...new Set(orgs.flatMap(o => ancetresDepuisChemin(o.path, o.id)))]
  return {
    memberships: {
      some: {
        OR: [
          { organizationId: { in: ids } },
          ...(ancetres.length ? [{ organizationId: { in: ancetres }, scope: 'SUBTREE' as const }] : []),
        ],
      },
    },
  }
}

/**
 * Clause WHERE pour charger UNE analyse par id en respectant l'isolation
 * multi-organisation : l'analyse doit appartenir à une organisation accessible,
 * OU être partagée explicitement avec l'utilisateur (collaboration inter-organisations
 * volontaire). En être propriétaire ne suffit PAS : un compte détaché de l'organisation
 * perd ses analyses (audit 2026-12-23). SUPER_ADMIN : aucun filtre d'organisation.
 */
export async function analyseAccessWhere(userId: string, instanceRole: UserRole, id: string): Promise<Record<string, unknown>> {
  const { all, ids } = await getAccessibleOrgIds(userId, instanceRole)
  if (all) return { id }
  return {
    id,
    OR: [
      { organizationId: { in: ids } },
      { accesUtilisateurs: { some: { userId } } },
    ],
  }
}

/**
 * Raccourci pour les vues : rôle EFFECTIF (dans l'org active ; LECTEUR sans appartenance) + portée prête pour
 * `analyseWhereClause(userId, role, scope)`, et organisation active (pour créer).
 */
export async function getAnalyseScope(userId: string, instanceRole: UserRole): Promise<{
  role: UserRole
  activeOrgId: string | null
  scope: OrgScopeContext
  memberships: (Membership & { nom: string })[]
}> {
  const ctx = await resolveOrgContext(userId, instanceRole)
  // Un SUPER_ADMIN qui a CHOISI une organisation voit son périmètre restreint (drill-down) ;
  // sinon il voit tout (isSuperAdmin), y compris quand l'instance n'a qu'une organisation.
  const noOrgRestriction = ctx.isSuperAdmin && ctx.vueInstance
  return {
    // Sans appartenance : moindre privilège, jamais le rôle d'instance (posable par un ADMIN d'organisation).
    role: ctx.role ?? 'LECTEUR',
    activeOrgId: ctx.activeOrgId,
    scope: { visibleOrgIds: ctx.visibleOrgIds, isSuperAdmin: noOrgRestriction },
    memberships: ctx.memberships,
  }
}

/**
 * Nombre de membres d'une organisation. Sert à détecter une organisation
 * MONO-UTILISATEUR (cabinet libéral) pour laquelle le principe des quatre-yeux
 * est impossible → auto-validation autorisée (voir `canAutoValidateAnalyse`).
 * Une analyse sans organizationId (héritage) est traitée comme non mono-org (0).
 */
export async function countOrgMembers(organizationId: string | null | undefined): Promise<number> {
  if (!organizationId) return 0
  return prisma.orgMembership.count({ where: { organizationId } })
}

/**
 * Organisations que l'utilisateur ADMINISTRE (rôle EFFECTIF administrateur : appartenance
 * ADMIN, sur le nœud ou un ancêtre SUBTREE). SUPER_ADMIN → toutes.
 * Audit 2026-10-01 (T25) : plusieurs routes d'administration (comptes, corbeille,
 * journal) vérifiaient le rôle ADMIN GLOBAL puis travaillaient sur TOUTES les
 * organisations visibles — y compris celles où l'utilisateur n'est que LECTEUR.
 */
export async function getAdminOrgIds(userId: string, instanceRole: UserRole): Promise<{ all: boolean; ids: string[] }> {
  if (instanceRole === 'SUPER_ADMIN') return { all: true, ids: [] }
  const memberRows = await prisma.orgMembership.findMany({ where: { userId }, select: { organizationId: true, role: true, scope: true } })
  if (!memberRows.some(m => isAdminRole(m.role as UserRole))) return { all: false, ids: [] }
  const memberships = memberRows as Membership[]
  const orgs = await loadRelevantOrgs(memberRows)
  // Rôle EFFECTIF : une filiale où l'administrateur du groupe a une appartenance plus proche non ADMIN est exclue.
  const accessibles = new Set(memberships.flatMap(m => visibleOrgIds(m, orgs)))
  return { all: false, ids: [...accessibles].filter(id => { const r = roleEffectifDansOrg(id, memberships, orgs); return !!r && isAdminRole(r) }) }
}

/**
 * Périmètre d'ADMINISTRATION courant : SUPER_ADMIN → périmètre de focalisation habituel
 * (toute l'instance, ou l'organisation focalisée) ; sinon organisations visibles dans le
 * contexte actif ∩ organisations administrées (T25).
 */
export async function getAdminScope(userId: string, instanceRole: UserRole): Promise<{ all: boolean; orgIds: string[]; activeOrgId: string | null }> {
  const s = await getAnalyseScope(userId, instanceRole)
  if (instanceRole === 'SUPER_ADMIN') return { all: s.scope.isSuperAdmin === true, orgIds: s.scope.visibleOrgIds, activeOrgId: s.activeOrgId }
  const admin = new Set((await getAdminOrgIds(userId, instanceRole)).ids)
  return { all: false, orgIds: s.scope.visibleOrgIds.filter(id => admin.has(id)), activeOrgId: s.activeOrgId }
}

/**
 * Organisations que l'utilisateur ne pourra PLUS atteindre une fois ses appartenances directes à `retirees` supprimées
 * (sous-arbres compris). SUPER_ADMIN → aucune.
 */
export async function orgsPerduesApresRetrait(userId: string, instanceRole: UserRole, retirees: readonly string[]): Promise<string[]> {
  if (instanceRole === 'SUPER_ADMIN') return []
  const rows = (await prisma.orgMembership.findMany({ where: { userId }, select: { organizationId: true, role: true, scope: true } })) as Membership[]
  const orgs = await loadRelevantOrgs(rows)
  const restantes = new Set(rows.filter(m => !retirees.includes(m.organizationId)).flatMap(m => visibleOrgIds(m, orgs)))
  return [...new Set(rows.flatMap(m => visibleOrgIds(m, orgs)))].filter(id => !restantes.has(id))
}
