/**
 * Logger structuré ACRA — basé sur Winston.
 * Exécuté côté serveur uniquement (Node.js runtime).
 *
 * Niveaux : error > warn > info > debug
 * En production : JSON structuré (compatible SIEM/ELK/Splunk)
 * En développement : format lisible avec couleurs
 */

import { createLogger, format, transports } from 'winston'
import { mkdirSync } from 'fs'
import { join } from 'path'

const IS_PROD = process.env.NODE_ENV === 'production'

// Répertoire de logs : /tmp/logs en production (accessible par l'user nextjs dans Docker),
// ou ./logs en développement local.
const LOG_DIR = IS_PROD
  ? '/tmp/logs'
  : join(process.cwd(), 'logs')

// Plafond par journal (error, combined) : 3 fichiers de 10 Mo, le courant gardant son nom. Sans lui, /tmp/logs
// grossissait sans limite dans la couche du conteneur.
const FILE_LIMITS = { maxsize: 10 * 1024 * 1024, maxFiles: 3, tailable: true }

// Créer le répertoire si nécessaire — best-effort, ne jamais crasher l'app
const fileTransports: InstanceType<typeof transports.File>[] = []
if (IS_PROD) {
  try {
    mkdirSync(LOG_DIR, { recursive: true })
    fileTransports.push(
      new transports.File({ filename: join(LOG_DIR, 'error.log'), level: 'error', ...FILE_LIMITS }),
      new transports.File({ filename: join(LOG_DIR, 'combined.log'), ...FILE_LIMITS }),
    )
  } catch {
    // Pas de droits sur le FS — log console uniquement (ex: environnement read-only)
    console.warn('[logger] Impossible de créer le répertoire de logs :', LOG_DIR)
  }
}

export const logger = createLogger({
  level: IS_PROD ? 'info' : 'debug',
  defaultMeta: { service: 'acra' },
  format: IS_PROD
    ? format.combine(
        format.timestamp(),
        format.errors({ stack: true }),
        format.json()
      )
    : format.combine(
        format.colorize(),
        format.timestamp({ format: 'HH:mm:ss' }),
        format.printf(({ level, message, timestamp, ...meta }) => {
          const metaStr = Object.keys(meta).length && meta.service !== 'acra'
            ? ' ' + JSON.stringify(meta)
            : ''
          return `${timestamp} ${level}: ${message}${metaStr}`
        })
      ),
  transports: [
    new transports.Console(),
    ...fileTransports,
  ],
})

// ── Types d'événements d'audit ────────────────────────────────────────────────

export type AuditAction =
  | 'LOGIN_SUCCESS'
  | 'LOGIN_FAILED'
  | 'LOGIN_RATE_LIMITED'
  | 'LOGIN_LOCKED'
  | 'LOGOUT'
  | 'REGISTER'
  | 'PASSWORD_CHANGED'
  | 'PASSWORD_RESET_REQUESTED'
  | 'PASSWORD_RESET_REQUEST_FAILED'
  | 'PASSWORD_RESET_COMPLETED'
  | 'ROLE_CHANGED'
  | 'USER_DELETED'
  | 'ACCOUNT_SELF_DELETED'
  | 'USER_CREATED'
  | 'USERS_BULK_IMPORTED'
  | 'USER_SUSPENDED'
  | 'USER_ACTIVATED'
  | 'ANALYSE_CREATED'
  | 'ANALYSE_DELETED'
  | 'ANALYSE_RESTORED'
  | 'ANALYSE_PURGED'
  | 'INCIDENT_DELETED'
  | 'INCIDENT_RESTORED'
  | 'INCIDENT_PURGED'
  | 'ANALYSE_APPROVED'
  | 'ANALYSE_REJECTED'
  | 'ANALYSE_SUBMITTED'
  | 'ANALYSE_APPROVAL_REVOKED'
  | 'ANALYSE_STATUS_CHANGED'
  | 'ANALYSE_REVISED'
  | 'ANALYSE_REASSIGNED'
  | 'RESIDUAL_RISKS_DECISION'
  | 'DOUBLE_VALIDATION_DEMANDEE'
  | 'AUDIT_INTEGRITE_VERIFIEE'
  | 'AUDIT_RETENTION_MODIFIEE'
  | 'AUDIT_PURGE'
  | 'DOUBLE_VALIDATION_DECIDEE'
  | 'DEROGATION_REQUESTED'
  | 'DEROGATION_RSSI_OPINION'
  | 'DEROGATION_DOUBLE_REVIEW'
  | 'DEROGATION_VALIDATED'
  | 'DEROGATION_REJECTED'
  | 'DEROGATION_EXTENDED'
  | 'DEROGATION_CLOSED'
  | 'DEROGATION_REVOKED'
  | 'DEROGATION_UPDATED'
  | 'DEROGATION_WITHDRAWN'
  | 'DEROGATION_EXPIRING'
  | 'DEROGATION_EXPIRED'
  | 'HOMOLOGATION_CREATED'
  | 'HOMOLOGATION_UPDATED'
  | 'HOMOLOGATION_TRANSITION'
  | 'HOMOLOGATION_EXPIRING'
  | 'CONTROLE_DECLINE'
  | 'DEMO_ORG_PURGED'
  | 'DEMO_ORG_PURGE_FAILED'
  | 'DEMO_ORG_WARNED'
  | 'DEMO_MODE_REFUSED'
  | 'DEMO_CONFIG_UPDATED'
  | 'WORKSHOP_SAVED'
  | 'TIERS_MERGED'
  | 'TIER_CONTRACT_BENEFICIARY_PROPOSED'
  | 'TIER_CONTRACT_BENEFICIARY_CONFIRMED'
  | 'TIER_CONTRACT_BENEFICIARY_REJECTED'
  | 'TIER_SERVICE_USAGE_CREATED'
  | 'PASSWORD_POLICY_UPDATED'
  | 'MFA_AUTO_DISABLED'
  | 'MFA_CONFIRMED'
  | 'MFA_CHALLENGE_SENT'
  | 'MFA_VERIFIED'
  | 'MFA_TRUSTED_DEVICE_USED'
  | 'TRUSTED_DEVICE_CREATED'
  | 'TRUSTED_DEVICE_REVOKED'
  | 'EMAIL_VERIFICATION_SENT'
  | 'EMAIL_VERIFIED'
  | 'SSO_CONFIG_UPDATED'
  | 'SMTP_CONFIG_UPDATED'
  | 'SMTP_TEST_SENT'
  | 'SIEM_CONFIG_UPDATED'
  | 'ACCESS_GRANTED'
  | 'ACCESS_REVOKED'
  | 'ANALYSE_ACCES_DEMANDE'
  | 'EXPORT'
  | 'ADMIN_ACTION'
  | 'PROFILE_UPDATED'
  | 'SOCLE_TOGGLED'
  | 'ORGANIZATION_CONFIG_UPDATED'
  | 'ORG_CREATED'
  | 'ORG_UPDATED'
  | 'ORG_DELETED'
  | 'ORG_MEMBER_ADDED'
  | 'ORG_MEMBER_INVITED'
  | 'ORG_MEMBER_REMOVED'
  | 'MCP_TOOL_INVOKED'
  | 'MCP_PROPOSAL_REVIEWED'
  | 'MCP_PROPOSAL_EXPIRED'
  | 'PLAN_PROGRAMME_UPDATED'
  | 'PLAN_ACTION_UPDATED'
  | 'STRATEGIE_UPDATED'
  | 'STRATEGIE_VALIDATED'
  | 'STRATEGIE_ARCHIVED'
  | 'NIS2_PREPARATION_UPDATED'
  | 'TACHE_PLANIFIEE_ECHEC'
  | 'TACHE_PLANIFIEE_RELANCEE'
  | 'RECAP_MES_ACTIONS_ENVOYE'
  | 'CONFORMITE_UPDATED'
  | 'ENTITE_REFERENTIEL_UPDATED'
  | 'MATURITY_UPDATED'
  | 'INSTANCE_ROLLBACK_REQUESTED'
  | 'INSTANCE_BACKUP_POLICY_CHANGED'
  | 'INSTANCE_BACKUP_PRUNED'
  | 'INSTANCE_BACKUP_REQUESTED'
  | 'INSTANCE_CACHE_CLEANED'
  | 'INSTANCE_VACUUM_RUN'
  | 'INSTANCE_STORAGE_THRESHOLDS_CHANGED'
  | 'INSTANCE_RESTORED'
  | 'INSTANCE_UPDATED'
  | 'INSTANCE_UPDATE_ROLLED_BACK'

/** Contexte joint à un événement d'audit (utilisateur, IP, organisation, cible…). */
export interface AuditContext {
  userId?:      string
  userEmail?:   string
  userRole?:    string
  targetId?:    string   // ID de la ressource affectée
  targetType?:  string   // 'user' | 'analyse' | 'policy' | ...
  ip?:          string
  // Organisation de rattachement (scoping des logs ADMIN). Si absente et que
  // userId est fourni, elle est résolue depuis la 1ʳᵉ appartenance de l'auteur.
  organizationId?: string | null
  details?:     Record<string, unknown>
}

/**
 * Enregistre un événement d'audit dans les logs ET en base de données.
 */
export async function auditLog(action: AuditAction, ctx: AuditContext = {}) {
  logger.info(`AUDIT:${action}`, {
    audit:     true,
    action,
    userId:    ctx.userId,
    userEmail: ctx.userEmail,
    userRole:  ctx.userRole,
    targetId:  ctx.targetId,
    targetType:ctx.targetType,
    ip:        ctx.ip,
    details:   ctx.details,
  })

  // Persistance en base de données (best-effort — ne bloque pas la requête)
  try {
    const { prisma } = await import('@/lib/prisma')
    // Rattachement à une organisation : valeur explicite de l'appelant, sinon
    // 1ʳᵉ appartenance de l'auteur (best-effort ; null = événement d'instance).
    let organizationId = ctx.organizationId ?? null
    if (!organizationId && ctx.userId) {
      const m = await prisma.orgMembership.findFirst({
        where: { userId: ctx.userId },
        orderBy: { createdAt: 'asc' },
        select: { organizationId: true },
      })
      organizationId = m?.organizationId ?? null
    }
    await prisma.auditLog.create({
      data: {
        action,
        userId:     ctx.userId,
        userEmail:  ctx.userEmail,
        userRole:   ctx.userRole,
        targetId:   ctx.targetId,
        targetType: ctx.targetType,
        ip:         ctx.ip,
        organizationId,
        details:    ctx.details ? JSON.stringify(ctx.details) : null,
      },
    })
  } catch (err) {
    // Ne jamais faire échouer une requête à cause du logging
    logger.error('auditLog DB write failed', { err })
  }

  // Transfert vers un SIEM externe si le journal correspondant est activé (config
  // instance). Best-effort et VRAIMENT non bloquant : on NE l'attend PAS — sinon
  // la livraison HTTP (jusqu'à DELIVERY_TIMEOUT_MS) retarderait chaque requête
  // auditée (login, exports, etc.) quand le SIEM est lent/injoignable. Détaché en
  // tâche de fond ; chargé dynamiquement (évite un cycle logger ↔ prisma et ne
  // pèse pas quand le SIEM est désactivé). forwardToSiem n'émet jamais d'exception.
  void import('@/lib/siem.server')
    .then(({ forwardToSiem }) => forwardToSiem(action, {
      userId: ctx.userId, userEmail: ctx.userEmail, userRole: ctx.userRole,
      targetId: ctx.targetId, targetType: ctx.targetType, ip: ctx.ip,
      organizationId: ctx.organizationId ?? null, details: ctx.details,
    }))
    .catch(() => { /* le SIEM ne doit jamais casser une requête */ })
}

/**
 * Helper : extraire l'IP réelle depuis les headers Next.js (NAT/proxy friendly).
 */
// Caddy ajoute l'adresse du client DIRECT en fin de X-Forwarded-For. La première
// valeur est contrôlable par le client ; prendre le dernier hop évite de fonder
// une limite de débit ou la piste d'audit sur une valeur injectée.
export function getClientIp(req: { headers: { get: (k: string) => string | null } }): string {
  const forwarded = req.headers.get('x-forwarded-for')?.split(',').map(v => v.trim()).filter(Boolean)
  return forwarded?.at(-1) ?? req.headers.get('x-real-ip') ?? 'unknown'
}
