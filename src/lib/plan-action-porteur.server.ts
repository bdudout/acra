// ─── Responsable d'une action : identifiant résolu à l'écriture ──────────────
// docs/specs/plan-action-unique.md, R4. Le responsable reste un texte libre ; s'il désigne exactement UN membre actif de
// l'organisation (adresse e-mail, sinon nom unique), son identifiant est enregistré avec lui. Répondre à un ajustement
// exige cet identifiant : changer son nom dans son profil ne donne donc aucun droit. Texte inchangé : identifiant
// inchangé (une modification sans rapport ne réattribue pas l'action).
import { prisma } from './prisma'
import { getEffectiveRoleForOrg } from './org-context.server'
import { membreDesigne } from './mes-actions'
import type { UserRole } from './permissions'

/** Membre actif de l'organisation (ou héritant d'un rôle d'une organisation parente) désigné par ce texte, ou null. */
export async function resoudrePorteurId(orgId: string, porteur: string | null | undefined): Promise<string | null> {
  if (!porteur?.trim()) return null
  const org = await prisma.organization.findUnique({ where: { id: orgId }, select: { path: true } })
  const arbre = [...new Set([orgId, ...(org?.path ?? '').split('/').filter(Boolean)])]
  const comptes = await prisma.user.findMany({
    where: { isActive: true, memberships: { some: { organizationId: { in: arbre } } } }, select: { id: true, name: true, email: true, role: true },
  })
  // Un membre d'une organisation parente peut n'avoir aucun rôle ici : écarté avant de juger le nom unique.
  const membres = []
  for (const c of comptes) if (membreDesigne(porteur, [c]) && (await getEffectiveRoleForOrg(c.id, c.role as UserRole, orgId))) membres.push(c)
  return membreDesigne(porteur, membres)?.id ?? null
}

/** Le responsable enregistré peut-il encore répondre (compte actif, accès à l'organisation) ? */
export async function porteurActif(orgId: string, porteurId: string | null): Promise<boolean> {
  if (!porteurId) return false
  const u = await prisma.user.findUnique({ where: { id: porteurId }, select: { role: true, isActive: true } })
  return !!u?.isActive && !!(await getEffectiveRoleForOrg(porteurId, u.role as UserRole, orgId))
}

/** Responsable d'une action CRÉÉE : texte et compte désigné. À appeler avant la transaction de création. */
export async function champsPorteur(orgId: string, porteur: string | null | undefined): Promise<{ porteur: string | null; porteurId: string | null }> {
  return { porteur: porteur ?? null, porteurId: await resoudrePorteurId(orgId, porteur) }
}

/** Champ à ajouter quand une écriture porte sur le responsable ; {} si le texte ne change pas. */
export async function majPorteurId(orgId: string, avant: string | null, apres: string | null): Promise<{ porteurId?: string | null }> {
  return (avant ?? '') === (apres ?? '') ? {} : { porteurId: await resoudrePorteurId(orgId, apres) }
}
