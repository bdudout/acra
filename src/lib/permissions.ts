/**
 * permissions.ts — Helpers centralisés pour le contrôle d'accès RBAC
 *
 * Matrice des droits :
 * ┌─────────────────────────────┬─────────┬──────────┬──────────────┬──────┬───────┐
 * │ Action                      │ LECTEUR │ ANALYSTE │ RISK_MANAGER │ RSSI │ ADMIN │
 * ├─────────────────────────────┼─────────┼──────────┼──────────────┼──────┼───────┤
 * │ Voir ses analyses           │ ✅      │ ✅       │ ✅           │ ✅   │ ✅    │
 * │ Voir analyses partagées     │ ✅      │ ✅       │ ✅           │ ✅   │ ✅    │
 * │ Créer une analyse           │ ❌      │ ✅       │ ❌           │ ❌   │ ✅    │
 * │ Éditer une analyse          │ ❌      │ ✅(own)  │ ❌           │ ❌   │ ✅    │
 * │ Soumettre pour approbation  │ ❌      │ ✅       │ ❌           │ ❌   │ ✅    │
 * │ Approuver / Rejeter         │ ❌      │ ❌       │ ✅           │ ✅   │ ✅    │
 * │ Gérer les accès             │ ❌      │ ✅(own)  │ ❌           │ ❌   │ ✅    │
 * │ Administrer les utilisateurs│ ❌      │ ❌       │ ❌           │ ❌   │ ✅    │
 * └─────────────────────────────┴─────────┴──────────┴──────────────┴──────┴───────┘
 *
 * Les accès granulaires par analyse peuvent étendre ces droits :
 *  - LECTURE     → peut voir l'analyse (sans pouvoir éditer)
 *  - EDITION     → peut éditer l'analyse (même si LECTEUR global)
 *  - APPROBATION → peut approuver (utilisé pour les Risk Managers sur une analyse spécifique)
 */

/** Rôle d'un utilisateur (RBAC) — d'instance ou d'appartenance à une organisation ; voir la matrice en tête de fichier. */
export type UserRole = 'LECTEUR' | 'ANALYSTE' | 'RISK_MANAGER' | 'RSSI' | 'ADMIN' | 'SUPER_ADMIN' | 'DIRECTION_METIER' | 'AUDITEUR' | 'CONTROLEUR' | 'METIER' | 'CONFORMITE' | 'DPO'
/** Permission granulaire accordée à un utilisateur sur une analyse : lecture, édition ou approbation. */
export type AnalysePermission = 'LECTURE' | 'EDITION' | 'APPROBATION'

/** Utilisateur de session pour le calcul des droits (id + rôle). */
export interface SessionUser {
  id: string
  role: UserRole
}

/** Données de propriété/partage d'une analyse (propriétaire + accès granulaires) pour décider des droits. */
export interface AnalyseOwnership {
  userId: string          // propriétaire
  accesUtilisateurs?: {   // accès granulaires
    userId: string
    permission: AnalysePermission
  }[]
  /** Statut de l'analyse : quand il est fourni, la lecture globale suit la règle de la liste (n° 63). */
  statut?: string
}

/**
 * Statuts « publiés » : visibles par les rôles de lecture globale du dispositif sans être
 * propriétaire ni destinataire d'un partage. Même ensemble pour la liste (`analyseWhereClause`)
 * et la vue unitaire (`canViewAnalyse`) — n° 63. Un brouillon (EN_COURS) ou une analyse
 * archivée restent réservés au propriétaire, aux partages et à l'administrateur.
 */
export const STATUTS_ANALYSE_PUBLIES = ['SOUMIS', 'APPROUVE', 'REJETE', 'TERMINE'] as const

// ─── Droits globaux ──────────────────────────────────────────────────────────

/** Rôle « administrateur » (d'organisation OU d'instance). */
export function isAdminRole(role: UserRole): boolean {
  return role === 'ADMIN' || role === 'SUPER_ADMIN'
}

/** Peut gérer le registre des traitements (RoPA — RGPD art. 30) : DPO ou ADMIN. */
export function canManageRopa(role: UserRole): boolean {
  return role === 'DPO' || isAdminRole(role)
}

/**
 * Peut DÉFINIR les dispositifs de 2ᵉ ligne de défense (plan de contrôle permanent,
 * KRI, campagnes de contrôle). En plus de RISK_MANAGER / RSSI / admin, inclut les
 * rôles DÉDIÉS à la 2ᵉ ligne : CONTROLEUR (« définit et exécute les contrôles
 * permanents ») et CONFORMITE (pilote les référentiels et la gouvernance associée).
 * Helper CENTRAL : les 3 modules (controles, kri, campagnes) délèguent ici pour
 * rester cohérents (cf. correctif #125).
 */
/** Options d'organisation qui gouvernent la définition des dispositifs de 2ᵉ ligne. */
export interface OptionsDefinition { secondeLigneActive?: boolean; auditeurHorsDefinition?: boolean }

/** Extrait de la configuration résolue de l'organisation (`getOrgConfig`) les options de définition. */
export function optionsDefinition(cfg: OptionsDefinition): OptionsDefinition {
  return { secondeLigneActive: cfg.secondeLigneActive, auditeurHorsDefinition: cfg.auditeurHorsDefinition }
}

export function peutDefinir2eLigne(role: UserRole, opts?: OptionsDefinition): boolean {
  // Mode « ligne unique » (org non régulée, 2ᵉ ligne désactivée) : la 1ʳᵉ ligne
  // réalise elle-même la définition ; ouvert à tout rôle sauf le lecteur — et sauf
  // l'auditeur si l'organisation préserve l'indépendance de la 3ᵉ ligne (n° 64, option).
  if (opts?.secondeLigneActive === false) return role !== 'LECTEUR' && !(opts.auditeurHorsDefinition && role === 'AUDITEUR')
  return isAdminRole(role) || role === 'RISK_MANAGER' || role === 'RSSI'
    || role === 'CONTROLEUR' || role === 'CONFORMITE'
}

/**
 * Lecture GLOBALE (transverse, en lecture seule) du dispositif de risque. Les rôles
 * de 2ᵉ et 3ᵉ ligne de défense doivent pouvoir CONSULTER l'ensemble du dispositif
 * (analyses soumises/approuvées, cockpit de pilotage) pour exercer leur mission —
 * sans droit d'écriture. En plus des gouvernants (admin/RM/RSSI/DIRECTION_METIER) :
 * CONTROLEUR, CONFORMITE, DPO (2ᵉ ligne) et AUDITEUR (3ᵉ ligne — « lecture globale
 * sur l'ensemble du dispositif »). Helper CENTRAL : `canViewAnalyse` (vue unitaire),
 * `analyseWhereClause` (liste) et `buildNav` (pilotage) délèguent ici pour rester
 * cohérents — corrige l'asymétrie liste↔unitaire (#126). N'accorde AUCUNE écriture.
 */
export function hasGlobalReadDispositif(role: UserRole): boolean {
  return isAdminRole(role) || role === 'RISK_MANAGER' || role === 'RSSI' || role === 'DIRECTION_METIER'
    || role === 'CONTROLEUR' || role === 'CONFORMITE' || role === 'DPO' || role === 'AUDITEUR'
}

// ─── Petite structure : cumul des rôles ─────────────────────────────────────
// Option d'organisation (`OrganizationConfig.petiteStructure`) : quand une seule personne porte la
// sécurité et les risques, un compte RSSI ou gestionnaire des risques exerce AUSSI les deux autres
// rôles (RSSI, gestionnaire des risques, analyste). Le quatre-yeux, matériellement impossible, est
// alors relâché sur ces points et chaque cumul est journalisé par les routes. La direction métier
// (validation des dérogations, acceptation des risques résiduels) n'est jamais cumulée.

/** Rôles cumulables en petite structure. */
/**
 * Rôles attribuables par un administrateur (sous-entités, création de compte, membres d'organisation, SSO, import CSV) :
 * tous les rôles hors SUPER_ADMIN (réglage d'instance). SOURCE UNIQUE — le contrôle de type ci-dessous échoue si un rôle
 * est ajouté à UserRole sans être classé ici.
 */
export const ROLES_ATTRIBUABLES = [
  'LECTEUR', 'METIER', 'DPO', 'CONFORMITE', 'CONTROLEUR', 'AUDITEUR',
  'ANALYSTE', 'DIRECTION_METIER', 'RISK_MANAGER', 'RSSI', 'ADMIN',
] as const satisfies readonly Exclude<UserRole, 'SUPER_ADMIN'>[]
export type RoleAttribuable = (typeof ROLES_ATTRIBUABLES)[number]
type _RolesExhaustifs = Exclude<UserRole, 'SUPER_ADMIN' | RoleAttribuable> extends never ? true : never
const _rolesExhaustifs: _RolesExhaustifs = true
void _rolesExhaustifs
export function estRoleAttribuable(role: unknown): role is RoleAttribuable {
  return typeof role === 'string' && (ROLES_ATTRIBUABLES as readonly string[]).includes(role)
}

export const ROLES_CUMULABLES: readonly UserRole[] = ['RSSI', 'RISK_MANAGER']
export interface OptionsStructure { petiteStructure?: boolean }

/**
 * Le rôle `role` exerce-t-il le rôle `cible` (identité, ou cumul en petite structure) ? En petite
 * structure, RSSI et gestionnaire des risques exercent ces deux rôles et celui d'analyste ;
 * l'administrateur (souvent la même personne, qui gère aussi les comptes) exerce RSSI et
 * gestionnaire des risques — il crée et approuve déjà les analyses par ailleurs.
 */
export function exerceRole(role: UserRole, cible: UserRole, opts?: OptionsStructure): boolean {
  if (role === cible) return true
  if (!opts?.petiteStructure) return false
  if (ROLES_CUMULABLES.includes(role)) return ROLES_CUMULABLES.includes(cible) || cible === 'ANALYSTE'
  return role === 'ADMIN' && ROLES_CUMULABLES.includes(cible)
}

/** L'utilisateur peut créer de nouvelles analyses */
export function canCreateAnalyse(user: SessionUser, opts?: OptionsStructure): boolean {
  return exerceRole(user.role, 'ANALYSTE', opts) || isAdminRole(user.role)
}

/**
 * L'utilisateur peut accéder à l'espace /admin scopé à SON organisation (gestion des
 * comptes de son périmètre, corbeille) — ADMIN ou SUPER_ADMIN. Les réglages d'INSTANCE
 * (SMTP, SSO, politique mdp, organisations, démo) et l'audit restent réservés au
 * SUPER_ADMIN (contrôle propre dans chaque route/page). Un ADMIN ne voit jamais les
 * autres organisations ni ne crée de SUPER_ADMIN.
 */
export function canAdmin(user: SessionUser): boolean {
  return isAdminRole(user.role)
}

/** Réglages/vues d'INSTANCE (SMTP, SSO, politique mdp, audit, organisations, démo) — SUPER_ADMIN. */
export function canAdminInstance(user: SessionUser): boolean {
  return user.role === 'SUPER_ADMIN'
}

/** L'utilisateur peut gérer les organisations (niveau instance) — SUPER_ADMIN uniquement */
export function canManageOrganizations(user: SessionUser): boolean {
  return user.role === 'SUPER_ADMIN'
}

/** L'utilisateur peut accéder à la page de configuration (lecture) */
export function canConfigurer(user: SessionUser): boolean {
  return user.role === 'ANALYSTE' || user.role === 'RISK_MANAGER' || user.role === 'RSSI' || isAdminRole(user.role)
}

/** L'utilisateur peut modifier les échelles (gravité, vraisemblance, matrice) — ADMIN uniquement */
export function canEditConfig(user: SessionUser): boolean {
  return isAdminRole(user.role)
}

// ─── Droits sur une analyse spécifique ───────────────────────────────────────

/** Calcule la permission effective sur une analyse pour un utilisateur donné */
function getEffectivePermission(
  user: SessionUser,
  analyse: AnalyseOwnership
): AnalysePermission | null {
  // Admin (organisation ou instance) : accès total
  if (isAdminRole(user.role)) return 'APPROBATION'

  // Propriétaire : accès total (sauf approbation de sa propre analyse)
  if (analyse.userId === user.id) return 'EDITION'

  // Accès granulaire explicite
  const acces = analyse.accesUtilisateurs?.find(a => a.userId === user.id)
  if (acces) return acces.permission

  // Risk Manager peut voir toutes les analyses soumises (accès LECTURE implicite)
  // mais on ne peut pas le déterminer ici sans le statut — géré dans getAnalysesAccessibles

  return null
}

/** L'utilisateur peut visualiser l'analyse */
export function canViewAnalyse(user: SessionUser, analyse: AnalyseOwnership): boolean {
  if (getEffectivePermission(user, analyse) !== null) return true
  // Lecture globale du dispositif (2ᵉ/3ᵉ ligne + gouvernance) — inclut AUDITEUR (#126) :
  // analyses publiées seulement, comme la liste (n° 63). Sans statut fourni : comportement historique.
  if (!hasGlobalReadDispositif(user.role)) return false
  return analyse.statut === undefined || (STATUTS_ANALYSE_PUBLIES as readonly string[]).includes(analyse.statut)
}

/**
 * L'utilisateur peut ACCEPTER (ou refuser) les risques résiduels d'une analyse
 * (acceptation du risque, portée globale). Réservé à la DIRECTION_METIER (et aux
 * administrateurs), et uniquement si la fonctionnalité est activée dans la config.
 * Pur → testé unitairement.
 */
export function canAcceptResidualRisks(user: SessionUser, featureActive: boolean): boolean {
  if (!featureActive) return false
  return user.role === 'DIRECTION_METIER' || isAdminRole(user.role)
}

/**
 * Rôle GOUVERNANT une action sur une analyse (#130). Les routes `analyses/[id]/*`
 * doivent gater sur le rôle EFFECTIF de l'utilisateur DANS L'ORGANISATION de
 * l'analyse — pas sur son rôle d'INSTANCE (`User.role`), qui peut être plus élevé
 * que son appartenance et contournerait alors le RBAC d'org (même classe que #124 /
 * CWE-863 : autorisation calculée au mauvais niveau de rôle).
 *   - analyse SANS organisation (héritée/legacy) → rôle d'instance (rétrocompat) ;
 *   - analyse AVEC organisation → rôle d'appartenance effectif (`membershipRole`),
 *     ou `LECTEUR` si l'accès provient de la propriété/du partage sans appartenance
 *     (les droits liés à la propriété et aux accès granulaires sont gérés à part par
 *     `canEditAnalyse`/`canSubmitAnalyse`/etc.).
 * Pur → testable sans DB (la résolution en base est faite par `getEffectiveRoleForOrg`).
 */
export function resolveAnalyseRole(
  instanceRole: UserRole,
  organizationId: string | null | undefined,
  membershipRole: UserRole | null,
): UserRole {
  if (!organizationId) return instanceRole
  return membershipRole ?? 'LECTEUR'
}

/** L'utilisateur peut modifier les ateliers de l'analyse */
export function canEditAnalyse(user: SessionUser, analyse: AnalyseOwnership): boolean {
  if (isAdminRole(user.role)) return true
  // Le propriétaire peut éditer
  if (analyse.userId === user.id) return user.role === 'ANALYSTE'
  // Accès granulaire EDITION
  const perm = getEffectivePermission(user, analyse)
  return perm === 'EDITION' || perm === 'APPROBATION'
}

/** L'utilisateur peut soumettre l'analyse pour approbation */
export function canSubmitAnalyse(user: SessionUser, analyse: AnalyseOwnership, opts?: OptionsStructure): boolean {
  if (isAdminRole(user.role)) return true
  return analyse.userId === user.id && exerceRole(user.role, 'ANALYSTE', opts)
}

/** L'utilisateur peut approuver ou rejeter l'analyse */
export function canApproveAnalyse(user: SessionUser, analyse: AnalyseOwnership, opts?: OptionsStructure): boolean {
  // ADMIN/SUPER_ADMIN : override conservé (flux mono-admin TPE — un cabinet d'une
  // seule personne ne peut pas créer un « 2e compte » pour approuver). L'éventuelle
  // auto-approbation ADMIN est journalisée (`selfApproval`) côté route d'approbation.
  if (isAdminRole(user.role)) return true
  if (user.role !== 'RISK_MANAGER' && user.role !== 'RSSI') return false
  // Séparation des tâches / quatre-yeux (#120, A01 / CWE-863) : un RISK_MANAGER ou
  // RSSI ne peut PAS approuver sa PROPRE analyse (maker ≠ checker), même s'il
  // dispose d'un accès APPROBATION. C'est le différenciateur « approbation à deux
  // niveaux » — il doit être appliqué au niveau du code, pas seulement documenté.
  // Petite structure : aucun second valideur n'existe — l'auteur approuve (journalisé `selfApproval`).
  if (analyse.userId === user.id && !opts?.petiteStructure) return false
  // Risk Manager / RSSI : peut approuver s'il a un accès APPROBATION ou s'il a accès global
  const acces = analyse.accesUtilisateurs?.find(a => a.userId === user.id)
  // Sans accès granulaire restrictif, ils peuvent approuver toutes les analyses soumises
  return !acces || acces.permission === 'APPROBATION'
}

/**
 * Auto-validation en organisation MONO-UTILISATEUR (cabinet libéral : notaire,
 * médecin, expert-comptable…). Dans une organisation d'une seule personne, le
 * principe des quatre-yeux est matériellement impossible (aucun second compte
 * pour approuver) : on autorise alors le propriétaire, s'il a l'autorité
 * d'approbation, à valider directement son analyse (EN_COURS → APPROUVE), l'action
 * étant journalisée comme auto-validation. Dès qu'un 2e membre existe
 * (`orgMemberCount > 1`), la séparation des tâches (#120) reprend et cette voie
 * est fermée. Pur → testable sans DB (le comptage est fait côté serveur).
 */
export function canAutoValidateAnalyse(user: SessionUser, analyse: AnalyseOwnership, orgMemberCount: number, opts?: OptionsStructure): boolean {
  // Petite structure : le RSSI / gestionnaire des risques valide directement sa propre analyse,
  // quel que soit le nombre de membres (les autres ne disposent pas de l'autorité d'approbation).
  if (opts?.petiteStructure) return analyse.userId === user.id && canApproveAnalyse(user, analyse, opts)
  // Exactement 1 membre : ni 0 (org inconnue / analyse héritée sans org → on
  // n'offre pas l'auto-validation), ni ≥2 (quatre-yeux possible → SoD #120).
  if (orgMemberCount !== 1) return false
  if (analyse.userId !== user.id) return false
  return canApproveAnalyse(user, analyse, opts)
}

/** L'utilisateur peut gérer les accès (inviter des collaborateurs) */
export function canManageAccess(user: SessionUser, analyse: AnalyseOwnership): boolean {
  if (isAdminRole(user.role)) return true
  return analyse.userId === user.id
}

// ─── Filtre analyses accessibles ─────────────────────────────────────────────

/**
 * Retourne la clause WHERE Prisma pour ne récupérer que les analyses
 * auxquelles l'utilisateur a accès.
 */
/** Contexte d'organisation pour le filtrage multi-organisation. */
export interface OrgScopeContext {
  /** Organisations visibles (nœud actif + descendants si portée SUBTREE). */
  visibleOrgIds: string[]
  /** Niveau instance : aucune restriction d'organisation. */
  isSuperAdmin?: boolean
}

/**
 * Clause WHERE Prisma restreignant les analyses visibles par un utilisateur :
 * exclut la corbeille, applique le périmètre d'organisation, puis ouvre selon le
 * rôle (admin = tout le périmètre ; lecture globale = propres+partagées+soumises/
 * approuvées/rejetées ; sinon propres+partagées uniquement).
 */
export function analyseWhereClause(userId: string, role: UserRole, orgCtx?: OrgScopeContext) {
  // Les analyses en corbeille (soft delete) sont masquées de toutes les vues
  // courantes — seul le module admin « Récupération » les requête séparément.
  const notDeleted = { deletedAt: null }
  // Filtre d'organisation (multi-organisation) : restreint au périmètre visible.
  // `isSuperAdmin` du contexte ⇒ aucune restriction (vue « toutes organisations »).
  // Un SUPER_ADMIN qui FOCALISE une organisation a isSuperAdmin=false + visibleOrgIds
  // ciblés → le filtre s'applique (drill-down). Absent ⇒ pas de filtre (mono-org).
  const orgFilter =
    orgCtx && !orgCtx.isSuperAdmin
      ? { organizationId: { in: orgCtx.visibleOrgIds } }
      : {}

  if (isAdminRole(role)) {
    // Admin d'organisation : tout son périmètre. SUPER_ADMIN : tout (orgFilter vide).
    return { ...notDeleted, ...orgFilter }
  }
  if (hasGlobalReadDispositif(role)) {
    // Lecture globale du dispositif (gouvernance + 2ᵉ/3ᵉ ligne : CONTROLEUR,
    // CONFORMITE, DPO, AUDITEUR) : propres + partagées + soumises/approuvées/
    // rejetées → la LISTE est cohérente avec la vue unitaire (#126). Lecture seule.
    return {
      ...notDeleted,
      ...orgFilter,
      OR: [
        { userId },
        { accesUtilisateurs: { some: { userId } } },
        ...STATUTS_ANALYSE_PUBLIES.map(statut => ({ statut })),
      ],
    }
  }
  // LECTEUR et ANALYSTE : propres analyses + partagées
  return {
    ...notDeleted,
    ...orgFilter,
    OR: [
      { userId },
      { accesUtilisateurs: { some: { userId } } },
    ],
  }
}

// ─── Labels pour l'UI ────────────────────────────────────────────────────────

export const ROLE_LABELS: Record<UserRole, string> = {
  LECTEUR:      'Lecteur',
  ANALYSTE:     'Analyste Risque',
  RISK_MANAGER: 'Risk Manager',
  RSSI:         'RSSI',
  ADMIN:        'Administrateur',
  SUPER_ADMIN:  'Super-administrateur',
  DIRECTION_METIER: 'Direction métier',
  AUDITEUR:     'Auditeur',
  CONTROLEUR:   'Contrôleur',
  METIER:       'Métier',
  CONFORMITE:   'Conformité',
  DPO:          'DPO',
}

export const ROLE_DESCRIPTIONS: Record<UserRole, string> = {
  LECTEUR:      'Consultation en lecture seule des analyses partagées',
  ANALYSTE:     'Création et édition de ses propres analyses de risques',
  RISK_MANAGER: 'Valide le périmètre métier et le niveau de risque — approuve les analyses (sans expertise technique SSI requise)',
  RSSI:         'Responsable SSI — apporte l\'expertise technique sécurité et approuve les analyses',
  ADMIN:        'Administre SON organisation : gère les comptes de son périmètre et les analyses. Pas les réglages d\'instance (SMTP, SSO, politique mdp), ni les autres organisations, ni la création de super-administrateurs',
  SUPER_ADMIN:  'Niveau instance : réglages globaux (SMTP, SSO, politique mdp), gestion des organisations et de tous les comptes, journal d\'audit, traverse tous les périmètres',
  DIRECTION_METIER: 'Consulte les analyses en lecture seule et accepte (ou refuse) les risques résiduels (acceptation du risque), distincte de la validation de l\'analyse',
  AUDITEUR: '3ᵉ ligne de défense — lecture globale sur l\'ensemble du dispositif, écriture réservée au module Audit interne (missions, constats, recommandations) ; personne d\'autre ne modifie ses constats',
  CONTROLEUR: '2ᵉ ligne de défense — définit et exécute les contrôles permanents, avec une lecture globale du dispositif de risque ; distinct de l\'auditeur (3ᵉ ligne)',
  METIER: '1ʳᵉ ligne de défense — acteur opérationnel : déclare les incidents et contribue aux analyses de son périmètre ; distinct de la direction métier, qui accepte les risques résiduels',
  CONFORMITE: '2ᵉ ligne de défense — pilote les référentiels de conformité (ISO 27001, NIS2, DORA…), les dérogations et la gouvernance associée ; lecture globale du dispositif ; distinct du RSSI',
  DPO: 'Supervise la conformité RGPD et le traitement des données personnelles ; lecture globale du dispositif de risque',
}

export const ROLE_COLORS: Record<UserRole, string> = {
  LECTEUR:      'bg-gray-100 text-gray-700',
  ANALYSTE:     'bg-blue-100 text-blue-700',
  RISK_MANAGER: 'bg-amber-100 text-amber-800',
  RSSI:         'bg-purple-100 text-purple-800',
  ADMIN:        'bg-red-100 text-red-700',
  SUPER_ADMIN:  'bg-slate-200 text-slate-800',
  DIRECTION_METIER: 'bg-cyan-100 text-cyan-800',
  AUDITEUR: 'bg-purple-100 text-purple-800',
  CONTROLEUR: 'bg-emerald-100 text-emerald-800',
  METIER: 'bg-teal-100 text-teal-800',
  CONFORMITE: 'bg-lime-100 text-lime-800',
  DPO: 'bg-violet-100 text-violet-800',
}

export const PERMISSION_LABELS: Record<AnalysePermission, string> = {
  LECTURE:     'Lecture seule',
  EDITION:     'Édition',
  APPROBATION: 'Approbation',
}

export const PERMISSION_DESCRIPTIONS: Record<AnalysePermission, string> = {
  LECTURE:     'Peut consulter l\'analyse mais pas la modifier',
  EDITION:     'Peut modifier les ateliers de l\'analyse',
  APPROBATION: 'Peut modifier l\'analyse ; s\'il est Risk Manager ou RSSI, peut aussi l\'approuver ou la rejeter',
}

export const STATUT_APPROBATION_LABELS: Record<string, { label: string; color: string; icon: string }> = {
  EN_COURS: { label: 'En cours',  color: 'bg-orange-100 text-orange-700', icon: '⚙️' },
  SOUMIS:   { label: 'Soumis',    color: 'bg-blue-100 text-blue-700',     icon: '📤' },
  APPROUVE: { label: 'Approuvé',  color: 'bg-green-100 text-green-700',   icon: '✅' },
  REJETE:   { label: 'Rejeté',    color: 'bg-red-100 text-red-700',       icon: '❌' },
  TERMINE:  { label: 'Terminée',  color: 'bg-green-100 text-green-700',   icon: '✅' },
  ARCHIVE:  { label: 'Archivée',  color: 'bg-gray-100 text-gray-600',     icon: '📦' },
}

/** Lecture d'une ressource d'organisation : périmètre vide = aucun accès.
 * Le résolveur ne pose isSuperAdmin que pour un administrateur non focalisé.
 */
export function canReadOrgResource(orgId: string, scope?: OrgScopeContext): boolean {
  return !!scope && (scope.isSuperAdmin === true || scope.visibleOrgIds.includes(orgId))
}

// Droits métier partagés : aucune dépendance aux handlers Next.
export function peutPiloter(role: UserRole, opts?: OptionsDefinition): boolean {
  return peutDefinir2eLigne(role, opts)
}

/** Peut évaluer/classer les incidents DORA : admin, RISK_MANAGER ou RSSI. */
export function peutEvaluerDora(role: UserRole): boolean {
  return isAdminRole(role) || role === 'RISK_MANAGER' || role === 'RSSI'
}

/**
 * Peut trancher la validation qualité (quatre yeux) ou le signalement des risques : analyses validées au global (D11)
 * et registre des risques (D12) — choix de la direction des risques : RISK_MANAGER ou RSSI. L'ADMIN s'y ajoute quand
 * l'option d'organisation « L'administrateur peut valider les risques du registre » est active (`adminValideur`,
 * orgConfig.adminValideurRisquesActive, défaut faux) : organisation sans RM avec un seul RSSI.
 */
export function peutValiderQualiteRisques(role: UserRole, opts?: { adminValideur?: boolean }): boolean {
  if (opts?.adminValideur && isAdminRole(role)) return true
  return role === 'RISK_MANAGER' || role === 'RSSI'
}

/** Peut gérer le registre TIC (DORA art. 28) : admin, RSSI, RISK_MANAGER, CONFORMITE ou DPO. */
export function peutGererRegistreTic(role: UserRole): boolean {
  return isAdminRole(role) || role === 'RSSI' || role === 'RISK_MANAGER' || role === 'CONFORMITE' || role === 'DPO'
}

/**
 * Peut lire les dépendances des fonctions critiques ou importantes (DORA) : gestion du registre TIC ou lecture globale du
 * dispositif. Partagé par GET /api/resilience/dependances et la page /reglementaire (KO-B3 : pas d'appel sans droit).
 */
export function peutLireDependancesCritiques(role: UserRole): boolean {
  return peutGererRegistreTic(role) || hasGlobalReadDispositif(role)
}

/**
 * Peut consulter les risques proposés depuis le registre TIC et la résilience : rôles qui lisent déjà le registre TIC
 * et la cartographie des fonctions critiques (gouvernance et lecture globale du dispositif), sauf LECTEUR.
 */
export function peutVoirPropositionsRisquesTic(role: UserRole): boolean {
  return role !== 'LECTEUR' && (peutGererRegistreTic(role) || hasGlobalReadDispositif(role))
}

/**
 * Peut valider (→ création d'un risque au registre) ou écarter un risque proposé : comme la consultation, sauf
 * l'AUDITEUR, qui reste en lecture seule (3ᵉ ligne indépendante — décision utilisateur du 03/11/2026).
 */
export function peutTraiterPropositionsRisquesTic(role: UserRole): boolean {
  return role !== 'AUDITEUR' && peutVoirPropositionsRisquesTic(role)
}

/** Peut définir les KRI (délègue à peutDefinir2eLigne : rôles de 2ᵉ ligne). */
export function peutDefinirKri(role: UserRole, opts?: OptionsDefinition): boolean {
  return peutDefinir2eLigne(role, opts)
}

/** Peut écrire dans le module Audit interne (missions/constats) : AUDITEUR (3ᵉ ligne) ou admin. */
export function peutEcrireAudit(role: UserRole): boolean {
  return role === 'AUDITEUR' || isAdminRole(role)
}

/** Peut gérer les référentiels de conformité (création/édition) : admin uniquement. */
export function peutGererReferentiels(role: UserRole): boolean {
  return isAdminRole(role)
}

/** Peut gérer le registre des systèmes d'IA : gouvernance (admin, RSSI, RISK_MANAGER, CONFORMITE, DPO), comme la navigation. */
export function peutGererRegistreIa(role: UserRole): boolean {
  return isAdminRole(role) || role === 'RSSI' || role === 'RISK_MANAGER' || role === 'CONFORMITE' || role === 'DPO'
}

/** Peut consulter le registre IA : gouvernance, plus le contrôle permanent et l'audit interne en lecture seule. */
export function peutLireRegistreIa(role: UserRole): boolean {
  return peutGererRegistreIa(role) || role === 'CONTROLEUR' || role === 'AUDITEUR'
}

/** Peut créer, modifier et supprimer les plans d'action unifiés (et accepter une proposition MCP de plan) : gouvernance. */
export function peutGererPlansAction(role: UserRole): boolean {
  return isAdminRole(role) || role === 'RSSI' || role === 'RISK_MANAGER' || role === 'DIRECTION_METIER'
}

// ─── Stratégie cyber / IT / résilience (lot S1a) ───
/** Peut rédiger une stratégie (création, axes, objectifs, nouvelle version) : ADMIN, RSSI, RISK_MANAGER. */
export function peutRedigerStrategie(role: UserRole): boolean {
  return isAdminRole(role) || role === 'RSSI' || role === 'RISK_MANAGER'
}

/** Peut valider ou archiver une stratégie : ADMIN, RSSI, DIRECTION_METIER. */
export function peutValiderStrategie(role: UserRole): boolean {
  return isAdminRole(role) || role === 'RSSI' || role === 'DIRECTION_METIER'
}

/** Peut rattacher / retirer un élément (action, constat, contrôle…) à un axe : gouvernance + CONFORMITE, CONTROLEUR, DPO. */
export function peutRattacherStrategie(role: UserRole): boolean {
  return peutGererPlansAction(role) || role === 'CONFORMITE' || role === 'CONTROLEUR' || role === 'DPO'
}

/** Peut consulter les stratégies : rôles à lecture globale du dispositif (AUDITEUR en lecture seule). */
export function peutVoirStrategie(role: UserRole): boolean {
  return hasGlobalReadDispositif(role)
}

/** Peut gérer la conformité (tableau de bord, socle, traitements, import) : gouvernance, dont CONFORMITE et DPO. */
export function peutGererConformite(role: UserRole): boolean {
  return isAdminRole(role) || role === 'RSSI' || role === 'RISK_MANAGER' || role === 'CONFORMITE' || role === 'DPO'
}

/** Peut consulter le tableau de bord de conformité : gestionnaires, plus l'analyste. */
export function peutLireConformite(role: UserRole): boolean {
  return peutGererConformite(role) || role === 'ANALYSTE'
}

/**
 * Peut lire les DONNÉES de conformité d'une organisation (taux, évaluations, suivis, traitements, carte du tableau de
 * bord) : tout rôle sauf ceux en lecture seule (Lecteur, Métier) — rejeu 16, décision du pilote. Distincte de
 * `peutLireConformite` (écran /conformite complet) : la 3ᵉ ligne et la direction gardent ces données sans l'écran.
 */
export function peutLireDonneesConformite(role: UserRole): boolean {
  return role !== 'LECTEUR' && role !== 'METIER'
}

/** Peut gérer la bibliothèque documentaire : admin, RSSI, RISK_MANAGER, CONFORMITE ou DPO. */
export function peutGererDocuments(role: UserRole): boolean {
  return isAdminRole(role) || role === 'RSSI' || role === 'RISK_MANAGER' || role === 'CONFORMITE' || role === 'DPO'
}

/** Peut définir les dispositifs de 2ᵉ ligne (alias générique de peutDefinir2eLigne). */
export function peutDefinir(role: UserRole, opts?: OptionsDefinition): boolean {
  return peutDefinir2eLigne(role, opts)
}

/**
 * Écritures OPÉRATIONNELLES de 1ʳᵉ ligne (registre des risques, mesure d'un KRI, demande de dérogation, exécution
 * d'un contrôle) : refusées au LECTEUR, à l'AUDITEUR (3ᵉ ligne : écriture réservée au module Audit interne,
 * `peutEcrireAudit`) et à la DIRECTION_METIER (lecture + acceptation des risques résiduels, `canAcceptResidualRisks`).
 * Recette 2026-12-16 (B-K5, C-KO-2). Source unique des quatre helpers ci-dessous.
 */
function ecritOperationnel(role: UserRole): boolean {
  return role !== 'LECTEUR' && role !== 'AUDITEUR' && role !== 'DIRECTION_METIER'
}

/** Peut écrire dans le registre des risques (création, cotation, clôture, suppression). */
export function peutEcrireRegistreRisques(role: UserRole): boolean {
  return ecritOperationnel(role)
}

/** Peut relever la valeur d'un KRI (saisie de 1ʳᵉ ligne ; la définition relève de `peutDefinirKri`). */
export function peutMesurerKri(role: UserRole): boolean {
  return ecritOperationnel(role)
}

/** Peut demander une dérogation (porteur) ; la validation reste à la DIRECTION_METIER (lib/derogation). */
export function peutDemanderDerogation(role: UserRole): boolean {
  return ecritOperationnel(role)
}

/** Peut enregistrer l'exécution d'un contrôle (1ʳᵉ ligne) ; la définition du plan relève de `peutDefinir2eLigne`. */
export function peutExecuterControle(role: UserRole): boolean {
  return ecritOperationnel(role)
}

/**
 * Peut demander la validation qualité d'une donnée (lot G2c-3) : rôles qui écrivent la donnée opérationnelle
 * (`ecritOperationnel`) — ni LECTEUR, ni AUDITEUR (3ᵉ ligne : écriture réservée au module Audit interne, recette
 * 2026-12-16), ni DIRECTION_METIER (lecture seule + acceptation des risques résiduels, KO-B1 recette v2).
 * Signaler reste ouvert à tous (D7).
 */
export function peutDemanderValidationQualite(role: UserRole): boolean {
  return ecritOperationnel(role)
}

/** Gouverne l'appétit au risque (décision de gouvernance) : administrateur d'org, gestionnaire des risques ou RSSI. */
export function peutGouvernerAppetit(role: UserRole): boolean {
  return isAdminRole(role) || role === 'RISK_MANAGER' || role === 'RSSI'
}

/** Peut évaluer la maturité (profils cibles CMMI) et en promouvoir les écarts en actions : admin, RSSI, RISK_MANAGER ou CONFORMITE. */
export function peutEvaluerMaturite(role: UserRole): boolean {
  return isAdminRole(role) || role === 'RSSI' || role === 'RISK_MANAGER' || role === 'CONFORMITE'
}
