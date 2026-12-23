/**
 * demo.ts — Mode « ACRA-Demo » (site de démonstration pour early adopters).
 *
 * Principe : MÊME base de code qu'ACRA, comportement démo activé par la variable
 * d'environnement `ACRA_DEMO_MODE=true` (interrupteur maître, posé uniquement sur
 * le déploiement de démo). Les réglages fins (fenêtres de purge, caps) sont
 * surchargeables par le super-admin via la Configuration globale (phase ultérieure).
 *
 * Comportements démo :
 *  - inscription self-service → chaque testeur obtient SA propre organisation dont
 *    il est ADMIN (jamais SUPER_ADMIN) ;
 *  - purge automatique des organisations démo : après `inactivityDays` sans activité
 *    OU au bout de `hardCapDays` depuis la création (le plus tôt des deux) ;
 *  - bandeau de démonstration (export des données / contact) et mentions RGPD.
 *
 * La logique de dates est PURE → testée unitairement (demo.test.ts).
 */

/** Interrupteur maître : le mode démo est actif si la variable d'env vaut "true". */
export function isDemoMode(): boolean {
  return process.env.ACRA_DEMO_MODE === 'true'
}

/**
 * Identité figée d'une instance : décidée UNE fois puis persistée (cf. demo-server
 * `resolveInstanceMode`). Sert de garde-fou : une instance de PROD ne peut jamais
 * devenir une instance de DEMO, même si `ACRA_DEMO_MODE` est activé par erreur.
 */
export type InstanceMode = 'PROD' | 'DEMO'

/**
 * Décide (logique PURE) le mode d'instance à partir de l'état env + DB.
 *  - marqueur déjà posé → IMMUABLE (on ne le réécrit pas) ; si l'env réclame le
 *    mode démo alors que l'instance est stampée PROD → `refusedDemo` (à auditer) ;
 *  - marqueur absent → on le pose : DEMO seulement si l'env démo est actif ET que
 *    l'instance est vierge de données réelles ; sinon PROD (avec refus signalé si
 *    l'env démo était demandé sur une instance déjà peuplée).
 *
 * @returns mode retenu, `persist` (faut-il écrire le marqueur), `refusedDemo`
 *          (tentative d'activer la démo bloquée → alerte de sécurité).
 */
export function decideInstanceMode(input: {
  envDemo: boolean
  marker: InstanceMode | null
  hasRealData: boolean
}): { mode: InstanceMode; persist: boolean; refusedDemo: boolean } {
  const { envDemo, marker, hasRealData } = input
  if (marker !== null) {
    return { mode: marker, persist: false, refusedDemo: envDemo && marker === 'PROD' }
  }
  if (envDemo && !hasRealData) {
    return { mode: 'DEMO', persist: true, refusedDemo: false }
  }
  if (envDemo && hasRealData) {
    // Instance déjà peuplée : refus de la conversion en démo (anti-destruction).
    return { mode: 'PROD', persist: true, refusedDemo: true }
  }
  return { mode: 'PROD', persist: true, refusedDemo: false }
}

/** Configuration du mode démo de l'instance (délai de purge des organisations inactives, ouverture des inscriptions…). */
export interface DemoConfig {
  /** Jours sans activité avant purge d'une organisation démo. */
  inactivityDays: number
  /** Plafond absolu (jours depuis la création) quelle que soit l'activité. */
  hardCapDays: number
  /** Nombre de jours avant expiration où l'on prévient le testeur. */
  warningDays: number
  /** Nombre max d'analyses par organisation démo (anti-abus). */
  maxAnalysesPerOrg: number
  /** Nombre max d'organisations démo actives sur l'instance (anti-abus). */
  maxActiveOrgs: number
}

/** Réglages par défaut du mode démo (surchargeables par le super-admin). */
export const DEMO_DEFAULTS: DemoConfig = {
  inactivityDays: 30,
  hardCapDays: 90,
  warningDays: 7,
  maxAnalysesPerOrg: 50,
  maxActiveOrgs: 200,
}

/**
 * Fusionne les réglages persistés (Configuration globale) avec les défauts.
 * Toute valeur absente/invalide retombe sur le défaut. Pur (pas d'accès DB).
 */
export function resolveDemoConfig(overrides?: Partial<Record<keyof DemoConfig, unknown>> | null): DemoConfig {
  const pick = (k: keyof DemoConfig): number => {
    const v = Number(overrides?.[k])
    return Number.isFinite(v) && v > 0 ? Math.floor(v) : DEMO_DEFAULTS[k]
  }
  return {
    inactivityDays:    pick('inactivityDays'),
    hardCapDays:       pick('hardCapDays'),
    warningDays:       pick('warningDays'),
    maxAnalysesPerOrg: pick('maxAnalysesPerOrg'),
    maxActiveOrgs:     pick('maxActiveOrgs'),
  }
}

/**
 * Vrai si une organisation démo a atteint son plafond d'analyses (anti-abus sur le
 * site public). Pur → testé unitairement. `count` = nombre d'analyses de l'org.
 */
export function analysisCapReached(count: number, cfg: DemoConfig = DEMO_DEFAULTS): boolean {
  return count >= cfg.maxAnalysesPerOrg
}

/**
 * Vrai si la connexion doit être bloquée faute de vérification d'e-mail.
 * F07 (CWE-841) : l'obligation ne dépend plus SEULEMENT du mode démo. Elle est
 * exigée si l'instance est en démo OU si le COMPTE la requiert
 * (`accountRequires`, posé par l'inscription publique) — tant que l'adresse n'est
 * pas validée. Les comptes provisionnés par un admin/IdP ont `accountRequires`
 * false et ne sont pas bloqués hors démo. Pur.
 */
export function requiresEmailVerification(opts: {
  demo: boolean
  accountRequires: boolean
  emailVerified: Date | string | null | undefined
}): boolean {
  return (opts.demo || opts.accountRequires) && !opts.emailVerified
}

const DAY_MS = 24 * 60 * 60 * 1000

/** Délai (heures) laissé pour confirmer l'e-mail avant suppression du compte en attente (démo). */
export const DEMO_VERIFICATION_HEURES = 24

interface OrgLifecycle {
  createdAt: Date
  lastActivityAt?: Date | null
}

/**
 * Date de purge d'une organisation démo : le plus TÔT entre
 *   - dernière activité + inactivityDays (ou création si aucune activité) ;
 *   - création + hardCapDays.
 */
export function orgExpiresAt(org: OrgLifecycle, cfg: DemoConfig = DEMO_DEFAULTS): Date {
  const last = org.lastActivityAt ?? org.createdAt
  const inactivity = last.getTime() + cfg.inactivityDays * DAY_MS
  const hardCap = org.createdAt.getTime() + cfg.hardCapDays * DAY_MS
  return new Date(Math.min(inactivity, hardCap))
}

/** Vrai si l'organisation démo doit être purgée à `now`. */
export function isOrgExpired(org: OrgLifecycle, cfg: DemoConfig = DEMO_DEFAULTS, now: Date = new Date()): boolean {
  return now.getTime() >= orgExpiresAt(org, cfg).getTime()
}

/** Nombre de jours (arrondi au supérieur) avant purge ; 0 si déjà expirée. */
export function daysUntilPurge(org: OrgLifecycle, cfg: DemoConfig = DEMO_DEFAULTS, now: Date = new Date()): number {
  const remainingMs = orgExpiresAt(org, cfg).getTime() - now.getTime()
  return remainingMs <= 0 ? 0 : Math.ceil(remainingMs / DAY_MS)
}

/** Vrai si l'on est dans la fenêtre de préavis (proche expiration, pas encore expirée). */
export function shouldWarn(org: OrgLifecycle, cfg: DemoConfig = DEMO_DEFAULTS, now: Date = new Date()): boolean {
  const d = daysUntilPurge(org, cfg, now)
  return d > 0 && d <= cfg.warningDays
}

/**
 * Vrai s'il faut ENVOYER le préavis de purge à une organisation démo : elle est dans
 * la fenêtre de préavis ET n'a pas encore été prévenue POUR CETTE ÉCHÉANCE (`warnedAt`
 * antérieur au début de la fenêtre courante = préavis d'une échéance passée, repoussée
 * depuis par l'activité). Ainsi une échéance qui ne recule pas (plafond dur) ne
 * déclenche qu'un préavis, même si le testeur se reconnecte. Pur → testé unitairement.
 */
export function needsPurgeWarning(
  org: OrgLifecycle & { warnedAt?: Date | string | null },
  cfg: DemoConfig = DEMO_DEFAULTS,
  now: Date = new Date(),
): boolean {
  if (!shouldWarn(org, cfg, now)) return false
  if (!org.warnedAt) return true
  const debutFenetre = orgExpiresAt(org, cfg).getTime() - cfg.warningDays * DAY_MS
  return new Date(org.warnedAt).getTime() < debutFenetre
}

/** Cause de l'échéance de purge : plafond dur (fixe) ou inactivité (repoussée par l'activité). */
export type PurgeReason = 'HARD_CAP' | 'INACTIVITY'

/** Cause de l'échéance retenue par `orgExpiresAt` (plafond dur si les deux coïncident). Pur. */
export function purgeReason(org: OrgLifecycle, cfg: DemoConfig = DEMO_DEFAULTS): PurgeReason {
  const hardCap = org.createdAt.getTime() + cfg.hardCapDays * DAY_MS
  return orgExpiresAt(org, cfg).getTime() >= hardCap ? 'HARD_CAP' : 'INACTIVITY'
}

/**
 * Contenu (FR) du préavis de purge selon sa cause. Au plafond dur, l'échéance est fixe :
 * le message ne promet pas qu'une reconnexion prolonge l'espace et invite à exporter.
 */
export function demoWarningContent(orgName: string, days: number, reason: PurgeReason, hardCapDays: number): {
  subject: string; heading: string; paragraphs: string[]
} {
  const j = days <= 1 ? '1 jour' : `${days} jours`
  const exporter = 'Vous pouvez exporter vos données de test depuis le bandeau de démonstration.'
  if (reason === 'HARD_CAP') {
    return {
      subject: 'ACRA (démo) — vos données de test seront bientôt supprimées',
      heading: 'Votre espace de démonstration arrive au terme de sa durée de vie',
      paragraphs: [
        `Votre espace « ${orgName} » sera automatiquement supprimé dans ${j} : il atteint la durée de vie maximale d'un espace de démonstration (${hardCapDays} jours).`,
        `Cette échéance est fixe : une reconnexion ne la repousse pas. ${exporter}`,
      ],
    }
  }
  return {
    subject: 'ACRA (démo) — vos données de test seront bientôt supprimées',
    heading: 'Votre espace de démonstration expire bientôt',
    paragraphs: [
      `Votre espace « ${orgName} » sera automatiquement supprimé dans ${j} faute d'activité récente.`,
      `Pour le conserver, reconnectez-vous (le compte à rebours repart). ${exporter}`,
    ],
  }
}

// ─── Purge des organisations démo : sous-arbres et clés étrangères ────────────

/**
 * Clés étrangères NON en cascade que `purgeExpiredDemoOrgs` traite explicitement
 * (« Modèle.champ » → traitement). Un test de garde (demo-purge.test.ts) lit le schéma
 * Prisma : toute clé vers Organization qui n'est pas en cascade, et toute clé bloquante
 * (Restrict) quelle que soit sa cible, doit figurer ici — un nouveau modèle oublié fait
 * donc échouer la CI au lieu de faire planter la purge en production.
 */
export const DEMO_PURGE_FK_GEREES: Readonly<Record<string, string>> = {
  'Organization.parent': 'sous-arbre purgé d\'un bloc, sous-organisations les plus profondes d\'abord',
  'Analyse.organization': 'analyses supprimées explicitement (leurs enfants cascadent)',
  'Analyse.user': 'compte supprimé seulement s\'il est orphelin ; conservé s\'il est auteur ailleurs',
  'TierServiceUsage.organization': 'usages de services des organisations purgées supprimés',
  'TierServiceUsage.tierService': 'usages supprimés avant les services ; un usage d\'une autre organisation fait échouer la purge de l\'org (rien de détruit)',
  'TierContractBeneficiary.organization': 'bénéficiaires de contrats TIC des organisations purgées supprimés',
  'TierContractService.tierService': 'contrats TIC des organisations purgées supprimés (cascade vers leurs offres) avant les services',
  'TierService.tier': 'services des tiers racines supprimés avant les tiers',
  'Tier.rootOrganization': 'tiers dont l\'organisation purgée est la racine supprimés',
  'Entite.organisationLiee': 'SetNull : l\'entité appartient à une autre organisation, seul le lien est effacé',
}

/** Organisation candidate à la purge (arbre suivi par `parentId`). */
export interface PurgeCandidate {
  id: string
  parentId: string | null
  createdAt: Date
  lastActivityAt?: Date | null
  /** Organisation désactivée : jamais racine de purge, mais supprimée avec son parent. */
  actif?: boolean
}

/** Unité de purge : une organisation et tous ses descendants, les plus profonds d'abord. */
export interface PurgeUnit {
  rootId: string
  orgIds: string[]
}

/**
 * Choisit les sous-arbres à purger. Une organisation n'est purgée qu'AVEC ses descendants
 * (la clé parent → enfant n'étant pas en cascade, supprimer le parent seul laisserait des
 * enfants détachés au chemin périmé). Son expiration se calcule sur sa propre date de
 * création (plafond dur) et la DERNIÈRE activité du sous-arbre : une sous-organisation
 * encore utilisée retient sa racine. Un sous-arbre inclus dans un autre déjà retenu n'est
 * pas répété. L'arbre est suivi par `parentId` (le `path` peut être transitoirement « / »).
 * Une organisation désactivée n'est jamais racine (elle part avec son parent).
 * Ne retient jamais « global ». Pur → testé.
 */
/** Arbre des organisations candidates (hors « global ») : descendants, ancêtres, échéance du sous-arbre. */
function purgeTree(orgs: PurgeCandidate[], cfg: DemoConfig) {
  const pool = orgs.filter(o => o.id !== 'global')
  const enfants = new Map<string, PurgeCandidate[]>()
  for (const o of pool) if (o.parentId) enfants.set(o.parentId, [...(enfants.get(o.parentId) ?? []), o])
  /** Descendants en largeur (garde anti-cycle), donc triés du moins au plus profond. */
  const descendants = (o: PurgeCandidate): PurgeCandidate[] => {
    const vus = new Set([o.id]); const res: PurgeCandidate[] = []; let niveau = [o]
    while (niveau.length) {
      niveau = niveau.flatMap(n => enfants.get(n.id) ?? []).filter(d => !vus.has(d.id) && vus.add(d.id))
      res.push(...niveau)
    }
    return res
  }
  /** Cycle de vie du sous-arbre : création propre (plafond dur), DERNIÈRE activité du sous-arbre. */
  const lifecycle = (o: PurgeCandidate): OrgLifecycle => {
    const activites = [o, ...descendants(o)].map(d => (d.lastActivityAt ?? d.createdAt).getTime())
    return { createdAt: o.createdAt, lastActivityAt: new Date(Math.max(...activites)) }
  }
  const parDId = new Map(pool.map(o => [o.id, o]))
  /** Ancêtres connus, du parent vers la racine (garde anti-cycle). */
  const ancetres = (o: PurgeCandidate): PurgeCandidate[] => {
    const vus = new Set<string>(); const res: PurgeCandidate[] = []
    for (let p = o.parentId; p && !vus.has(p); p = parDId.get(p)?.parentId ?? null) {
      vus.add(p)
      const a = parDId.get(p)
      if (a) res.push(a)
    }
    return res
  }
  const actives = pool.filter(o => o.actif !== false)
  const expiresAt = new Map(actives.map(o => [o.id, orgExpiresAt(lifecycle(o), cfg).getTime()]))
  return { pool, actives, descendants, lifecycle, ancetres, expiresAt }
}

/**
 * Choisit les sous-arbres à purger. Une organisation n'est purgée qu'AVEC ses descendants
 * (la clé parent → enfant n'étant pas en cascade, supprimer le parent seul laisserait des
 * enfants détachés au chemin périmé). Son expiration se calcule sur sa propre date de
 * création (plafond dur) et la DERNIÈRE activité du sous-arbre : une sous-organisation
 * encore utilisée retient sa racine. Un sous-arbre inclus dans un autre déjà retenu n'est
 * pas répété. L'arbre est suivi par `parentId` (le `path` peut être transitoirement « / »).
 * Une organisation désactivée n'est jamais racine (elle part avec son parent).
 * Ne retient jamais « global ». Pur → testé.
 */
export function selectPurgeUnits(orgs: PurgeCandidate[], cfg: DemoConfig = DEMO_DEFAULTS, now: Date = new Date()): PurgeUnit[] {
  const { pool, actives, descendants, ancetres, expiresAt } = purgeTree(orgs, cfg)
  const expirees = new Set(actives.filter(o => now.getTime() >= expiresAt.get(o.id)!).map(o => o.id))
  return pool
    .filter(o => expirees.has(o.id) && !ancetres(o).some(a => expirees.has(a.id)))
    .map(o => ({ rootId: o.id, orgIds: [...descendants(o).reverse().map(d => d.id), o.id] }))
}

/** Organisation candidate au préavis : candidate à la purge + date du dernier préavis. */
export interface WarningCandidate extends PurgeCandidate {
  warnedAt?: Date | string | null
}

/** Préavis à envoyer : racine du sous-arbre qui sera purgé, délai et cause de l'échéance. */
export interface WarningUnit {
  rootId: string
  daysUntilPurge: number
  reason: PurgeReason
}

/**
 * Choisit les organisations à prévenir, sur les MÊMES sous-arbres que `selectPurgeUnits` :
 * échéance du sous-arbre (plafond dur propre, dernière activité du sous-arbre) dans la
 * fenêtre `warningDays`, pas encore prévenue pour cette échéance (`needsPurgeWarning`).
 * Une sous-organisation active retient sa racine (pas de préavis pour une org qui ne sera
 * pas purgée) ; une descendante dont un ancêtre actif expire au plus tard en même temps
 * part avec lui et n'est pas prévenue séparément (un seul préavis, à la racine).
 * Ne retient jamais « global » ni une organisation désactivée. Pur → testé.
 */
export function selectWarningUnits(orgs: WarningCandidate[], cfg: DemoConfig = DEMO_DEFAULTS, now: Date = new Date()): WarningUnit[] {
  const { actives, lifecycle, ancetres, expiresAt } = purgeTree(orgs, cfg)
  return (actives as WarningCandidate[])
    .filter(o => needsPurgeWarning({ ...lifecycle(o), warnedAt: o.warnedAt }, cfg, now))
    .filter(o => !ancetres(o).some(a => expiresAt.has(a.id) && expiresAt.get(a.id)! <= expiresAt.get(o.id)!))
    .map(o => ({ rootId: o.id, daysUntilPurge: daysUntilPurge(lifecycle(o), cfg, now), reason: purgeReason(lifecycle(o), cfg) }))
}

// ─── Inscription publique en self-service (configurable, #Valider) ───────────
// Décide du sort d'une inscription selon : est-ce le TOUT PREMIER compte,
// l'inscription publique est-elle ouverte. Dans tous les modes, l'admin initial
// passe par la CLI locale,
// jamais par une route publique. Pur → testé.
export type SignupOutcome =
  | { allowed: false }
  | {
      allowed: true
      /** Rôle d'INSTANCE du nouveau compte. */
      instanceRole: 'ANALYSTE'
      /** Provisionner une organisation isolée dont l'inscrit est ADMIN. */
      provisionOrg: boolean
      /** Exiger la vérification d'e-mail avant connexion. */
      requireEmailVerif: boolean
      /** Appliquer le plafond anti-abus (nb d'organisations actives). */
      enforceCap: boolean
    }

/** Décide de l'inscription publique ; l'amorçage initial exige la CLI locale. */
export function resolveSignupDecision(p: { isFirstUser: boolean; signupOpen: boolean }): SignupOutcome {
  // Aucun administrateur ne peut être créé via une inscription publique.
  if (p.isFirstUser) return { allowed: false }
  // Inscrits suivants : uniquement si l'inscription publique est OUVERTE. Chacun
  // obtient son organisation isolée (ADMIN), avec vérification d'e-mail + plafond.
  // Fermée par défaut → ferme le risque d'inscription ouverte (F004) sur une instance
  // de production tant que le SUPER_ADMIN ne l'ouvre pas explicitement.
  if (p.signupOpen) {
    return { allowed: true, instanceRole: 'ANALYSTE', provisionOrg: true, requireEmailVerif: true, enforceCap: true }
  }
  return { allowed: false }
}
