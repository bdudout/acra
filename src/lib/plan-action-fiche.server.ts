// ─── Fiche d'un plan d'action, droits et actions proches — accès serveur ─────
// docs/specs/plan-action-unique.md, R1, R4, R7. Même règle de lecture que la liste (lib/plan-action-origines.server) :
// un plan est visible si l'une de ses origines est lisible, ou s'il n'en a aucune ; sinon seul son responsable le voit,
// réduit à l'action (comme actionPorteurSeul). Rôle EFFECTIF dans l'organisation de la ressource, fourni par la route.
import { prisma } from './prisma'
import { getOrgConfig } from './org-config.server'
import { getEffectiveRoleForOrg } from './org-context.server'
import { lienSelonRole } from './action-items'
import { estMonAction, type IdentiteUtilisateur } from './mes-actions'
import { peutGererPlansAction, type UserRole } from './permissions'
import { lireIdentifiantsExternes } from './strategie'
import { estNouveau, type DroitsPlan } from './plan-action-ajustement'
import { ACTIONS_PROCHES_MAX, actionsProches } from './plan-action-similarite'
import type { PlanActionLienType } from './plan-action'
import { chargerLecturePlans, cleLien, lireOrigines, type LecturePlans, type LienPlan, type OrigineLue } from './plan-action-origines.server'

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

/** Le porteur (texte libre) désigne-t-il une personne active ayant accès à l'organisation ? */
async function responsableIdentifiable(orgId: string, porteur: string | null, correspondance: LecturePlans['access']['correspondance']): Promise<boolean> {
  if (!porteur?.trim()) return false
  const org = await prisma.organization.findUnique({ where: { id: orgId }, select: { path: true } })
  const arbre = [...new Set([orgId, ...(org?.path ?? '').split('/').filter(Boolean)])]
  const membres = await prisma.user.findMany({
    where: { isActive: true, memberships: { some: { organizationId: { in: arbre } } } }, select: { id: true, name: true, email: true, role: true },
  })
  for (const m of membres) {
    if (estMonAction(porteur, m, correspondance) && (await getEffectiveRoleForOrg(m.id, m.role as UserRole, orgId))) return true
  }
  return false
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
  const complet = plan.liens.length === 0 || plan.liens.some(l => origines.has(cleLien(l)))
  const correspondance = lecture.access.correspondance
  const responsable = estMonAction(plan.porteur, moi, correspondance)
  if (!complet && !responsable) return null

  const modifier = complet && peutGererPlansAction(acteur.role)
  // La réponse revient au responsable. S'il ne désigne personne de l'organisation (équipe, départ), elle ne doit pas
  // rester bloquée : la gouvernance tranche.
  const repondre = responsable
    || (modifier && plan.ajustements.some(a => a.statut === 'PROPOSE') && !(await responsableIdentifiable(orgId, plan.porteur, correspondance)))
  return { plan, cfg, lecture, moi, origines, complet, responsable, droits: { modifier, repondre } satisfies DroitsPlan }
}
export type PlanCharge = NonNullable<Awaited<ReturnType<typeof chargerPlan>>>

/** Ajustement livré à l'écran : origine illisible non nommée, motif retiré avec elle (il peut la décrire). */
export function vueAjustement(a: PlanCharge['plan']['ajustements'][number], origines: ReadonlyMap<string, OrigineLue>, role: UserRole) {
  const lien = a.lienType && a.lienTargetId ? { type: a.lienType, targetId: a.lienTargetId, ref: a.lienRef } : null
  const lue = lien ? origines.get(cleLien(lien)) : undefined
  const nommee = !!lue?.nommee
  return {
    id: a.id, intitule: a.intitule, motif: lien && !nommee ? null : a.motif,
    lienType: nommee ? a.lienType : null, lienTargetId: nommee ? a.lienTargetId : null, lienRef: nommee ? a.lienRef : null,
    lienLabel: nommee ? lue!.libelle || a.lienLabel : null, lienHref: nommee ? lienSelonRole(lue!.lien, role).lien : null,
    origineMasquee: !!lien && !nommee,
    echeanceSouhaitee: a.echeanceSouhaitee, statut: a.statut, nouveau: estNouveau(a), demandeurNom: a.demandeurNom,
    vuLe: a.vuLe, decideLe: a.decideLe, motifRefus: a.motifRefus, createdAt: a.createdAt,
  }
}

/** Fiche d'un plan (null : introuvable ou non visible → 404). */
export async function lireFichePlan(orgId: string, id: string, acteur: Acteur) {
  const c = await chargerPlan(orgId, id, acteur)
  if (!c) return null
  const { liens, ajustements, organizationId: _o, createdById: _c, rappelLe: _r, identifiantsExternes, ...champs } = c.plan
  const nommes = c.complet ? liens.flatMap(l => {
    const o = c.origines.get(cleLien(l))
    return o?.nommee ? [{ id: l.id, type: l.type as PlanActionLienType, label: o.libelle, href: lienSelonRole(o.lien, acteur.role).lien }] : []
  }) : []
  return {
    plan: {
      ...champs, description: c.complet ? champs.description : null, identifiantsExternes: lireIdentifiantsExternes(identifiantsExternes),
      reduit: !c.complet, liens: nommes, ajustements: ajustements.map(a => vueAjustement(a, c.origines, acteur.role)),
    },
    droits: c.droits, estResponsable: c.responsable,
  }
}

const CANDIDATS_MAX = 5000

/** Actions OUVERTES proches d'un intitulé, parmi celles que l'utilisateur lit en entier (jamais une action réduite). */
export async function chercherActionsProches(orgId: string, titre: string, acteur: Acteur) {
  const { lecture } = await lecturePlansOrg(orgId, acteur, true)
  const candidats = await prisma.planAction.findMany({
    where: { organizationId: orgId, statut: { not: 'FAIT' } }, orderBy: { updatedAt: 'desc' }, take: CANDIDATS_MAX,
    select: { id: true, titre: true },
  })
  // Rapprochement d'abord (pur), puis droits sur les seules proches : une action non lisible ne prend pas de place.
  const proches = actionsProches(titre, candidats, CANDIDATS_MAX)
  if (!proches.length) return []
  const details = await prisma.planAction.findMany({
    where: { organizationId: orgId, id: { in: proches.map(p => p.id) } },
    select: { id: true, porteur: true, echeance: true, statut: true, liens: { select: { type: true, targetId: true, ref: true, label: true } } },
  })
  const origines = await lireOrigines(lecture, details.flatMap(d => d.liens))
  const parId = new Map(details.filter(d => !d.liens.length || d.liens.some(l => origines.has(cleLien(l)))).map(d => [d.id, d]))
  return proches.flatMap(p => {
    const d = parId.get(p.id)
    return d ? [{ id: p.id, titre: p.titre, porteur: d.porteur, echeance: d.echeance, statut: d.statut, score: p.score }] : []
  }).slice(0, ACTIONS_PROCHES_MAX)
}
