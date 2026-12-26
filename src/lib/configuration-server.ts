/**
 * configuration-server.ts — Récupération server-only de l'échelle commune.
 *
 * Isolé de `risk-scale.ts` (pur, importable côté client) car ce module dépend de
 * Prisma et ne doit jamais être embarqué dans un bundle client.
 *
 * L'échelle/seuils partagés sont un singleton (`Configuration` id="global") réglé par le
 * SUPER_ADMIN, ou par l'ADMIN d'une instance à une seule organisation (la ligne porte aussi les réglages d'instance) ; en portée PER_ORG, chaque
 * organisation a sa propre ligne, réglée par son ADMIN. À défaut, valeurs par défaut.
 */

import type { Prisma } from '@prisma/client'
import { prisma } from '@/lib/prisma'
import { classeurParOrganisation, resolveScaleConfig, type Classeur, type ScaleConfig } from '@/lib/risk-scale'
import { isDemoMode } from '@/lib/demo'

export const ROOT_ORG_ID = 'global'

// ─── Singleton d'instance : création à la volée (E-K3) ───────────────────────
// Sur une installation neuve (base migrée, jamais seedée) la ligne « global »
// n'existe pas : un `update` échouerait (P2025 → 500). Toute écriture de réglage
// d'instance passe donc par `updateGlobalConfiguration`, qui crée la ligne avec
// les échelles par défaut (`resolveScaleConfig(null)`, même source que la lecture)
// puis applique le réglage. Les colonnes non fournies prennent leur défaut Prisma.

/** Données de création du singleton : échelles par défaut + réglages fournis. */
export function globalConfigurationCreate(data: Partial<Prisma.ConfigurationCreateInput> = {}): Prisma.ConfigurationCreateInput {
  const sc = resolveScaleConfig(null)
  return {
    id: ROOT_ORG_ID,
    nbNiveaux: sc.nbNiveaux,
    echelleGravite: sc.echelleGravite as unknown as Prisma.InputJsonValue,
    echelleVraisemblance: sc.echelleVraisemblance as unknown as Prisma.InputJsonValue,
    seuilsMatrice: sc.seuilsMatrice as unknown as Prisma.InputJsonValue,
    matriceMode: sc.matriceMode,
    ...data,
  }
}

/** Écrit un réglage d'instance sur le singleton « global », en le créant s'il manque. */
export function updateGlobalConfiguration<S extends Prisma.ConfigurationSelect>(
  data: Partial<Prisma.ConfigurationCreateInput>,
  select?: S,
) {
  return prisma.configuration.upsert({
    where: { id: ROOT_ORG_ID },
    create: globalConfigurationCreate(data),
    update: data,
    ...(select ? { select } : {}),
  }) as unknown as Promise<Prisma.ConfigurationGetPayload<{ select: S }>>
}
/** Portée des échelles de cotation : partagées par toute l'instance (SHARED) ou propres à chaque organisation (PER_ORG). */
export type ScalesScope = 'SHARED' | 'PER_ORG'

/**
 * Une démo publique ne partage jamais les échelles entre organisations : chaque
 * inscription y obtient son propre espace et ne doit pas influencer les autres.
 */
export function resolveEffectiveScalesScope(configured: ScalesScope, demoMode: boolean): ScalesScope {
  return demoMode ? 'PER_ORG' : configured
}

/**
 * Portée des échelles (réglage INSTANCE, lu sur la config racine) :
 *  - SHARED  : échelle/matrice commune à toutes les organisations (mode « groupe ») ;
 *  - PER_ORG : chaque organisation peut avoir ses propres échelles (mode « consultant »).
 */
export async function getScalesScope(): Promise<ScalesScope> {
  const root = await prisma.organizationConfig.findUnique({ where: { id: ROOT_ORG_ID }, select: { scalesScope: true } })
  const configured: ScalesScope = (root as any)?.scalesScope === 'PER_ORG' ? 'PER_ORG' : 'SHARED'
  return resolveEffectiveScalesScope(configured, isDemoMode())
}

/** Id de la Configuration à ÉDITER pour une organisation, selon le mode. */
export async function resolveScaleConfigTargetId(orgId?: string | null): Promise<string> {
  const scope = await getScalesScope()
  return scope === 'PER_ORG' && orgId ? orgId : ROOT_ORG_ID
}

/**
 * Échelle EFFECTIVE pour une organisation. En mode SHARED (ou sans org) : la config
 * racine. En mode PER_ORG : la Configuration la plus proche en remontant le chemin
 * (org → ancêtres → racine), sinon valeurs par défaut.
 */
export async function getEffectiveScaleConfig(orgId?: string | null): Promise<ScaleConfig> {
  const scope = await getScalesScope()
  if (scope === 'SHARED' || !orgId) {
    const config = await prisma.configuration.findUnique({ where: { id: ROOT_ORG_ID } })
    return resolveScaleConfig(config as unknown as Partial<ScaleConfig> | null)
  }
  const org = await prisma.organization.findUnique({ where: { id: orgId }, select: { path: true } })
  // Chemin absent ou dégénéré (« / ») : l'organisation seule (même règle que getOrgConfig).
  const fromPath = org?.path ? org.path.split('/').filter(Boolean) : []
  const idsRootToSelf = fromPath.length ? fromPath : [orgId]
  const rows = await prisma.configuration.findMany({ where: { id: { in: idsRootToSelf } } })
  const byId = new Map(rows.map(r => [r.id, r]))
  for (const id of idsRootToSelf.slice().reverse()) {
    const r = byId.get(id)
    if (r) return resolveScaleConfig(r as unknown as Partial<ScaleConfig>)
  }
  return resolveScaleConfig(null)
}

/**
 * Échelles effectives de plusieurs organisations (vues consolidées), en trois requêtes au plus quel que soit le nombre
 * d'organisations ou de risques. Même résolution que `getEffectiveScaleConfig`.
 */
export async function getEffectiveScaleConfigs(orgIds: readonly (string | null | undefined)[]): Promise<(orgId?: string | null) => ScaleConfig> {
  const ids = [...new Set(orgIds.filter((x): x is string => !!x))]
  if (await getScalesScope() === 'SHARED' || ids.length === 0) {
    const commune = resolveScaleConfig(await prisma.configuration.findUnique({ where: { id: ROOT_ORG_ID } }) as unknown as Partial<ScaleConfig> | null)
    return () => commune
  }
  const orgs = await prisma.organization.findMany({ where: { id: { in: ids } }, select: { id: true, path: true } })
  const chemins = new Map(orgs.map(o => { const p = (o.path ?? '').split('/').filter(Boolean); return [o.id, p.length ? p : [o.id]] as const }))
  const rows = await prisma.configuration.findMany({ where: { id: { in: [...new Set([ROOT_ORG_ID, ...[...chemins.values()].flat()])] } } })
  const parId = new Map(rows.map(r => [r.id, resolveScaleConfig(r as unknown as Partial<ScaleConfig>)]))
  const defaut = resolveScaleConfig(null)
  return orgId => {
    if (!orgId) return parId.get(ROOT_ORG_ID) ?? defaut // sans organisation : ligne racine, comme getEffectiveScaleConfig(null)
    const proche = [...(chemins.get(orgId) ?? [orgId])].reverse().find(id => parId.has(id))
    return (proche && parId.get(proche)) || defaut
  }
}

/** Classeur de risques par organisation (`classer(orgId)({ score, gravite, vraisemblance })`). */
export async function getClasseurs(orgIds: readonly (string | null | undefined)[]): Promise<(orgId?: string | null) => Classeur> {
  return classeurParOrganisation(await getEffectiveScaleConfigs(orgIds))
}
