// ─── Échelles de cotation : champs et validation (PUR) ───────────────────────
// La ligne `Configuration` porte AUSSI des réglages d'instance (modules, API, démo…) : l'API des échelles ne lit et
// n'écrit que les champs ci-dessous.
import { z } from 'zod'
import { isAdminRole, type UserRole } from '@/lib/permissions'

export const SELECT_ECHELLES = {
  nbNiveaux: true, echelleGravite: true, echelleVraisemblance: true, seuilsMatrice: true, matriceMode: true, matriceQualitative: true,
} as const

/**
 * Droit de modifier les échelles de la ligne `cible`. SUPER_ADMIN : toujours. ADMIN (rôle EFFECTIF dans l'organisation
 * active) : la ligne de cette organisation ; la ligne racine « global » seulement s'il administre l'organisation
 * « global » et qu'elle est la SEULE de l'instance — sinon il changerait les échelles des autres organisations.
 */
export function peutEditerEchelles(p: { instanceRole: UserRole; role: UserRole; activeOrgId: string | null; cible: string; autresOrganisations: number }): boolean {
  if (p.instanceRole === 'SUPER_ADMIN') return true
  if (!isAdminRole(p.role) || p.activeOrgId !== p.cible) return false
  return p.cible !== 'global' || p.autresOrganisations === 0
}

const couleur = z.string().regex(/^#[0-9a-f]{3,8}$/i)
const niveau = z.object({ niveau: z.number().int().min(1).max(5), label: z.string().max(200), description: z.string().max(2000).default(''), couleur })
const seuil = z.object({ scoreMin: z.number().min(0).max(1000), scoreMax: z.number().min(0).max(1000), label: z.string().max(200), couleur })
const cellule = z.object({ gravite: z.number().int().min(1).max(5), vraisemblance: z.number().int().min(1).max(5), seuilLabel: z.string().max(200) })

export const echellesSchema = z.object({
  nbNiveaux: z.union([z.literal(4), z.literal(5)]).default(4),
  echelleGravite: z.array(niveau),
  echelleVraisemblance: z.array(niveau),
  seuilsMatrice: z.array(seuil).max(20).nullish(),
  // Valeur inconnue ⇒ quantitatif (comportement historique).
  matriceMode: z.enum(['QUANTITATIVE', 'QUALITATIVE']).catch('QUANTITATIVE'),
  matriceQualitative: z.array(cellule).max(25).nullish(),
}).superRefine((d, ctx) => {
  for (const champ of ['echelleGravite', 'echelleVraisemblance'] as const) {
    if (d[champ].length !== d.nbNiveaux) ctx.addIssue({ code: 'custom', path: [champ], message: 'nb_niveaux' })
  }
})
