// ─── Garde d'accès à la saisie directe de risques (serveur) ──────────────────
// Point unique de contrôle pour les routes `/api/analyses/[id]/risques**` :
//  1. l'analyse est accessible dans le périmètre de l'utilisateur (isolation) ;
//  2. sa méthode autorise la **saisie directe** (ISO 31000… ; pas EBIOS RM, où les
//     risques dérivent des scénarios) ;
//  3. l'utilisateur peut ÉDITER l'analyse (rôle EFFECTIF d'organisation, F01) ;
//  4. l'analyse n'est pas gelée (acceptation des risques résiduels) ;
//  5. son statut ne fige pas le contenu (SOUMIS, ou approuvée : APPROUVE, TERMINE / ARCHIVE après approbation — KO-A,
//     recette v2 2026-12-16) ; le suivi des plans d'action (`contenu: false`) reste ouvert après approbation.

import { prisma } from '@/lib/prisma'
import { canEditAnalyse, resolveAnalyseRole, type UserRole } from '@/lib/permissions'
import { droitLectureAnalyse } from '@/lib/analyse-lecture.server'
import { analyseAccessWhere, getEffectiveRoleForOrg } from '@/lib/org-context.server'
import { getOrgConfig } from '@/lib/org-config.server'
import { analyseGelee } from '@/lib/gel-analyse'
import { usesDirectRiskEntry } from '@/lib/methodes'
import { verrouStatut } from '@/lib/analyse-statut-transition'

type Guarded = {
  ok: true
  analyse: { id: string; organizationId: string; methode: string }
  /** Rôle effectif dans l'organisation de l'analyse ; options de structure et de validation de l'organisation. */
  role?: UserRole; petiteStructure?: boolean; projetSuppressionValidation?: boolean
} | { ok: false; status: number; error: string }

/** Lecture, ou suivi d'un plan d'action : non soumis au verrou de statut (une analyse approuvée reste lisible et suivie). */
export const HORS_CONTENU = { contenu: false } as const

/**
 * Vérifie les 5 conditions (accès, méthode, édition, gel, statut) ; renvoie l'analyse ou un refus. `contenu: false` :
 * écriture hors contenu approuvé (suivi d'un plan d'action), non soumise au verrou de statut.
 */
export async function guardDirectRisk(analyseId: string, userId: string, instanceRole: UserRole, opts: { contenu?: boolean } = {}): Promise<Guarded> {
  const analyse = await prisma.analyse.findFirst({
    where: await analyseAccessWhere(userId, instanceRole, analyseId),
    include: { accesUtilisateurs: true },
  })
  if (!analyse || analyse.deletedAt) return { ok: false, status: 404, error: 'Analyse introuvable' }

  // La méthode doit autoriser la saisie directe (sinon les risques dérivent des scénarios).
  if (!usesDirectRiskEntry(analyse.methode)) {
    return { ok: false, status: 400, error: 'methode_sans_saisie_directe' }
  }

  const effRole = resolveAnalyseRole(
    instanceRole, analyse.organizationId,
    analyse.organizationId ? await getEffectiveRoleForOrg(userId, instanceRole, analyse.organizationId) : null,
  )
  if (!canEditAnalyse({ id: userId, role: effRole }, { userId: analyse.userId, accesUtilisateurs: analyse.accesUtilisateurs })) {
    return { ok: false, status: 403, error: 'Édition non autorisée' }
  }

  const orgConfig = await getOrgConfig(analyse.organizationId)
  if (analyseGelee(analyse.risquesResiduelsStatut, orgConfig.gelApresAcceptationActive)) {
    return { ok: false, status: 403, error: 'ANALYSE_GELEE' }
  }
  if (opts.contenu !== false) {
    const motif = verrouStatut(analyse.statut, instanceRole, { approuvee: !!analyse.approuveLe })
    if (motif) return { ok: false, status: 403, error: motif }
  }

  return { ok: true, analyse: { id: analyse.id, organizationId: analyse.organizationId, methode: analyse.methode }, role: effRole, petiteStructure: orgConfig.petiteStructure, projetSuppressionValidation: orgConfig.projetSuppressionValidation }
}

/**
 * Garde de VALIDATION d'une demande de suppression (projet 360) : le validateur (RM, ou RSSI si risque cyber) n'a pas
 * forcément le droit d'éditer l'analyse ; il lui suffit d'y accéder. Le contrôle du rôle et de la demande en attente
 * se fait dans la route (lib/projet360-suppression). Analyse gelée, soumise ou approuvée → refus, comme pour toute écriture.
 */
export async function guardValidationSuppression(analyseId: string, userId: string, instanceRole: UserRole): Promise<Guarded> {
  const analyse = await prisma.analyse.findFirst({ where: await analyseAccessWhere(userId, instanceRole, analyseId) })
  if (!analyse || analyse.deletedAt || analyse.methode !== 'PROJET_360') return { ok: false, status: 404, error: 'Analyse introuvable' }
  const role = resolveAnalyseRole(
    instanceRole, analyse.organizationId,
    analyse.organizationId ? await getEffectiveRoleForOrg(userId, instanceRole, analyse.organizationId) : null,
  )
  const orgConfig = await getOrgConfig(analyse.organizationId)
  if (analyseGelee(analyse.risquesResiduelsStatut, orgConfig.gelApresAcceptationActive)) return { ok: false, status: 403, error: 'ANALYSE_GELEE' }
  // KO-A : une suppression validée modifierait le contenu soumis ou approuvé.
  const motif = verrouStatut(analyse.statut, instanceRole, { approuvee: !!analyse.approuveLe })
  if (motif) return { ok: false, status: 403, error: motif }
  return { ok: true, analyse: { id: analyse.id, organizationId: analyse.organizationId, methode: analyse.methode }, role, petiteStructure: orgConfig.petiteStructure, projetSuppressionValidation: orgConfig.projetSuppressionValidation }
}

/** Garde de LECTURE d'un projet 360 (plans, actifs, fichiers) : même visibilité que l'analyse (403 sinon), sans droit d'édition requis. */
export async function guardLectureProjet360(analyseId: string, userId: string, instanceRole: UserRole): Promise<{ ok: true; analyse: { id: string; organizationId: string | null } } | { ok: false; status: number; error: string }> {
  const analyse = await prisma.analyse.findFirst({ where: await analyseAccessWhere(userId, instanceRole, analyseId), select: { id: true, organizationId: true, userId: true, statut: true, methode: true, deletedAt: true, accesUtilisateurs: { select: { userId: true, permission: true } } } })
  if (!analyse || analyse.deletedAt || analyse.methode !== 'PROJET_360') return { ok: false, status: 404, error: 'Analyse introuvable' }
  if (!(await droitLectureAnalyse({ id: userId, role: instanceRole }, analyse)).lisible) return { ok: false, status: 403, error: 'ACCES_ANALYSE_REFUSE' }
  return { ok: true, analyse: { id: analyse.id, organizationId: analyse.organizationId } }
}

