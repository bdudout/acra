/**
 * demo-server.ts — Helpers serveur du mode démo (accès Prisma).
 *
 * En mode démo (ACRA_DEMO_MODE=true), chaque nouvel inscrit obtient SA propre
 * organisation dont il est ADMIN (jamais SUPER_ADMIN). Cf. [[demo.ts]] pour la
 * logique pure (fenêtres de purge, config).
 */
import { prisma } from '@/lib/prisma'
import { rootPath } from '@/lib/org-context'
import { DEMO_DEFAULTS, DEMO_VERIFICATION_HEURES, isDemoMode, selectPurgeUnits, selectWarningUnits, demoWarningContent, decideInstanceMode, resolveDemoConfig, type DemoConfig, type InstanceMode, type PurgeReason } from '@/lib/demo'
import { auditLog, logger } from '@/lib/logger'
import { sendEmail } from '@/lib/email'
import { emailLayout } from '@/lib/email-html'
import { resolveScaleConfig } from '@/lib/risk-scale'
import { upsertOrgConfig } from './org-config.server'

/**
 * Réglages démo EFFECTIFS : surcharges persistées (Configuration.demoConfig, éditables
 * par le SUPER_ADMIN) fusionnées avec les défauts. Lecture fraîche (pas de cache) pour
 * que les changements d'UI prennent effet immédiatement. Retombe sur les défauts si
 * la config est absente ou en cas d'erreur DB.
 */
export async function getDemoConfig(): Promise<DemoConfig> {
  try {
    const config = await prisma.configuration.findUnique({
      where: { id: 'global' },
      select: { demoConfig: true },
    })
    return resolveDemoConfig((config?.demoConfig ?? null) as Record<string, unknown> | null)
  } catch {
    return DEMO_DEFAULTS
  }
}

/**
 * Marqueur d'instance mémoïsé pour le process : une fois résolu à une valeur
 * concrète (PROD/DEMO), il est IMMUABLE en base, donc sûr à mettre en cache.
 * `__resetInstanceModeCache` sert uniquement aux tests.
 */
let cachedInstanceMode: InstanceMode | null = null
/** Réinitialise le cache du mode d'instance (démo/prod). Réservé aux tests. */
export function __resetInstanceModeCache(): void {
  cachedInstanceMode = null
}

/**
 * Vrai si l'instance contient déjà des données « réelles » (organisations autres
 * que la racine « global », ou analyses). Utilisé pour refuser de convertir en démo
 * une instance déjà peuplée.
 */
async function instanceHasRealData(): Promise<boolean> {
  const [orgs, analyses] = await Promise.all([
    prisma.organization.count({ where: { id: { not: 'global' } } }),
    prisma.analyse.count(),
  ])
  return orgs > 0 || analyses > 0
}

/**
 * Résout (et fige, à la première fois) l'identité de l'instance — PROD ou DEMO.
 * Garde-fou anti-bascule : cf. `decideInstanceMode` (logique pure). Toute tentative
 * refusée d'activer la démo (env démo sur une instance PROD ou déjà peuplée) est
 * journalisée en audit `DEMO_MODE_REFUSED`. Ne lève jamais : en cas d'erreur DB,
 * retombe sur PROD (le mode le plus sûr — jamais de purge).
 */
export async function resolveInstanceMode(): Promise<InstanceMode> {
  if (cachedInstanceMode) return cachedInstanceMode
  try {
    const config = await prisma.configuration.findUnique({
      where: { id: 'global' },
      select: { instanceMode: true },
    })
    const marker = (config?.instanceMode === 'DEMO' || config?.instanceMode === 'PROD')
      ? config.instanceMode
      : null
    const hasRealData = marker === null ? await instanceHasRealData() : false
    const decision = decideInstanceMode({ envDemo: isDemoMode(), marker, hasRealData })

    if (decision.persist) {
      // Fige le marqueur. UPSERT (et non updateMany) : sur une instance de démo
      // fraîchement déployée, la base est migrée mais PAS seedée → le singleton
      // Configuration n'existe pas encore ; sans création, le marqueur ne persiste
      // jamais et l'instance rebasculerait en PROD dès que des données existent.
      // On crée alors la Configuration avec les échelles par défaut.
      const scales = resolveScaleConfig(null)
      await prisma.configuration.upsert({
        where: { id: 'global' },
        update: { instanceMode: decision.mode },
        create: {
          id: 'global',
          nbNiveaux: scales.nbNiveaux,
          echelleGravite: scales.echelleGravite as unknown as object,
          echelleVraisemblance: scales.echelleVraisemblance as unknown as object,
          seuilsMatrice: scales.seuilsMatrice as unknown as object,
          matriceMode: scales.matriceMode,
          instanceMode: decision.mode,
        },
      }).catch(() => {})
    }
    if (decision.refusedDemo) {
      await auditLog('DEMO_MODE_REFUSED', {
        targetType: 'configuration',
        details: {
          reason: marker === 'PROD'
            ? 'ACRA_DEMO_MODE activé sur une instance stampée PROD (immuable)'
            : 'ACRA_DEMO_MODE activé sur une instance déjà peuplée de données réelles',
        },
      }).catch(() => {})
    }
    cachedInstanceMode = decision.mode
    return decision.mode
  } catch {
    return 'PROD'
  }
}

/**
 * Vrai si l'instance est un déploiement de DÉMO effectif : env `ACRA_DEMO_MODE=true`
 * ET marqueur d'instance figé à DEMO. C'est le SEUL prédicat qui doit garder les
 * comportements sensibles (purge, inscription self-service, bandeau) — jamais
 * `isDemoMode()` seul, qui ne lit que l'env et n'offre aucune protection anti-bascule.
 */
export async function isDemoInstance(): Promise<boolean> {
  if (!isDemoMode()) return false
  return (await resolveInstanceMode()) === 'DEMO'
}

/**
 * Inscription publique en self-service OUVERTE : soit l'instance est une DÉMO
 * (env ACRA_DEMO_MODE + marqueur figé), soit le SUPER_ADMIN a activé au runtime
 * `Configuration.publicSignupActive`. C'est le prédicat consommé par la route
 * d'inscription pour autoriser la création d'organisations isolées self-service.
 */
export async function isSignupOpen(): Promise<boolean> {
  if (await isDemoInstance()) return true
  try {
    const config = await prisma.configuration.findUnique({ where: { id: 'global' }, select: { publicSignupActive: true } })
    return config?.publicSignupActive === true
  } catch {
    return false
  }
}

function slugify(s: string): string {
  const dashed = s
    .normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .toLowerCase().replace(/[^a-z0-9]+/g, '-')
  // Retrait des tirets de bord sans expression régulière (évite un ReDoS polynomial, CodeQL).
  let debut = 0
  let fin = dashed.length
  while (debut < fin && dashed[debut] === '-') debut++
  while (fin > debut && dashed[fin - 1] === '-') fin--
  return dashed.slice(debut, fin).slice(0, 32) || 'org'
}

/** Inscription publique jamais confirmée : e-mail à vérifier, aucune connexion. */
const COMPTE_EN_ATTENTE = { emailVerificationRequired: true, emailVerified: null, lastLoginAt: null } as const

/** Délai laissé pour confirmer l'e-mail avant suppression du compte en attente (démo). */
const DELAI_VERIFICATION_MS = DEMO_VERIFICATION_HEURES * 60 * 60 * 1000

/**
 * Nombre d'organisations démo actives (hors organisation racine « global »). Celles dont tous les membres
 * sont des inscriptions jamais confirmées ne comptent pas : sinon, des inscriptions en masse avec de
 * fausses adresses fermaient la démo à tous (plafond atteint sans aucun utilisateur réel).
 */
export function activeDemoOrgCount(): Promise<number> {
  return prisma.organization.count({
    where: { actif: true, id: { not: 'global' }, NOT: { membres: { some: {}, every: { user: COMPTE_EN_ATTENTE } } } },
  })
}

/** Vrai si l'instance de démo a atteint son plafond d'organisations actives. */
export async function demoOrgCapReached(): Promise<boolean> {
  const cfg = await getDemoConfig()
  return (await activeDemoOrgCount()) >= cfg.maxActiveOrgs
}

/**
 * Crée une organisation démo dédiée à l'utilisateur et l'y rattache comme ADMIN
 * (scope SUBTREE, pour qu'il puisse tester toute la gouvernance de SON périmètre).
 * Slug unique dérivé du nom. Renvoie l'organisation créée.
 */
export async function createDemoOrgForUser(userId: string, displayName: string): Promise<{ id: string; nom: string }> {
  const nom = `Espace de démonstration — ${displayName}`.slice(0, 100)
  // Slug unique (suffixe incrémental si collision).
  const base = slugify(displayName)
  let slug = base
  for (let i = 2; ; i++) {
    const exists = await prisma.organization.findUnique({ where: { slug }, select: { id: true } })
    if (!exists) break
    slug = `${base}-${i}`.slice(0, 40)
    if (i > 200) { slug = `${base}-${Date.now().toString(36)}`.slice(0, 40); break }
  }

  const created = await prisma.organization.create({
    data: { nom, slug, parentId: null, path: '/' },
    select: { id: true, nom: true },
  })
  // Un nœud racine porte le chemin /<id>/ (aligné sur la création d'org standard).
  await prisma.organization.update({ where: { id: created.id }, data: { path: rootPath(created.id) } })

  await prisma.orgMembership.create({
    data: { userId, organizationId: created.id, role: 'ADMIN', scope: 'SUBTREE' },
  })
  // Parcours démo cyber : conformité (déjà active par défaut), référentiels/PSSI,
  // documents et dérogations. Les modules GRC plus larges restent désactivés.
  await upsertOrgConfig(created.id, { derogationsActive: true })
  return created
}

/**
 * Met à jour `lastActivityAt` d'une organisation (mode démo uniquement) — no-op
 * hors démo pour ne rien changer au comportement de prod. Ne lève jamais.
 */
export async function touchOrgActivity(orgId: string | null | undefined): Promise<void> {
  if (!orgId || orgId === 'global' || !isDemoMode()) return
  // `warnedAt` est conservé : un préavis antérieur à la nouvelle fenêtre n'empêche pas le
  // suivant (needsPurgeWarning), et une échéance fixe (plafond dur) n'est pas re-prévenue.
  await prisma.organization.updateMany({ where: { id: orgId }, data: { lastActivityAt: new Date() } }).catch(() => {})
}

/** Rafraîchit l'activité des organisations d'un utilisateur (à la connexion). */
export async function touchOrgActivityForUser(userId: string): Promise<void> {
  if (!isDemoMode()) return
  const memberships = await prisma.orgMembership.findMany({ where: { userId }, select: { organizationId: true } })
  const ids = memberships.map(m => m.organizationId).filter(id => id !== 'global')
  if (ids.length) {
    await prisma.organization.updateMany({ where: { id: { in: ids } }, data: { lastActivityAt: new Date() } }).catch(() => {})
  }
}

/** E-mail (FR) de préavis de purge, selon la cause de l'échéance (cf. demoWarningContent). */
function buildWarningEmail(to: string, orgName: string, days: number, reason: PurgeReason, hardCapDays: number): { to: string; subject: string; text: string; html: string } {
  const c = demoWarningContent(orgName, days, reason, hardCapDays)
  const text = `Bonjour,\n\n${c.paragraphs.join('\n\n')}\n\n— L'équipe ACRA`
  const html = emailLayout({ heading: c.heading, tone: 'warning', paragraphs: c.paragraphs, footer: "— L'équipe ACRA" })
  return { to, subject: c.subject, text, html }
}

/**
 * Envoie le préavis de purge, sur les mêmes sous-arbres que la purge (cf. selectWarningUnits) :
 * une sous-organisation active retient sa racine (pas de préavis pour une org qui ne sera pas
 * purgée), une racine expirante prévient UNE fois les ADMIN de la racine, que l'échéance vienne
 * de l'inactivité ou du plafond dur. Marque `warnedAt` pour ne prévenir qu'une fois par
 * échéance. Ne prévient jamais `global`. Marque `warnedAt` uniquement si au moins un e-mail
 * est parti (ou s'il n'y a aucun destinataire) — un SMTP indisponible n'engloutit donc pas le
 * préavis.
 */
export async function warnExpiringDemoOrgs(now: Date = new Date()): Promise<{ warned: number; orgIds: string[] }> {
  if (!(await isDemoInstance())) return { warned: 0, orgIds: [] }

  const cfg = await getDemoConfig()
  const orgs = await prisma.organization.findMany({
    // Toutes les organisations (désactivées comprises) pour suivre l'arbre complet, comme la purge.
    where: { id: { not: 'global' } },
    select: { id: true, nom: true, parentId: true, actif: true, createdAt: true, lastActivityAt: true, warnedAt: true },
  })
  const noms = new Map(orgs.map(o => [o.id, o.nom]))
  const orgIds: string[] = []
  for (const unit of selectWarningUnits(orgs, cfg, now)) {
    const members = await prisma.orgMembership.findMany({
      where: { organizationId: unit.rootId, role: 'ADMIN' },
      select: { user: { select: { email: true } } },
    })
    const emails = Array.from(new Set(members.map(m => m.user?.email).filter((e): e is string => !!e)))
    let sent = false
    for (const to of emails) {
      const r = await sendEmail(buildWarningEmail(to, noms.get(unit.rootId) ?? '', unit.daysUntilPurge, unit.reason, cfg.hardCapDays))
      if (r.ok) sent = true
    }
    // Ne consomme le préavis que si l'envoi a abouti (ou s'il n'y a personne à prévenir).
    if (sent || emails.length === 0) {
      await prisma.organization.update({ where: { id: unit.rootId }, data: { warnedAt: new Date() } }).catch(() => {})
      await auditLog('DEMO_ORG_WARNED', {
        targetType: 'organization', targetId: unit.rootId,
        details: { days: unit.daysUntilPurge, reason: unit.reason, recipients: emails.length },
      })
      orgIds.push(unit.rootId)
    }
  }
  return { warned: orgIds.length, orgIds }
}

/** Résultat d'une purge : organisations supprimées, et racines de sous-arbre en échec. */
export interface DemoPurgeResult {
  purged: number
  orgIds: string[]
  failed: string[]
}

/**
 * Supprime un sous-arbre d'organisations démo (`orgIds`, les plus profondes d'abord) en une
 * transaction. Les clés étrangères non en cascade sont traitées explicitement, dans l'ordre
 * (cf. DEMO_PURGE_FK_GEREES, vérifiée contre le schéma par un test de garde). Rien n'est
 * supprimé pour une AUTRE organisation : si l'une utilise un service d'un tiers du sous-arbre,
 * la clé TierServiceUsage → TierService bloque et toute la transaction est annulée.
 */
async function purgeOrgSubtree(orgIds: string[]): Promise<void> {
  const dans = { in: orgIds }
  await prisma.$transaction([
    // Analyse.organizationId sans cascade (leurs enfants cascadent).
    prisma.analyse.deleteMany({ where: { organizationId: dans } }),
    // Tiers, services TIC, registre d'informations (FK Restrict, PR #291).
    prisma.tierServiceUsage.deleteMany({ where: { organizationId: dans } }),
    prisma.tierContractBeneficiary.deleteMany({ where: { organizationId: dans } }),
    // Contrats TIC du sous-arbre : cascade vers leurs offres (TierContractService) et bénéficiaires.
    prisma.arrangementTic.deleteMany({ where: { organizationId: dans } }),
    prisma.tierService.deleteMany({ where: { tier: { rootOrganizationId: dans } } }),
    prisma.tier.deleteMany({ where: { rootOrganizationId: dans } }),
    // Arbre (parentId en SetNull) : une à une, les plus profondes d'abord.
    ...orgIds.map(id => prisma.organization.delete({ where: { id } })),
  ])
}

/**
 * Purge les organisations démo expirées (inactivité ou cap dur — cf. selectPurgeUnits) :
 * chaque sous-arbre expiré est supprimé d'un bloc (purgeOrgSubtree), puis les comptes de
 * démo devenus orphelins. Une organisation en échec est journalisée et renvoyée dans
 * `failed` sans empêcher les suivantes ; ses comptes sont conservés. Ne touche jamais `global`.
 */
export async function purgeExpiredDemoOrgs(now: Date = new Date()): Promise<DemoPurgeResult> {
  // Garde-fou DUR (défense en profondeur) : ne JAMAIS purger si l'instance n'est pas
  // une démo prouvée (env + marqueur figé). Protège même un appelant qui oublierait
  // de vérifier en amont — une instance de prod flippée en démo ne détruit rien.
  if (!(await isDemoInstance())) return { purged: 0, orgIds: [], failed: [] }

  const cfg = await getDemoConfig()
  const orgs = await prisma.organization.findMany({
    // Toutes les organisations (désactivées comprises) pour suivre l'arbre complet ;
    // seules les actives peuvent être racines de purge (selectPurgeUnits).
    where: { id: { not: 'global' } },
    select: { id: true, parentId: true, actif: true, createdAt: true, lastActivityAt: true },
  })
  const orgIds: string[] = []
  const failed: string[] = []
  for (const unit of selectPurgeUnits(orgs, cfg, now)) {
    const members = await prisma.orgMembership.findMany({ where: { organizationId: { in: unit.orgIds } }, select: { userId: true } })
    const memberIds = Array.from(new Set(members.map(m => m.userId)))
    try {
      await purgeOrgSubtree(unit.orgIds)
    } catch (e) {
      // Identifiant d'organisation et code d'erreur seulement : aucune donnée personnelle.
      const code = (e as { code?: unknown })?.code
      logger.error('Purge démo : échec de suppression d\'une organisation', {
        organizationId: unit.rootId, orgCount: unit.orgIds.length,
        code: typeof code === 'string' ? code : undefined,
        error: e instanceof Error ? e.name : 'Error',
      })
      failed.push(unit.rootId)
      continue
    }
    // Comptes de démo jetables : supprimer ceux qui n'ont plus aucune organisation.
    for (const uid of memberIds) {
      const remaining = await prisma.orgMembership.count({ where: { userId: uid } })
      if (remaining === 0) await prisma.user.delete({ where: { id: uid } }).catch(() => {})
    }
    orgIds.push(...unit.orgIds)
  }
  return { purged: orgIds.length, orgIds, failed }
}

/**
 * Supprime les inscriptions publiques jamais confirmées après 24 h, avec leur organisation (démo prouvée
 * uniquement). Prudence : un compte ayant une analyse, ou rattaché à « global », à une organisation partagée,
 * ou pourvue de sous-organisations ou d'analyses, est laissé intact. Le compte part d'abord, SOUS CONDITION
 * qu'il soit toujours en attente : une confirmation simultanée l'emporte et conserve l'organisation.
 */
export async function purgeComptesNonVerifies(now: Date = new Date()): Promise<{ comptes: number; orgIds: string[]; failed: string[] }> {
  if (!(await isDemoInstance())) return { comptes: 0, orgIds: [], failed: [] }
  const where = { ...COMPTE_EN_ATTENTE, createdAt: { lt: new Date(now.getTime() - DELAI_VERIFICATION_MS) }, analyses: { none: {} } }
  const users = await prisma.user.findMany({
    where: { ...where, memberships: { every: { organization: { id: { not: 'global' }, enfants: { none: {} }, analyses: { none: {} } } } } },
    select: { id: true, memberships: { select: { organization: { select: { id: true, membres: { select: { userId: true } } } } } } },
    orderBy: { createdAt: 'asc' },
    take: 500, // borne par passage (toutes les heures)
  })
  let comptes = 0
  const orgIds: string[] = []
  const failed: string[] = []
  for (const u of users) {
    const orgs = u.memberships.map(m => m.organization)
    if (orgs.some(o => o.membres.some(m => m.userId !== u.id))) continue
    const { count } = await prisma.user.deleteMany({ where: { ...where, id: u.id } })
    if (count === 0) continue
    comptes++
    for (const o of orgs) {
      try {
        await purgeOrgSubtree([o.id])
        orgIds.push(o.id)
      } catch (e) {
        logger.error('Purge démo : échec de suppression d\'une organisation non vérifiée', { organizationId: o.id, error: e instanceof Error ? e.name : 'Error' })
        failed.push(o.id)
      }
    }
  }
  return { comptes, orgIds, failed }
}
