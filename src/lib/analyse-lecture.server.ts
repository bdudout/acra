// ─── Lecture d'une analyse : décision UNIQUE côté serveur ───────────────────
// Le droit de lire dépend du rôle EFFECTIF dans l'organisation DE L'ANALYSE (`resolveAnalyseRole`), jamais du rôle
// d'instance : trop fort, il ouvrait des analyses à un LECTEUR (CWE-863) ; trop faible, il refusait l'export et
// l'historique à un membre habilité (audit 2026-12-23, constats 8 et 9). Règle de visibilité : `canViewAnalyse` (n° 63).
// L'analyse doit avoir été chargée avec `analyseAccessWhere` (isolation entre organisations).
import { canViewAnalyse, resolveAnalyseRole, type AnalyseOwnership, type SessionUser, type UserRole } from '@/lib/permissions'
import { getEffectiveRoleForOrg } from '@/lib/org-context.server'

export interface AnalyseALire extends AnalyseOwnership {
  organizationId: string | null
  statut: string
}

/** Rôle effectif de l'utilisateur dans l'organisation de l'analyse, et droit de la lire. */
export async function droitLectureAnalyse(user: SessionUser, analyse: AnalyseALire): Promise<{ role: UserRole; lisible: boolean }> {
  const role = resolveAnalyseRole(
    user.role, analyse.organizationId,
    analyse.organizationId ? await getEffectiveRoleForOrg(user.id, user.role, analyse.organizationId) : null,
  )
  return { role, lisible: canViewAnalyse({ id: user.id, role }, analyse) }
}
