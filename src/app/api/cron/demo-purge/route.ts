import { NextResponse } from 'next/server'
import { cronRoute } from '@/lib/cron-route.server'
import { purgeComptesNonVerifies, purgeExpiredDemoOrgs, warnExpiringDemoOrgs, isDemoInstance } from '@/lib/demo-server'
import { auditLog } from '@/lib/logger'

/**
 * POST /api/cron/demo-purge — purge des organisations démo expirées (ACRA-Demo).
 *
 * À appeler par un planificateur externe (cron système) avec l'en-tête
 * `Authorization: Bearer <CRON_SECRET>`. Deux étapes : (1) PRÉAVIS par e-mail aux
 * organisations proches de l'expiration (fenêtre `warningDays`, une seule fois) ;
 * (2) PURGE des organisations démo (hors « global ») inactives depuis `inactivityDays`
 * OU créées depuis plus de `hardCapDays` (cf. lib/demo.ts) : analyses (cascade enfants)
 * → tiers, usages et contrats TIC → sous-organisations puis organisation (cascade) → comptes
 * de démo orphelins. Une organisation en échec est auditée (`DEMO_ORG_PURGE_FAILED`) et
 * n'empêche pas les suivantes. Les inscriptions jamais confirmées sont supprimées après 24 h.
 *
 * Sécurité : 503 si CRON_SECRET absent ; 401 si secret invalide ; 400 si l'instance
 * n'est PAS une instance de démo prouvée — env `ACRA_DEMO_MODE=true` ET marqueur
 * d'instance figé à DEMO (cf. resolveInstanceMode). Une instance de prod flippée par
 * erreur en démo reste stampée PROD → purge refusée (garde-fou anti-destruction).
 */
// Authentification + une seule exécution simultanée (bail « demo-purge »).
export const POST = cronRoute('demo-purge', async () => {

  // Garde-fou : ne JAMAIS purger hors d'une instance de démo prouvée (env + marqueur figé).
  if (!(await isDemoInstance())) {
    return NextResponse.json({ error: 'Instance non démo — purge refusée' }, { status: 400 })
  }

  // Préavis d'abord (orgs proches de l'expiration), puis purge (orgs expirées).
  const { warned } = await warnExpiringDemoOrgs()
  const { purged, orgIds, failed: echecs } = await purgeExpiredDemoOrgs()
  const nonVerifies = await purgeComptesNonVerifies()
  const failed = [...echecs, ...nonVerifies.failed]
  if (nonVerifies.comptes > 0) {
    await auditLog('DEMO_ORG_PURGED', { targetType: 'organization', details: { motif: 'EMAIL_NON_VERIFIE', comptes: nonVerifies.comptes, purged: nonVerifies.orgIds.length, orgIds: nonVerifies.orgIds } })
  }
  if (purged > 0) {
    await auditLog('DEMO_ORG_PURGED', { targetType: 'organization', details: { purged, orgIds } })
  }
  // Une organisation en échec n'empêche pas les suivantes ; elle est tracée et retentée au prochain passage.
  if (failed.length > 0) {
    await auditLog('DEMO_ORG_PURGE_FAILED', { targetType: 'organization', details: { failed: failed.length, orgIds: failed } })
  }
  return NextResponse.json({ ok: true, warned, purged, failed: failed.length, failedOrgIds: failed, nonVerifies: nonVerifies.comptes })
})
