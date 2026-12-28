// ─── Préparation NIS 2 : lectures en base ────────────────────────────────────
// Une seule fonction charge une ou plusieurs organisations, avec un nombre de requêtes fixe (vue groupe comprise). Les états
// sont calculés par lib/nis2-preparation depuis l'existant : conformité, plan d'action, module incidents, tests de résilience.
import { prisma } from './prisma'
import { avancement, calculerEtapes, ecartsSansAction, estFinanciere, horsStatut, lienNis2Pertinent, mesuresPour, mesuresRecyf, prochaineEtape, recyfObligatoire, refsApplicables,
  type EtapeId, type EtapeNis2, type HorsStatut, type MesuresNis2, type ReponsesNis2, type StatutNis2 } from './nis2-preparation'
import { sanitizeConformite } from './conformite'
import { resolveIncidentsConfig } from './incidents-config'
import { isEntiteLevelConformite, usesConformiteEntity } from './conformite-config'
import { sanitizeRefs, statutEffectifTraitement } from './conformite-traitement'
import { FRAMEWORK_IDS, FRAMEWORK_META, getFrameworkControles, type FrameworkId } from './frameworks-data'
import { grcBuiltinByCode } from './referentiels-builtins-grc'
import { nis2CoveredCount } from './nis2-mapping'
import { effectiveSectors } from './sector-selection'
import { appartenanceCouvrante, type Membership } from './org-context'
import { peutGererConformite, peutLireConformite, type UserRole } from './permissions'
import type { OrgConfigResolved } from './org-config'

/** Champs saisis sur l'écran, dates au format AAAA-MM-JJ. */
export interface SaisieAffichee {
  preEnregistreLe: string | null
  contactNom: string | null
  contactEmail: string | null
  mesuresApprouveesLe: string | null
  directionFormeeLe: string | null
  contactAnssiVerifieLe: string | null
  exerciceLe: string | null
}

export interface PreparationVue {
  orgId: string
  nom: string
  statut: StatutNis2
  statutConfirmeLe: string | null
  reponses: ReponsesNis2 | null
  saisie: SaisieAffichee
  financiere: boolean
  horsStatut: HorsStatut | null
  recyfObligatoire: boolean
  etapes: EtapeNis2[]
  prochaine: EtapeId | null
  avancement: { faites: number; total: number }
  mesures: MesuresNis2 & { referentiel: string; nom: string; nis2Couvertes: number | null }
  ecarts: { total: number; sansAction: number }
  incidentsActive: boolean
  delaisNis2Suivis: boolean
  reglementaireActive: boolean
  /** La conformité s'évalue au niveau de l'organisation (sinon l'étape 4 ne peut pas s'y remplir). */
  conformiteOrganisation: boolean
  /** Conformité suivie par entité : les actions ne couvrent que l'écart de la même entité. */
  suiviEntites: boolean
  /** Dernier exercice retenu ; `test` : repris des tests de résilience, sans ressaisie. */
  exercice: { le: string; test: boolean } | null
}

/** Une ligne de la vue groupe : le strict nécessaire pour le navigateur. */
export type OrganisationGroupe = Pick<PreparationVue, 'orgId' | 'nom' | 'statut' | 'horsStatut' | 'avancement' | 'prochaine'>
export const resumeGroupe = ({ orgId, nom, statut, horsStatut, avancement, prochaine }: PreparationVue): OrganisationGroupe => ({ orgId, nom, statut, horsStatut, avancement, prochaine })

type ConfigNis2 = Pick<OrgConfigResolved, 'incidentsActive' | 'incidentsConfig' | 'reglementaireActive' | 'conformiteActive' | 'conformiteNiveau'>

const jour = (d: Date | null | undefined) => (d ? d.toISOString().slice(0, 10) : null)
const ancetres = (path: string | null, id: string) => (path ?? '').split('/').filter(x => x && x !== id).reverse()

/** Références et nom d'un référentiel livré ; null s'il est propre à l'organisation. */
function referentielLivre(code: string): { nom: string; refs: string[] } | null {
  if ((FRAMEWORK_IDS as readonly string[]).includes(code) && code !== 'CUSTOM') {
    return { nom: FRAMEWORK_META[code as FrameworkId].nom, refs: getFrameworkControles(code).map(c => c.ref) }
  }
  const grc = grcBuiltinByCode(code)
  return grc ? { nom: grc.nom, refs: grc.exigences.map(e => e.ref) } : null
}

/** Préparations de plusieurs organisations. Les droits sont vérifiés par l'appelant. */
export async function chargerPreparations(orgIds: readonly string[], configs: ReadonlyMap<string, ConfigNis2>): Promise<PreparationVue[]> {
  const ids = [...new Set(orgIds)]
  if (ids.length === 0) return []
  const orgs = await prisma.organization.findMany({
    where: { id: { in: ids } }, orderBy: { path: 'asc' },
    select: { id: true, nom: true, path: true, secteursActivite: true, preparationNis2: true },
  })
  // Secteurs hérités de l'ancêtre le plus proche (même règle que lib/sector-context) ; le statut, lui, n'est jamais hérité.
  const connus = new Set(orgs.map(o => o.id))
  const idsAncetres = [...new Set(orgs.flatMap(o => ancetres(o.path, o.id)))].filter(id => !connus.has(id))
  const lignesAncetres = idsAncetres.length ? await prisma.organization.findMany({ where: { id: { in: idsAncetres } }, select: { id: true, secteursActivite: true } }) : []
  const secteurs = new Map([...orgs, ...lignesAncetres].map(o => [o.id, o.secteursActivite]))

  const lignes = orgs.map(o => {
    const p = o.preparationNis2
    const reponses = (p?.reponses ?? null) as ReponsesNis2 | null
    const financiere = estFinanciere(reponses, effectiveSectors([o.secteursActivite, ...ancetres(o.path, o.id).map(id => secteurs.get(id))]).effective)
    return { o, p, reponses, financiere, statut: (p?.statut ?? 'A_DETERMINER') as StatutNis2, code: p?.referentiel ?? (financiere ? 'DORA' : 'RECYF') }
  })
  const codes = [...new Set(lignes.map(l => l.code))]
  const livres = new Map(codes.map(c => [c, referentielLivre(c)]))
  const propres = codes.filter(c => !livres.get(c))

  const maintenant = new Date()
  const parOrgEtCode = { organizationId: { in: ids }, referentiel: { in: codes } }
  const [conformites, liens, traitements, derogations, exercices, personnalises] = await Promise.all([
    prisma.conformite.findMany({ where: parOrgEtCode, select: { organizationId: true, referentiel: true, entite: true, entries: true } }),
    // Actions ouvertes rattachées à un point du référentiel (même règle que findOpenConformiteAction).
    prisma.planActionLien.findMany({
      where: { type: 'CONFORMITE', targetId: { in: codes }, planAction: { organizationId: { in: ids }, statut: { not: 'FAIT' } } },
      select: { targetId: true, ref: true, planAction: { select: { organizationId: true, entite: true } } },
    }),
    prisma.conformiteTraitement.findMany({
      where: { ...parOrgEtCode, statut: { in: ['EN_COURS', 'ACTIVE', 'EN_ATTENTE_VALIDATION'] } },
      select: { organizationId: true, referentiel: true, entite: true, refs: true, type: true, statut: true, derogation: { select: { statut: true, dateFin: true } } },
    }),
    // Dérogations actives et non expirées au niveau de l'organisation (même règle que derogRefsActives).
    prisma.derogation.findMany({ where: { ...parOrgEtCode, portee: 'CONTROLE', statut: 'ACTIVE', analyseId: null, ref: { not: null }, dateFin: { gte: maintenant } }, select: { organizationId: true, referentiel: true, ref: true } }),
    // Exercices déjà tracés : tests fondés sur des scénarios réalisés (module Tests de résilience).
    prisma.testResilience.groupBy({ by: ['organizationId'], where: { organizationId: { in: ids }, type: 'SCENARIO', statut: 'REALISE', dateRealisation: { not: null } }, _max: { dateRealisation: true } }),
    propres.length ? prisma.referentiel.findMany({ where: { organizationId: { in: ids }, code: { in: propres } }, select: { organizationId: true, code: true, nom: true, exigences: true } }) : Promise.resolve([]),
  ])

  return lignes.map(({ o, p, reponses, financiere, statut, code }) => {
    const cfg = configs.get(o.id)
    const suiviEntites = isEntiteLevelConformite(cfg?.conformiteNiveau)
    const siens = <T extends { organizationId: string | null; referentiel: string | null }>(l: T[]) => l.filter(x => x.organizationId === o.id && x.referentiel === code)
    // Niveau ORGANISATION : le seul suivi de l'organisation. Niveau ENTITE : les suivis où quelque chose est évalué.
    const lus = siens(conformites).filter(c => suiviEntites || c.entite === '').map(c => ({ entite: c.entite, entries: sanitizeConformite(c.entries) })).filter(c => c.entries.length > 0)
    const suivis = lus.map(c => c.entries)
    const actifs = siens(traitements).filter(t => statutEffectifTraitement(t, maintenant) === (t.type === 'PLAN_ACTION' ? 'EN_COURS' : 'ACTIVE'))
    const actions = liens.filter(l => l.planAction.organizationId === o.id && l.targetId === code)
    const couvertesPour = (entite: string) => new Set([
      ...actifs.filter(t => t.entite === entite).flatMap(t => sanitizeRefs(t.refs)),
      ...actions.filter(l => !suiviEntites || (l.planAction.entite ?? '') === entite).map(l => l.ref ?? ''),
      ...(entite === '' ? siens(derogations).map(d => d.ref ?? '') : []),
    ])
    const propre = personnalises.find(r => r.organizationId === o.id && r.code === code)
    const refl = livres.get(code) ?? {
      nom: propre?.nom ?? code,
      refs: Array.isArray(propre?.exigences) ? (propre.exigences as { ref?: unknown }[]).map(e => String(e?.ref ?? '')).filter(Boolean) : [],
    }
    const refs = code === 'RECYF' ? refsApplicables(statut) : refl.refs
    const mesures = code === 'RECYF' ? mesuresRecyf(suivis, statut) : mesuresPour(suivis, refs)
    const ecarts = ecartsSansAction(lus.map(c => ({ entries: c.entries, couvertes: couvertesPour(c.entite) })), new Set(refs))
    const saisie: SaisieAffichee = {
      preEnregistreLe: jour(p?.preEnregistreLe), contactNom: p?.contactNom ?? null, contactEmail: p?.contactEmail ?? null,
      mesuresApprouveesLe: jour(p?.mesuresApprouveesLe), directionFormeeLe: jour(p?.directionFormeeLe),
      contactAnssiVerifieLe: jour(p?.contactAnssiVerifieLe), exerciceLe: jour(p?.exerciceLe),
    }
    const test = jour(exercices.find(e => e.organizationId === o.id)?._max.dateRealisation)
    const exercice = test && (!saisie.exerciceLe || test >= saisie.exerciceLe) ? { le: test, test: true } : saisie.exerciceLe ? { le: saisie.exerciceLe, test: false } : null
    const obligatoire = recyfObligatoire(reponses, statut)
    const hors = horsStatut(reponses, statut)
    const incidentsActive = !!cfg?.incidentsActive
    const delaisNis2Suivis = incidentsActive && resolveIncidentsConfig(cfg?.incidentsConfig).regimes.some(r => r.code === 'NIS2' && r.actif)
    const etapes = calculerEtapes({ ...saisie, statut, financiere, horsStatut: hors, recyfImpose: obligatoire && code !== 'RECYF', exerciceLe: exercice?.le ?? null, incidentsActive, delaisNis2Suivis, mesures, ecarts })
    const couverture = code === 'RECYF' || propre ? 0 : nis2CoveredCount(code)
    return {
      orgId: o.id, nom: o.nom, statut, statutConfirmeLe: p?.statutConfirmeLe?.toISOString() ?? null, reponses, saisie, financiere, horsStatut: hors,
      recyfObligatoire: obligatoire, etapes, prochaine: prochaineEtape(etapes), avancement: avancement(etapes),
      mesures: { ...mesures, referentiel: code, nom: refl.nom, nis2Couvertes: couverture || null }, ecarts,
      incidentsActive, delaisNis2Suivis, reglementaireActive: !!cfg?.reglementaireActive,
      conformiteOrganisation: !!cfg?.conformiteActive && usesConformiteEntity(cfg.conformiteNiveau), suiviEntites, exercice,
    }
  })
}

/**
 * Lien d'entrée (R7) : option active, lecteur de la conformité et organisation susceptible d'être visée → `preparer` (menu et
 * écran Conformité). « Non concernée » : `revoir`, lien discret sur Conformité pour qui gère, rien dans le menu.
 */
export async function lienNis2(orgId: string | null | undefined, role: UserRole | null | undefined, cfg: { nis2Active?: boolean }): Promise<'preparer' | 'revoir' | null> {
  if (!cfg.nis2Active || !orgId || !role || !peutLireConformite(role)) return null
  const org = await prisma.organization.findUnique({ where: { id: orgId }, select: {
    path: true, secteursActivite: true, preparationNis2: { select: { statut: true, reponses: true } },
    // Un suivi ouvert mais vide n'est pas une évaluation.
    conformites: { where: { referentiel: 'RECYF', NOT: { entries: { equals: [] } } }, select: { id: true }, take: 1 },
  } })
  if (!org) return null
  const base = { statut: (org.preparationNis2?.statut ?? null) as StatutNis2 | null, evaluationRecyf: org.conformites.length > 0, reponses: (org.preparationNis2?.reponses ?? null) as ReponsesNis2 | null }
  if (base.statut === 'NON_CONCERNEE') return peutGererConformite(role) ? 'revoir' : null
  if (lienNis2Pertinent({ ...base, secteurs: [] })) return 'preparer'
  const parents = ancetres(org.path, orgId)
  const lignes = parents.length ? await prisma.organization.findMany({ where: { id: { in: parents } }, select: { id: true, secteursActivite: true } }) : []
  const parId = new Map(lignes.map(l => [l.id, l.secteursActivite]))
  return lienNis2Pertinent({ ...base, secteurs: effectiveSectors([org.secteursActivite, ...parents.map(id => parId.get(id))]).effective }) ? 'preparer' : null
}

/** Entrée du menu. */
export const lienNis2Visible = async (...args: Parameters<typeof lienNis2>): Promise<boolean> => (await lienNis2(...args)) === 'preparer'

/** Rôle effectif dans chaque organisation, en une lecture (même règle que getEffectiveRoleForOrg). */
export async function rolesParOrganisation(instanceRole: UserRole, memberships: readonly Membership[], orgIds: readonly string[]): Promise<Map<string, UserRole>> {
  if (instanceRole === 'SUPER_ADMIN') return new Map(orgIds.map(id => [id, 'SUPER_ADMIN' as UserRole]))
  const orgs = await prisma.organization.findMany({ where: { id: { in: [...new Set([...orgIds, ...memberships.map(m => m.organizationId)])] } }, select: { id: true, path: true } })
  return new Map(orgIds.flatMap(id => { const role = appartenanceCouvrante(id, memberships, orgs)?.role; return role ? [[id, role] as const] : [] }))
}
