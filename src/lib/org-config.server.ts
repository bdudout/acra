/**
 * org-config.server.ts — Résolution SERVEUR de la configuration d'une organisation
 * (multi-organisation, L2). Récupère le row de l'organisation et de ses ancêtres
 * (via le chemin matérialisé), puis applique l'héritage (`resolveOrgConfig`).
 *
 * Rétrocompatible : sans organisation (ou organisation racine « global »), renvoie
 * la config de la racine fusionnée aux défauts — identique au comportement singleton.
 */

import { prisma } from '@/lib/prisma'
import { clesHeriteesALaCreation, clesHeriteesApresEcriture, resolveOrgConfig, valeursACopierALaCreation, type RawOrgConfig, type OrgConfigResolved } from '@/lib/org-config'
import { resolveModuleActivation, sanitizeModulesPolicy } from '@/lib/module-policy'
import { resoudreQuatreYeux } from '@/lib/quatre-yeux-config'

export const CONFIG_SELECT = {
  entitesMesures: true,
  typesImpacts: true,
  referentielsActifs: true,
  referentielsDesactives: true,
  qualificationQuestionnaire: true,
  strategiesTraitement: true,
  exemplesAteliers: true,
  echellesEcosysteme: true,
  qualificationActive: true,
  qualificationObligatoire: true,
  conformiteActive: true,
  conformiteNiveau: true,
  conformiteSnapshotMode: true,
  conformiteSnapshotPeriode: true,
  conseilsAteliersActive: true,
  acceptationRisquesActive: true,
  gelApresAcceptationActive: true,
  interdireAutoApprobation: true,
  quatreYeuxNiveau: true,
  quatreYeuxActions: true,
  validationAnalyseSystematique: true,
  petiteStructure: true,
  derogationsActive: true,
  derogationDureeDefautJours: true,
  derogationAlerteJours: true,
  derogationDureeMaxJours: true,
  archivageMissionsAnnees: true,
  patternsArchiMax: true,
  patternsArchiMasques: true,
  secteursMasques: true,
  risquesProjetDefaut: true,
  derogationWorkflow: true,
  derogationDoubleRegard: true,
  derogationSortCatalogue: true,
  taxonomieRisques: true,
  registreRisquesActive: true,
  incidentsActive: true,
  controlePermanentActive: true,
  auditInterneActive: true,
  kriActive: true,
  reglementaireActive: true,
  secondeLigneActive: true,
  auditeurHorsDefinition: true,
  profilsOperationnelsActive: true,
  projets360Active: true,
  homologationsActive: true,
  projetSuppressionValidation: true,
  recertificationActive: true,
  registreIaActive: true,
  campagnesRcsaActive: true,
  appetenceActive: true,
  rapportsGrcActive: true,
  ropaSousTraitantActive: true,
  strategieActive: true,
  strategieCadreFige: true,
  adminValideurRisquesActive: true,
  soaLectureSeuleActive: true,
  plansPrivesSecondeLigneActive: true,
  ajustementsAccordPorteurActive: true,
  nis2Active: true,
  memeValideurDeuxNiveauxActive: true,
  mcpActive: true,
  echelleMaturite: true,
  processusCartographie: true,
  incidentsConfig: true,
  vocabulaire: true,
  champsPersonnalises: true,
  auditConfig: true,
  rapportsConfig: true,
  planificationConfig: true,
  relancesConfig: true,
  appetitRisque: true,
  clesHeritees: true,
} as const

/**
 * Configuration effective d'une organisation (héritage des ancêtres appliqué).
 * `orgId` absent/inconnu ⇒ valeurs par défaut.
 */
export async function getOrgConfig(orgId: string | null | undefined): Promise<OrgConfigResolved> {
  if (!orgId) return applyInstancePolicy(resolveOrgConfig([]))

  const org = await prisma.organization.findUnique({ where: { id: orgId }, select: { path: true } })
  // Chaîne d'ids racine→nœud déduite du chemin "/racine/…/nœud/".
  // Chemin absent ou dégénéré (« / ») : l'organisation seule, plutôt qu'une chaîne vide (= défauts).
  const fromPath = org?.path ? org.path.split('/').filter(Boolean) : []
  const idsRootToSelf = fromPath.length ? fromPath : [orgId]

  const rows = await prisma.organizationConfig.findMany({
    where: { id: { in: idsRootToSelf } },
    select: { id: true, ...CONFIG_SELECT },
  })
  const byId = new Map(rows.map(r => [r.id, r as unknown as RawOrgConfig]))

  // Chaîne SELF-first (nœud → racine) pour resolveOrgConfig.
  const chainSelfFirst = idsRootToSelf.slice().reverse().map(id => byId.get(id) ?? null)
  return applyInstancePolicy(resolveOrgConfig(chainSelfFirst))
}

/** Configurations effectives de plusieurs organisations en trois lectures (vues de groupe) : même résultat que getOrgConfig pour chacune. */
export async function getOrgConfigs(orgIds: readonly string[]): Promise<Map<string, OrgConfigResolved>> {
  const ids = [...new Set(orgIds)]
  if (ids.length === 0) return new Map()
  const orgs = await prisma.organization.findMany({ where: { id: { in: ids } }, select: { id: true, path: true } })
  const chemins = new Map(orgs.map(o => [o.id, o.path?.split('/').filter(Boolean) ?? []]))
  const chaine = (id: string) => { const c = chemins.get(id); return c?.length ? c : [id] }
  const [rows, instance] = await Promise.all([
    prisma.organizationConfig.findMany({ where: { id: { in: [...new Set(ids.flatMap(chaine))] } }, select: { id: true, ...CONFIG_SELECT } }),
    lirePolitiqueInstance().catch(() => undefined),
  ])
  const byId = new Map(rows.map(r => [r.id, r as unknown as RawOrgConfig]))
  return new Map(await Promise.all(ids.map(async id =>
    [id, await applyInstancePolicy(resolveOrgConfig(chaine(id).slice().reverse().map(x => byId.get(x) ?? null)), instance)] as const)))
}

const lirePolitiqueInstance = () => prisma.configuration.findUnique({ where: { id: 'global' }, select: { modulesPolicy: true } })

/** Configuration héritée par l'organisation (arbre), SANS la politique d'instance : les choix réels de l'organisation et de ses ancêtres. */
async function getOrgConfigSansPolitique(orgId: string): Promise<OrgConfigResolved> {
  const org = await prisma.organization.findUnique({ where: { id: orgId }, select: { path: true } })
  const fromPath = org?.path ? org.path.split('/').filter(Boolean) : []
  const idsRootToSelf = fromPath.length ? fromPath : [orgId]
  const rows = await prisma.organizationConfig.findMany({ where: { id: { in: idsRootToSelf } }, select: { id: true, ...CONFIG_SELECT } })
  const byId = new Map(rows.map(r => [r.id, r as unknown as RawOrgConfig]))
  return resolveOrgConfig(idsRootToSelf.slice().reverse().map(id => byId.get(id) ?? null))
}

/**
 * Écrit des champs de configuration d'une organisation. Si sa ligne n'existe pas encore, elle est créée avec les valeurs
 * HÉRITÉES pour les colonnes non nullables (lib/org-config.valeursACopierALaCreation) : sans cela, créer la ligne pour
 * enregistrer un seul réglage figerait tous les autres aux valeurs par défaut et la filiale perdrait ceux de son groupe.
 */
export async function upsertOrgConfig(orgId: string, data: Record<string, unknown>) {
  const existe = await prisma.organizationConfig.findUnique({ where: { id: orgId }, select: { id: true, clesHeritees: true } })
  if (existe) return prisma.organizationConfig.update({ where: { id: orgId }, data: avecClesHeritees(existe.clesHeritees, data) })
  const herite = valeursACopierALaCreation(await getOrgConfigSansPolitique(orgId))
  // upsert : une création concurrente n'échoue pas (la ligne créée entre-temps est simplement mise à jour).
  // E-K5 : les valeurs recopiées restent HÉRITÉES (clesHeritees) ; seules les clés écrites sont propres à la filiale.
  return prisma.organizationConfig.upsert({ where: { id: orgId }, create: { id: orgId, ...herite, ...data, clesHeritees: clesHeriteesALaCreation(data) } as never, update: data })
}

/** `data` complété de la nouvelle liste des clés héritées, seulement si l'écriture en détache (E-K5). */
function avecClesHeritees(actuelles: unknown, data: Record<string, unknown>): Record<string, unknown> {
  const apres = clesHeriteesApresEcriture(actuelles, data)
  return Array.isArray(actuelles) && apres.length !== actuelles.length ? { ...data, clesHeritees: apres } : data
}

/**
 * Écriture conditionnée à la version LUE de la ligne (`updatedAt`) pour une lecture-modification-écriture (JSON
 * rapportsConfig) : null si la ligne a changé entre-temps (la route répond 409 conflit_concurrent). Sans ligne lue
 * (`luUpdatedAt` null), création habituelle par upsertOrgConfig.
 */
export async function upsertOrgConfigSiInchange(orgId: string, data: Record<string, unknown>, luUpdatedAt: Date | null) {
  if (!luUpdatedAt) {
    // Aucune ligne lue : création SEULE. Si une autre requête l'a créée entre la lecture et l'écriture (P2002), on ne
    // l'écrase pas (un JSON recalculé depuis les défauts effacerait son réglage) → null, la route répond 409.
    const herite = valeursACopierALaCreation(await getOrgConfigSansPolitique(orgId))
    try {
      return await prisma.organizationConfig.create({ data: { id: orgId, ...herite, ...data, clesHeritees: clesHeriteesALaCreation(data) } as never })
    } catch (e) {
      if ((e as { code?: string } | null)?.code === 'P2002') return null
      throw e
    }
  }
  // E-K5 : une écriture de colonne recopiée la détache de l'héritage (lecture seulement dans ce cas).
  const detache = Object.keys(data).some(k => k !== 'clesHeritees' && clesHeriteesALaCreation({}).includes(k))
  const ecrit = detache ? avecClesHeritees((await prisma.organizationConfig.findUnique({ where: { id: orgId }, select: { clesHeritees: true } }))?.clesHeritees, data) : data
  const n = await prisma.organizationConfig.updateMany({ where: { id: orgId, updatedAt: luUpdatedAt }, data: ecrit })
  if (n.count === 0) return null
  return prisma.organizationConfig.findUnique({ where: { id: orgId } })
}

/**
 * Applique la POLITIQUE D'INSTANCE (Configuration.modulesPolicy) au-dessus de la
 * config d'organisation : point UNIQUE où l'activation effective d'un module est
 * résolue (FORCE_ON/FORCE_OFF surplombent le toggle de l'org). Best-effort.
 */
async function applyInstancePolicy(cfg: OrgConfigResolved, instance?: { modulesPolicy: unknown } | null): Promise<OrgConfigResolved> {
  try {
    const inst = instance !== undefined ? instance : await lirePolitiqueInstance()
    const policy = sanitizeModulesPolicy(inst?.modulesPolicy)
    const quatreYeux = resoudreQuatreYeux(cfg.quatreYeuxNiveau, cfg.quatreYeuxActions, policy.quatreYeux)
    return {
      ...cfg,
      registreRisquesActive: resolveModuleActivation(policy.registreRisques, cfg.registreRisquesActive),
      incidentsActive: resolveModuleActivation(policy.incidents, cfg.incidentsActive),
      controlePermanentActive: resolveModuleActivation(policy.controlePermanent, cfg.controlePermanentActive),
      auditInterneActive: resolveModuleActivation(policy.auditInterne, cfg.auditInterneActive),
      kriActive: resolveModuleActivation(policy.kri, cfg.kriActive),
      reglementaireActive: resolveModuleActivation(policy.reglementaire, cfg.reglementaireActive),
      secondeLigneActive: resolveModuleActivation(policy.secondeLigne, cfg.secondeLigneActive),
      profilsOperationnelsActive: resolveModuleActivation(policy.profilsOperationnels, cfg.profilsOperationnelsActive),
      projets360Active: resolveModuleActivation(policy.projets360, cfg.projets360Active),
      homologationsActive: resolveModuleActivation(policy.homologations, cfg.homologationsActive),
      recertificationActive: resolveModuleActivation(policy.recertification, cfg.recertificationActive),
      registreIaActive: resolveModuleActivation(policy.registreIa, cfg.registreIaActive),
      campagnesRcsaActive: resolveModuleActivation(policy.campagnesRcsa, cfg.campagnesRcsaActive),
      appetenceActive: resolveModuleActivation(policy.appetence, cfg.appetenceActive),
      rapportsGrcActive: resolveModuleActivation(policy.rapportsGrc, cfg.rapportsGrcActive),
      rapportsGrcInterdit: policy.rapportsGrc === 'FORCE_OFF',
      ropaSousTraitantActive: resolveModuleActivation(policy.ropaSousTraitant, cfg.ropaSousTraitantActive),
      strategieActive: resolveModuleActivation(policy.strategie, cfg.strategieActive),
      adminValideurRisquesActive: resolveModuleActivation(policy.adminValideurRisques, cfg.adminValideurRisquesActive),
      soaLectureSeuleActive: resolveModuleActivation(policy.soaLectureSeule, cfg.soaLectureSeuleActive),
      plansPrivesSecondeLigneActive: resolveModuleActivation(policy.plansPrivesSecondeLigne, cfg.plansPrivesSecondeLigneActive),
      ajustementsAccordPorteurActive: resolveModuleActivation(policy.ajustementsAccordPorteur, cfg.ajustementsAccordPorteurActive),
      nis2Active: resolveModuleActivation(policy.nis2, cfg.nis2Active),
      memeValideurDeuxNiveauxActive: resolveModuleActivation(policy.memeValideurDeuxNiveaux, cfg.memeValideurDeuxNiveauxActive),
      quatreYeuxNiveau: quatreYeux.niveau,
      quatreYeuxActions: quatreYeux.actions,
      doubleValidationActive: quatreYeux.niveau !== 'DESACTIVE',
    }
  } catch {
    return cfg
  }
}

/** Options de structure d'une organisation pour les règles de droits (cumul des rôles en petite structure). */
export async function optionsStructure(orgId: string | null | undefined): Promise<{ petiteStructure: boolean; interdireAutoApprobation: boolean }> {
  if (!orgId) return { petiteStructure: false, interdireAutoApprobation: false }
  const cfg = await getOrgConfig(orgId)
  // A7 : `interdireAutoApprobation` accompagne la petite structure pour `peutApprouverAnalyse` (règle d'approbation unique).
  return { petiteStructure: cfg.petiteStructure, interdireAutoApprobation: cfg.interdireAutoApprobation }
}
