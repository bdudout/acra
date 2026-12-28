// ─── Fiche d'un plan d'action, droits et actions proches — accès serveur ─────
// docs/specs/plan-action-unique.md, R1, R4, R7. Même règle de lecture que la liste (lib/plan-action-origines.server) :
// un plan est visible si l'une de ses origines NATIVES est lisible, ou s'il est né sans origine (les liens apportés par un
// ajustement ne le cachent ni ne l'ouvrent à personne) ; sinon seul le compte désigné comme
// responsable le voit, réduit à l'action (comme actionPorteurSeul). Rôle EFFECTIF dans l'organisation de la ressource, fourni par la route.
import { prisma } from './prisma'
import { getOrgConfig } from './org-config.server'
import { lienSelonRole } from './action-items'
import type { IdentiteUtilisateur } from './mes-actions'
import { peutGererPlansAction, type UserRole } from './permissions'
import { lireIdentifiantsExternes } from './strategie'
import { estNouveau, lienEnAttente, liensNatifs, planLisible, plansActifsSur, SELECT_AJUSTEMENT_LIEN, SELECT_LIENS_PLAN, type DroitsPlan } from './plan-action-ajustement'
import { ACTIONS_PROCHES_MAX, actionsProches } from './plan-action-similarite'
import type { PlanActionLien, PlanActionLienType } from './plan-action'
import { porteurActif } from './plan-action-porteur.server'
import { getEffectiveRoleForOrg } from './org-context.server'
import { analyseGelee } from './gel-analyse'
import { getExigencesFor } from './referentiel.server'
import { chargerLecturePlans, cleLien, idsPlansLisibles, lireOrigines, type LecturePlans, type LienPlan, type OrigineLue } from './plan-action-origines.server'

export type Acteur = { id: string; role: UserRole }
type Cfg = Awaited<ReturnType<typeof getOrgConfig>>

/** Contexte de lecture des plans d'une organisation. `ecriture` : sans l'option de lecture des plans privés par la 2ᵉ ligne. */
export async function lecturePlansOrg(orgId: string, acteur: Acteur, ecriture = false): Promise<{ cfg: Cfg; lecture: LecturePlans; moi: IdentiteUtilisateur }> {
  const cfg = await getOrgConfig(orgId)
  const [lecture, moi] = await Promise.all([
    chargerLecturePlans(orgId, {
      incidentsActive: cfg.incidentsActive, controlePermanentActive: cfg.controlePermanentActive, auditInterneActive: cfg.auditInterneActive,
      registreRisquesActive: cfg.registreRisquesActive, conformiteActive: cfg.conformiteActive,
      plansPrivesSecondeLigneActive: !ecriture && cfg.plansPrivesSecondeLigneActive,
    }, { userId: acteur.id, role: acteur.role, scope: { visibleOrgIds: [orgId], isSuperAdmin: false }, correspondance: cfg.optionsGolden?.mesActions?.correspondance }),
    prisma.user.findUnique({ where: { id: acteur.id }, select: { name: true, email: true } }),
  ])
  return { cfg, lecture, moi: moi ?? { name: null, email: null } }
}

export async function chargerPlan(orgId: string, id: string, acteur: Acteur, ecriture = false) {
  const plan = await prisma.planAction.findFirst({
    where: { id, organizationId: orgId },
    include: { liens: { orderBy: { createdAt: 'asc' } }, ajustements: { orderBy: [{ createdAt: 'desc' }, { id: 'asc' }] } },
  })
  if (!plan) return null
  const { cfg, lecture, moi } = await lecturePlansOrg(orgId, acteur, ecriture)
  const liensAjustements = plan.ajustements.flatMap((a): LienPlan[] => (a.lienType && a.lienTargetId ? [{ type: a.lienType, targetId: a.lienTargetId, ref: a.lienRef, label: a.lienLabel }] : []))
  const origines = await lireOrigines(lecture, [...plan.liens, ...liensAjustements])
  const complet = (await idsPlansLisibles(lecture, [plan], origines)).has(plan.id)
  // Compte enregistré seulement, pour lire une action fermée comme pour répondre : un nom se modifie dans son profil.
  const responsable = plan.porteurId === acteur.id
  if (!complet && !responsable) return null

  const modifier = complet && peutGererPlansAction(acteur.role)
  // La réponse revient au responsable. S'il ne désigne aucun compte (équipe, départ, action antérieure), elle ne doit pas
  // rester bloquée : la gouvernance tranche.
  const repondre = responsable
    || (modifier && plan.ajustements.some(a => a.statut === 'PROPOSE') && !(await porteurActif(orgId, plan.porteurId)))
  return { plan, cfg, lecture, moi, origines, complet, responsable, droits: { modifier, repondre, avancer: modifier || responsable } satisfies DroitsPlan }
}
export type PlanCharge = NonNullable<Awaited<ReturnType<typeof chargerPlan>>>

/** Ajustement livré à l'écran : origine illisible non nommée, motif et motif de refus retirés avec elle (ils
 *  peuvent la décrire). L'intitulé reste : c'est la demande faite au responsable, l'écran de saisie le dit. */
export function vueAjustement(a: PlanCharge['plan']['ajustements'][number], origines: ReadonlyMap<string, OrigineLue>, role: UserRole, estPorteur: boolean) {
  const lien = a.lienType && a.lienTargetId ? { type: a.lienType, targetId: a.lienTargetId, ref: a.lienRef } : null
  const lue = lien ? origines.get(cleLien(lien)) : undefined
  const nommee = !!lue?.nommee
  return {
    id: a.id, intitule: a.intitule, motif: lien && !nommee ? null : a.motif,
    lienType: nommee ? a.lienType : null, lienTargetId: nommee ? a.lienTargetId : null, lienRef: nommee ? a.lienRef : null,
    lienLabel: nommee ? lue!.libelle || a.lienLabel : null, lienHref: nommee ? lienSelonRole(lue!.lien, role).lien : null,
    origineMasquee: !!lien && !nommee,
    echeanceSouhaitee: a.echeanceSouhaitee, statut: a.statut, nouveau: estPorteur && estNouveau(a), demandeurNom: a.demandeurNom,
    vuLe: a.vuLe, decideLe: a.decideLe, motifRefus: lien && !nommee ? null : a.motifRefus, createdAt: a.createdAt,
  }
}

/** Fiche d'un plan (null : introuvable ou non visible → 404). */
export async function lireFichePlan(orgId: string, id: string, acteur: Acteur) {
  const c = await chargerPlan(orgId, id, acteur)
  if (!c) return null
  const { liens, ajustements, organizationId: _o, createdById: _c, rappelLe: _r, porteurId: _p, identifiantsExternes, ...champs } = c.plan
  const nommes = c.complet ? liens.flatMap(l => {
    const o = c.origines.get(cleLien(l))
    return o?.nommee ? [{ id: l.id, type: l.type as PlanActionLienType, label: o.libelle, href: lienSelonRole(o.lien, acteur.role).lien }] : []
  }) : []
  return {
    plan: {
      ...champs, description: c.complet ? champs.description : null, identifiantsExternes: lireIdentifiantsExternes(identifiantsExternes),
      reduit: !c.complet, liens: nommes, ajustements: ajustements.map(a => vueAjustement(a, c.origines, acteur.role, c.responsable)),
    },
    droits: c.droits, estResponsable: c.responsable,
  }
}

/** Actions OUVERTES proches d'un intitulé, parmi celles que l'utilisateur lit en entier (jamais une action réduite). */
export async function chercherActionsProches(orgId: string, titre: string, acteur: Acteur) {
  const { lecture } = await lecturePlansOrg(orgId, acteur, true)
  const candidats = await prisma.planAction.findMany({
    where: { organizationId: orgId, statut: { not: 'FAIT' } }, orderBy: { updatedAt: 'desc' },
    select: { id: true, titre: true },
  })
  // Toutes les actions ouvertes, identifiant et titre seulement : aucune limite muette. Rapprochement d'abord (pur), puis droits sur les seules proches : une action non lisible ne prend pas de place.
  const proches = actionsProches(titre, candidats, candidats.length)
  if (!proches.length) return []
  const details = await prisma.planAction.findMany({
    where: { organizationId: orgId, id: { in: proches.map(p => p.id) } },
    select: {
      id: true, porteur: true, echeance: true, statut: true,
      liens: { select: { type: true, targetId: true, ref: true, label: true, createdAt: true } }, ajustements: { select: SELECT_AJUSTEMENT_LIEN },
    },
  })
  const origines = await lireOrigines(lecture, details.flatMap(d => d.liens))
  const lisibles = await idsPlansLisibles(lecture, details, origines)
  const parId = new Map(details.filter(d => lisibles.has(d.id)).map(d => [d.id, d]))
  return proches.flatMap(p => {
    const d = parId.get(p.id)
    return d ? [{ id: p.id, titre: p.titre, porteur: d.porteur, echeance: d.echeance, statut: d.statut, score: p.score }] : []
  }).slice(0, ACTIONS_PROCHES_MAX)
}

/** Liens tels que cette personne peut les lire : objet nommé, libellé à jour ; les autres sont omis. */
export function liensLus<L extends LienPlan & { id: string; createdAt?: Date }>(p: { liens: readonly L[]; ajustements: Parameters<typeof lienEnAttente>[1] }, origines: ReadonlyMap<string, OrigineLue>) {
  return p.liens.flatMap(l => {
    const o = origines.get(cleLien(l))
    return o?.nommee ? [{ id: l.id, type: l.type, targetId: l.targetId, ref: l.ref ?? null, label: o.libelle || null, ...(lienEnAttente(l, p.ajustements) ? { enAttente: true } : {}) }] : []
  })
}

/**
 * Actions d'un objet (risque du registre, risques d'une analyse, préconisation) que la personne lit : celles nées sur cet
 * objet, et celles qu'elle lirait dans la liste. Une action née dans une analyse privée puis complétée ici n'est pas
 * montrée aux autres.
 */
export async function plansLisiblesSurObjet<P extends PlanAvecLiens>(
  orgId: string, plans: P[], surObjet: (l: LienPlan) => boolean, acteur: Acteur,
): Promise<P[]> {
  if (plans.every(p => planLisible(p, surObjet))) return plans
  const { lecture } = await lecturePlansOrg(orgId, acteur)
  const origines = await lireOrigines(lecture, plans.flatMap(p => p.liens ?? []))
  const ids = await idsPlansLisibles(lecture, plans, origines, surObjet)
  return plans.filter(p => ids.has(p.id))
}

type PlanAvecLiens = { id: string; liens?: (LienPlan & { createdAt?: Date })[]; ajustements?: Parameters<typeof lienEnAttente>[1] & object }

/** Action ouverte trouvée sur un objet, telle qu'on peut la rendre à cette personne : rien si elle ne la lit pas. */
export async function actionExistanteLisible(orgId: string, plan: PlanAvecLiens & { titre: string; statut: string }, acteur: Acteur): Promise<{ id: string; titre: string; statut: string } | null> {
  const [lu] = await plansLisiblesSurObjet(orgId, [plan], () => false, acteur)
  return lu ? { id: plan.id, titre: plan.titre, statut: plan.statut } : null
}

/**
 * Hors session (e-mails, page « À traiter ») : cette personne lit-elle cette action en entier ? Même règle que la liste, avec
 * son rôle effectif dans l'organisation ; jamais pour une personne qui n'y a plus accès. Les droits sont calculés à la
 * demande, une fois par personne et par organisation, sur les actions données par `plansDe`.
 */
export function lecteurDePlans<P extends PlanAvecLiens>(plansDe: (orgId: string) => P[]) {
  const roles = new Map<string, Promise<UserRole | null>>()
  const lus = new Map<string, Promise<Set<string>>>()
  const memo = <T,>(m: Map<string, Promise<T>>, cle: string, f: () => Promise<T>) => { const v = m.get(cle) ?? f(); m.set(cle, v); return v }
  /** Avec un rôle donné : `id` vide pour savoir ce qu'un rôle lit sans être propriétaire ni invité. */
  const enTantQue = async (orgId: string, acteur: Acteur, plan: P) =>
    (await memo(lus, `${orgId}|${acteur.id}|${acteur.role}`, async () => new Set((await plansLisiblesSurObjet(orgId, plansDe(orgId), () => false, acteur)).map(p => p.id)))).has(plan.id)
  const lit = async (orgId: string, u: Acteur, plan: P) => {
    const role = await memo(roles, `${orgId}|${u.id}`, () => getEffectiveRoleForOrg(u.id, u.role, orgId))
    return !!role && enTantQue(orgId, { id: u.id, role }, plan)
  }
  return { lit, enTantQue }
}

/** Actions qui répondent aux risques d'une analyse (liens retenus vers elle), parmi celles que la personne lit. */
export async function plansDeLAnalyse<P extends { id: string; liens: (LienPlan & { createdAt: Date })[]; ajustements: Parameters<typeof lienEnAttente>[1] & object }>(
  orgId: string, plans: P[], analyseId: string, acteur: Acteur,
): Promise<P[]> {
  const surObjet = (l: LienPlan) => l.type === 'RISQUE_ANALYSE' && l.ref === analyseId
  return plansActifsSur(await plansLisiblesSurObjet(orgId, plans, surObjet, acteur), surObjet)
}

/** Actions qui répondent à chaque préconisation (liens retenus), parmi celles que la personne lit. */
export async function plansDesPreconisations(orgId: string, ids: string[], acteur: Acteur) {
  const surObjet = (l: LienPlan) => l.type === 'PRECONISATION' && ids.includes(l.targetId)
  const lus = ids.length ? await prisma.planAction.findMany({
    where: { organizationId: orgId, liens: { some: { type: 'PRECONISATION', targetId: { in: ids } } } }, orderBy: { createdAt: 'asc' },
    select: { id: true, titre: true, statut: true, echeance: true, ...SELECT_LIENS_PLAN },
  }) : []
  const out = new Map<string, { id: string; titre: string; statut: string; echeance: Date | null }[]>()
  for (const p of plansActifsSur(await plansLisiblesSurObjet(orgId, lus, surObjet, acteur), surObjet)) {
    for (const id of new Set(p.liens.map(l => l.targetId))) out.set(id, [...(out.get(id) ?? []), p])
  }
  return out
}

/**
 * Objet que la personne veut rattacher à une action : il doit exister dans l'organisation, lui être lisible (404 sinon,
 * sans divulgation) et ne pas appartenir à une analyse gelée. Le libellé renvoyé est celui de l'objet.
 */
export async function verifierLien(orgId: string, lien: PlanActionLien, acteur: Acteur): Promise<{ ok: true; lien: PlanActionLien } | { ok: false; status: number; error: string }> {
  const { cfg, lecture } = await lecturePlansOrg(orgId, acteur, true)
  const o = (await lireOrigines(lecture, [lien])).get(cleLien(lien))
  const enOrg = { where: { id: lien.targetId, organizationId: orgId } }
  const existe = lien.type === 'TEST_RESILIENCE' ? (await prisma.testResilience.count(enOrg)) > 0
    : lien.type === 'PRECONISATION' ? (await prisma.preconisation.count(enOrg)) > 0
    : lien.type === 'CONFORMITE' ? !!o && (await getExigencesFor(lien.targetId, orgId, 'fr')).length > 0
    : o?.existe
  if (!o?.nommee || !existe) return { ok: false, status: 404, error: 'origine_introuvable' }
  const analyseId = lien.type === 'ANALYSE' ? lien.targetId : lien.type === 'RISQUE_ANALYSE' ? lien.ref : null
  if (analyseId) {
    const a = await prisma.analyse.findUnique({ where: { id: analyseId }, select: { risquesResiduelsStatut: true } })
    if (analyseGelee(a?.risquesResiduelsStatut, cfg.gelApresAcceptationActive)) return { ok: false, status: 403, error: 'ANALYSE_GELEE' }
  }
  return { ok: true, lien: { ...lien, label: (o.libelle || lien.label || '').slice(0, 200) || undefined } }
}

/**
 * Modifier une action depuis UN risque : libre si ce risque est sa seule origine, native. Sinon l'action est commune à
 * d'autres équipes : il faut la lire en entier et gérer les plans d'action (compléter ne donne que le droit d'ajuster).
 * null : permis. `role` null : personne extérieure à l'organisation (analyse partagée).
 */
export async function refusModifierDepuis(orgId: string, planId: string, objet: { type: string; targetId: string }, acteur: { id: string; role: UserRole | null }): Promise<{ status: number; error: string } | null> {
  const p = await prisma.planAction.findFirst({
    where: { id: planId, organizationId: orgId },
    select: { liens: { select: { type: true, targetId: true, ref: true, createdAt: true } }, ajustements: { select: SELECT_AJUSTEMENT_LIEN } },
  })
  const surObjet = (l: { type: string; targetId: string }) => l.type === objet.type && l.targetId === objet.targetId
  if (p && p.liens.every(surObjet) && liensNatifs(p.liens, p.ajustements).length > 0) return null
  const { id, role } = acteur
  if (!p || (role && !(await chargerPlan(orgId, planId, { id, role }, true))?.complet)) return { status: 404, error: 'Introuvable' }
  return role && peutGererPlansAction(role) ? null : { status: 403, error: 'action_partagee' }
}
