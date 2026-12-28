// ─── Transfert des journaux de sécurité vers un SIEM ─────────────────────────
// Émission configurable (journal par journal) des événements d'audit/sécurité
// vers un SIEM externe (Splunk HEC, Elastic, syslog-HTTP, webhook d'ingestion…).
// Le point d'audit unique `auditLog` (lib/logger) déclenche le transfert. Ce
// module est PUR : classification des actions en « journaux » (catégories),
// validation de la config, décision d'émission et mise en forme de l'événement.
// La livraison réseau + la lecture de la config vivent dans siem.server.ts.
//
// Reco d'origine (backlog comité) : réutiliser l'émission HTTP (webhooks #50) +
// le JSON structuré déjà produit par le logger en production. Cf. [[acra-backlog-comite-2]].

import type { AuditAction } from './logger'

/** Journaux de sécurité activables indépendamment (« journal par journal »). */
export const SIEM_CATEGORIES = ['AUTHENTIFICATION', 'COMPTES', 'CONFIGURATION', 'DONNEES', 'GOUVERNANCE'] as const
/** Catégorie d'un événement transféré au SIEM : authentification, comptes, configuration, données, gouvernance. */
export type SiemCategory = (typeof SIEM_CATEGORIES)[number]

/** Classement de chaque action d'audit dans un journal de sécurité (exhaustif). */
const CATEGORY: Record<AuditAction, SiemCategory> = {
  // Authentification & accès au compte
  LOGIN_SUCCESS: 'AUTHENTIFICATION', LOGIN_FAILED: 'AUTHENTIFICATION', LOGIN_RATE_LIMITED: 'AUTHENTIFICATION',
  LOGIN_LOCKED: 'AUTHENTIFICATION', LOGOUT: 'AUTHENTIFICATION', REGISTER: 'AUTHENTIFICATION',
  PASSWORD_CHANGED: 'AUTHENTIFICATION', MFA_AUTO_DISABLED: 'AUTHENTIFICATION', MFA_CONFIRMED: 'AUTHENTIFICATION',
  PASSWORD_RESET_REQUESTED: 'AUTHENTIFICATION', PASSWORD_RESET_REQUEST_FAILED: 'AUTHENTIFICATION', PASSWORD_RESET_COMPLETED: 'AUTHENTIFICATION',
  MFA_CHALLENGE_SENT: 'AUTHENTIFICATION', MFA_VERIFIED: 'AUTHENTIFICATION', MFA_TRUSTED_DEVICE_USED: 'AUTHENTIFICATION',
  TRUSTED_DEVICE_CREATED: 'AUTHENTIFICATION', TRUSTED_DEVICE_REVOKED: 'AUTHENTIFICATION',
  EMAIL_VERIFICATION_SENT: 'AUTHENTIFICATION', EMAIL_VERIFIED: 'AUTHENTIFICATION',
  // Comptes & habilitations
  ROLE_CHANGED: 'COMPTES', USER_DELETED: 'COMPTES', ACCOUNT_SELF_DELETED: 'COMPTES', USER_CREATED: 'COMPTES', USERS_BULK_IMPORTED: 'COMPTES',
  USER_SUSPENDED: 'COMPTES', USER_ACTIVATED: 'COMPTES', ACCESS_GRANTED: 'COMPTES', ACCESS_REVOKED: 'COMPTES', ANALYSE_ACCES_DEMANDE: 'COMPTES',
  PROFILE_UPDATED: 'COMPTES', ORG_MEMBER_ADDED: 'COMPTES', ORG_MEMBER_INVITED: 'COMPTES', ORG_MEMBER_REMOVED: 'COMPTES',
  // Configuration (sécurité & instance)
  PASSWORD_POLICY_UPDATED: 'CONFIGURATION', SSO_CONFIG_UPDATED: 'CONFIGURATION', SMTP_CONFIG_UPDATED: 'CONFIGURATION',
  SMTP_TEST_SENT: 'CONFIGURATION', SIEM_CONFIG_UPDATED: 'CONFIGURATION', SOCLE_TOGGLED: 'CONFIGURATION', ORGANIZATION_CONFIG_UPDATED: 'CONFIGURATION',
  DEMO_CONFIG_UPDATED: 'CONFIGURATION', ADMIN_ACTION: 'CONFIGURATION', ORG_CREATED: 'CONFIGURATION',
  ORG_UPDATED: 'CONFIGURATION', ORG_DELETED: 'CONFIGURATION', DEMO_ORG_PURGED: 'CONFIGURATION', DEMO_ORG_PURGE_FAILED: 'CONFIGURATION', DEMO_ORG_WARNED: 'CONFIGURATION',
  DEMO_MODE_REFUSED: 'CONFIGURATION',
  // Données & exports (accès/traitement de données)
  EXPORT: 'DONNEES', ANALYSE_CREATED: 'DONNEES', ANALYSE_DELETED: 'DONNEES', ANALYSE_RESTORED: 'DONNEES',
  ANALYSE_PURGED: 'DONNEES', INCIDENT_DELETED: 'DONNEES', INCIDENT_RESTORED: 'DONNEES', INCIDENT_PURGED: 'DONNEES', WORKSHOP_SAVED: 'DONNEES', TIERS_MERGED: 'DONNEES',
  TIER_CONTRACT_BENEFICIARY_PROPOSED: 'GOUVERNANCE',
  TIER_CONTRACT_BENEFICIARY_CONFIRMED: 'GOUVERNANCE',
  TIER_CONTRACT_BENEFICIARY_REJECTED: 'GOUVERNANCE',
  TIER_SERVICE_USAGE_CREATED: 'DONNEES',
  MCP_TOOL_INVOKED: 'DONNEES', // accès machine (outil MCP) au plan de données, org-scopé
  // Gouvernance & GRC (piste d'audit décisionnelle)
  ANALYSE_APPROVED: 'GOUVERNANCE', ANALYSE_REJECTED: 'GOUVERNANCE', ANALYSE_SUBMITTED: 'GOUVERNANCE',
  ANALYSE_APPROVAL_REVOKED: 'GOUVERNANCE', ANALYSE_STATUS_CHANGED: 'GOUVERNANCE', // annulation d'approbation / changement de statut hors circuit (KO-4)
  ANALYSE_REVISED: 'GOUVERNANCE', RESIDUAL_RISKS_DECISION: 'GOUVERNANCE',
  AUDIT_INTEGRITE_VERIFIEE: 'CONFIGURATION', AUDIT_RETENTION_MODIFIEE: 'CONFIGURATION', AUDIT_PURGE: 'CONFIGURATION', // vérification de la chaîne du journal d'audit
  DOUBLE_VALIDATION_DEMANDEE: 'GOUVERNANCE', DOUBLE_VALIDATION_DECIDEE: 'GOUVERNANCE', // quatre yeux : demande / décision
  ANALYSE_REASSIGNED: 'GOUVERNANCE', // changement de propriétaire d'analyses (avant suppression d'un compte)
  MATURITY_UPDATED: 'GOUVERNANCE', // maturité (profil cible CMMI) modifiée ou écart promu en action
  INSTANCE_ROLLBACK_REQUESTED: 'CONFIGURATION', INSTANCE_BACKUP_POLICY_CHANGED: 'CONFIGURATION', INSTANCE_BACKUP_PRUNED: 'CONFIGURATION', INSTANCE_BACKUP_REQUESTED: 'CONFIGURATION', INSTANCE_CACHE_CLEANED: 'CONFIGURATION', INSTANCE_VACUUM_RUN: 'CONFIGURATION', INSTANCE_STORAGE_THRESHOLDS_CHANGED: 'CONFIGURATION', INSTANCE_RESTORED: 'CONFIGURATION', INSTANCE_UPDATED: 'CONFIGURATION', INSTANCE_UPDATE_ROLLED_BACK: 'CONFIGURATION', // cycle de vie de l'instance (mise à jour, retour arrière)
  MCP_PROPOSAL_REVIEWED: 'GOUVERNANCE', // validation humaine d'une proposition MCP (accept/reject)
  MCP_PROPOSAL_EXPIRED: 'GOUVERNANCE', // propositions MCP restées sans décision au-delà de leur échéance (cron)
  PLAN_PROGRAMME_UPDATED: 'GOUVERNANCE', // plan d'audit ou de contrôle : création, lignes, soumission, validation, révision
  TACHE_PLANIFIEE_ECHEC: 'CONFIGURATION', TACHE_PLANIFIEE_RELANCEE: 'CONFIGURATION', // tâche planifiée en échec (à surveiller) / relancée par un administrateur
  RECAP_MES_ACTIONS_ENVOYE: 'DONNEES', // passage du récapitulatif « Mes actions » par e-mail (compteurs seulement, G5b)
  PLAN_ACTION_UPDATED: 'GOUVERNANCE', // plan d'action unifié : création, modification, suppression (details.action)
  STRATEGIE_UPDATED: 'GOUVERNANCE', STRATEGIE_VALIDATED: 'GOUVERNANCE', STRATEGIE_ARCHIVED: 'GOUVERNANCE', // stratégie : création, cadre, rattachements, versions (details.action) / validation / archivage
  NIS2_PREPARATION_UPDATED: 'GOUVERNANCE', // préparation NIS 2 : statut, dates, contact, référentiel suivi (noms des champs seulement)
  CONFORMITE_UPDATED: 'GOUVERNANCE', // suivi de conformité d'organisation : arrêt, reprise d'analyse, traitements d'écart
  ENTITE_REFERENTIEL_UPDATED: 'CONFIGURATION', // référentiel des entités : création, modification, clôture, suppression
  DEROGATION_REQUESTED: 'GOUVERNANCE', DEROGATION_RSSI_OPINION: 'GOUVERNANCE', DEROGATION_DOUBLE_REVIEW: 'GOUVERNANCE',
  DEROGATION_VALIDATED: 'GOUVERNANCE', DEROGATION_REJECTED: 'GOUVERNANCE', DEROGATION_EXTENDED: 'GOUVERNANCE',
  DEROGATION_CLOSED: 'GOUVERNANCE', DEROGATION_REVOKED: 'GOUVERNANCE', DEROGATION_UPDATED: 'GOUVERNANCE', DEROGATION_WITHDRAWN: 'GOUVERNANCE', DEROGATION_EXPIRING: 'GOUVERNANCE',
  DEROGATION_EXPIRED: 'GOUVERNANCE',
  HOMOLOGATION_CREATED: 'GOUVERNANCE', HOMOLOGATION_UPDATED: 'GOUVERNANCE', HOMOLOGATION_TRANSITION: 'GOUVERNANCE', HOMOLOGATION_EXPIRING: 'GOUVERNANCE', CONTROLE_DECLINE: 'GOUVERNANCE',
}

/** Catégorie SIEM d'une action d'audit (défaut CONFIGURATION si non mappée). */
export function categoryForAction(action: AuditAction): SiemCategory {
  return CATEGORY[action] ?? 'CONFIGURATION'
}

// L'action ORGANIZATION_CONFIG_UPDATED est un fourre-tout historique : la plupart
// des écritures de données GRC (documents, registres, incidents, missions…) la
// réutilisent en portant leur vraie nature dans `details.scope`. Sans affinage,
// une SUPPRESSION de document serait classée « CONFIGURATION » côté SIEM. On
// reclasse donc par scope les événements de données métier vers DONNEES ; les
// scopes de configuration/sécurité réels restent CONFIGURATION (défaut).
const SCOPE_CATEGORY: Record<string, SiemCategory> = {
  document: 'DONNEES', ropa: 'DONNEES', 'risk-item': 'DONNEES', 'risk-action': 'DONNEES',
  incident: 'DONNEES', 'registre-tic': 'DONNEES', processus: 'DONNEES', referentiel: 'DONNEES',
  'audit-mission': 'DONNEES', 'audit-constat': 'DONNEES', 'campagne-controle': 'DONNEES',
  controle: 'DONNEES', campagne: 'DONNEES', 'campagne-evaluation': 'DONNEES', kri: 'DONNEES',
  'kri-mesure': 'DONNEES', 'reglementaire-dora': 'DONNEES', 'rapport-controle-interne': 'DONNEES',
  'comite-pack': 'DONNEES', 'appetit-risque': 'DONNEES', 'appetit-ras': 'DONNEES', 'api-import': 'DONNEES',
  // Non listés (branding, public-signup, api-key, webhook, scim, modules-policy…) → CONFIGURATION.
}

/**
 * Catégorie EFFECTIVE d'un événement : comme categoryForAction, mais affine
 * l'action générique ORGANIZATION_CONFIG_UPDATED selon `details.scope` pour
 * router les opérations de données métier vers le journal DONNEES.
 */
export function categoryForEvent(action: AuditAction, details?: Record<string, unknown>): SiemCategory {
  if (action === 'ORGANIZATION_CONFIG_UPDATED') {
    const scope = typeof details?.scope === 'string' ? details.scope : undefined
    if (scope && SCOPE_CATEGORY[scope]) return SCOPE_CATEGORY[scope]
  }
  return categoryForAction(action)
}

/** Sévérité d'un événement SIEM : warning (actions sensibles) ou info. */
export type SiemSeverity = 'info' | 'warning'
// Actions à surveiller (échecs d'auth, suppression/rejet) → warning ; sinon info.
const WARN_ACTIONS = new Set<AuditAction>([
  'LOGIN_FAILED', 'LOGIN_RATE_LIMITED', 'LOGIN_LOCKED', 'USER_DELETED', 'USER_SUSPENDED',
  'ACCESS_REVOKED', 'ANALYSE_DELETED', 'ANALYSE_PURGED', 'INCIDENT_DELETED', 'INCIDENT_PURGED', 'DEROGATION_REJECTED', 'DEROGATION_REVOKED',
  'MFA_AUTO_DISABLED', 'DEMO_MODE_REFUSED', 'ORG_DELETED',
])
/** Sévérité SIEM d'une action d'audit : « warning » pour les actions sensibles, « info » sinon. */
export function severityForAction(action: AuditAction): SiemSeverity {
  return WARN_ACTIONS.has(action) ? 'warning' : 'info'
}

/** Ne conserve que des codes de catégorie connus, dédupliqués. */
export function cleanSiemCategories(v: unknown): SiemCategory[] {
  const arr = Array.isArray(v) ? v : []
  const out = new Set<SiemCategory>()
  for (const c of arr) if ((SIEM_CATEGORIES as readonly string[]).includes(String(c))) out.add(String(c) as SiemCategory)
  return [...out]
}

/** URL d'ingestion valide (http/https uniquement). */
export function isValidSiemEndpoint(url: unknown): boolean {
  if (typeof url !== 'string' || !url.trim()) return false
  try {
    const u = new URL(url)
    return u.protocol === 'http:' || u.protocol === 'https:'
  } catch {
    return false
  }
}

// ─── Allowlist réseau des destinations SIEM (défense SSRF) ───────────────────
// Les destinations SIEM sont souvent INTERNES (Splunk HEC, Elastic) — on ne les
// bloque donc pas par principe, mais on peut les BORNER à une allowlist d'hôtes /
// CIDR réglée par l'ops (env SIEM_ALLOWED_HOSTS). Un endpoint hors allowlist ne
// peut plus servir de pivot SSRF vers un service interne arbitraire.

/** Parse une allowlist « host1, 10.0.0.0/8, siem.interne » → liste normalisée. */
export function parseSiemAllowlist(raw: string | undefined | null): string[] {
  if (!raw) return []
  return raw.split(/[\s,]+/).map(s => s.trim()).filter(Boolean)
}

/** IPv4 pointée → entier 32 bits non signé, ou null si invalide. */
function ipv4ToInt(ip: string): number | null {
  const parts = ip.split('.')
  if (parts.length !== 4) return null
  let n = 0
  for (const p of parts) {
    if (!/^\d{1,3}$/.test(p)) return null
    const b = Number(p)
    if (b > 255) return null
    n = ((n << 8) | b) >>> 0
  }
  return n >>> 0
}

/** Vrai si `ip` (IPv4) appartient au `cidr` (ex. « 10.0.0.0/8 »). */
function ipv4InCidr(ip: string, cidr: string): boolean {
  const [range, bitsStr] = cidr.split('/')
  const bits = Number(bitsStr)
  if (!Number.isInteger(bits) || bits < 0 || bits > 32) return false
  const ipInt = ipv4ToInt(ip)
  const rangeInt = ipv4ToInt(range)
  if (ipInt === null || rangeInt === null) return false
  if (bits === 0) return true
  const mask = (0xFFFFFFFF << (32 - bits)) >>> 0
  return (ipInt & mask) === (rangeInt & mask)
}

/**
 * La destination est-elle autorisée par l'allowlist ? Allowlist VIDE ⇒ non
 * restreint (true, rétrocompatible). Sinon l'hôte de l'endpoint doit correspondre
 * à un hôte exact (insensible à la casse) ou à un CIDR IPv4 de l'allowlist. Une
 * URL invalide est refusée. Pur → testé.
 */
export function isSiemDestinationAllowed(endpoint: string, allowlist: string[]): boolean {
  if (!allowlist || allowlist.length === 0) return true
  let host: string
  try {
    host = new URL(endpoint).hostname.replace(/^\[|\]$/g, '').toLowerCase()
  } catch {
    return false
  }
  for (const raw of allowlist) {
    const e = raw.trim().toLowerCase()
    if (!e) continue
    if (e.includes('/')) {
      if (ipv4InCidr(host, e)) return true
    } else if (host === e) {
      return true
    }
  }
  return false
}

/** Configuration SIEM minimale (activation + endpoint/format) pour décider et router la livraison. */
export interface SiemConfigLite {
  enabled: boolean
  endpoint?: string | null
  categories: string[]
}

/** Décide si une action doit être transférée au SIEM selon la config. Le `details`
 * optionnel permet d'affiner la catégorie (scope) — cohérent avec buildSiemEvent. */
export function shouldForward(cfg: SiemConfigLite, action: AuditAction, details?: Record<string, unknown>): boolean {
  if (!cfg.enabled) return false
  if (!isValidSiemEndpoint(cfg.endpoint ?? '')) return false
  return cleanSiemCategories(cfg.categories).includes(categoryForEvent(action, details))
}

/** Contexte joint à un événement SIEM (utilisateur, IP, organisation…). */
export interface SiemEventCtx {
  userId?: string
  userEmail?: string
  userRole?: string
  targetId?: string
  targetType?: string
  ip?: string
  organizationId?: string | null
  details?: Record<string, unknown>
}

/** Événement normalisé émis vers le SIEM (source, action, catégorie, sévérité, contexte). */
export interface SiemEvent {
  source: 'acra'
  timestamp: string
  action: AuditAction
  category: SiemCategory
  severity: SiemSeverity
  userId?: string
  userEmail?: string
  userRole?: string
  targetId?: string
  targetType?: string
  ip?: string
  organizationId?: string | null
  details?: Record<string, unknown>
}

/** Met en forme un événement SIEM normalisé (JSON structuré). */
export function buildSiemEvent(action: AuditAction, ctx: SiemEventCtx, now: Date = new Date()): SiemEvent {
  return {
    source: 'acra',
    timestamp: now.toISOString(),
    action,
    category: categoryForEvent(action, ctx.details),
    severity: severityForAction(action),
    userId: ctx.userId,
    userEmail: ctx.userEmail,
    userRole: ctx.userRole,
    targetId: ctx.targetId,
    targetType: ctx.targetType,
    ip: ctx.ip,
    organizationId: ctx.organizationId ?? null,
    details: ctx.details,
  }
}
