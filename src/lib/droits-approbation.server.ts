// ─── Droits d'approbation d'une analyse (serveur) ────────────────────────────
// Charge ce qu'il faut (membres, autre valideur éligible) pour la règle pure `droitsApprobation`
// (lib/analyse-statut-transition), lue par /approbation, le PATCH {statut}, POST /revisions, la page de l'analyse et
// la vue projet 360. Un SUPER_ADMIN d'instance sans appartenance ne compte pas comme valideur (comme B-K8, qualite-liste).
import { countOrgMembers } from '@/lib/org-context.server'
import { optionsStructure } from '@/lib/org-config.server'
import { membresOrganisation } from '@/lib/qualite-liste.server'
import { autreValideurEligible, droitsApprobation, type DroitsApprobation, type OptionsApprobation } from '@/lib/analyse-statut-transition'
import type { AnalyseOwnership, SessionUser, UserRole } from '@/lib/permissions'

/** Droits de `user` (rôle EFFECTIF dans l'organisation de l'analyse). `structure` : à passer si déjà chargée. */
export async function chargerDroitsApprobation(
  user: SessionUser, analyse: AnalyseOwnership & { organizationId?: string | null }, structure?: OptionsApprobation,
): Promise<DroitsApprobation> {
  const opts = structure ?? await optionsStructure(analyse.organizationId)
  // Les membres ne changent la décision que pour l'auteur : aucune requête de plus pour les autres, ni sans organisation.
  if (analyse.userId !== user.id || !analyse.organizationId) return droitsApprobation(user, analyse, { structure: opts, nbMembres: 0, autreValideur: true })
  const [nbMembres, membres] = await Promise.all([countOrgMembers(analyse.organizationId), membresOrganisation(analyse.organizationId)])
  const autreValideur = autreValideurEligible(user.id, analyse, membres.map(m => ({ userId: m.userId, role: m.role as UserRole })), opts)
  return droitsApprobation(user, analyse, { structure: opts, nbMembres, autreValideur })
}
