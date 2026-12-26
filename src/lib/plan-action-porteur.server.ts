// ─── Responsable d'une action : identifiant résolu à l'écriture ──────────────
// docs/specs/plan-action-unique.md, R4. Le responsable reste un texte libre. Son compte n'est JAMAIS cherché par le nom,
// que chacun modifie dans son profil : seulement par l'adresse e-mail exacte d'un membre actif, écrite seule ou sous la
// forme « Nom <email> » (le nom est alors gardé comme texte). Lire une action privée ou répondre à un ajustement exige cet
// identifiant. Texte inchangé et sans adresse : identifiant inchangé (une modification sans rapport ne réattribue rien).
import { prisma } from './prisma'
import { getEffectiveRoleForOrg } from './org-context.server'
import { lirePorteur } from './porteur'
import type { UserRole } from './permissions'

/** Responsable à enregistrer : texte affiché, et compte s'il est désigné par l'adresse exacte d'un membre actif. */
async function resoudre(orgId: string, saisie: string | null | undefined): Promise<{ porteur: string | null; porteurId: string | null }> {
  const { nom, email } = lirePorteur(saisie)
  // `insensitive` pour les comptes créés avec des majuscules. En base c'est un ILIKE, où « _ » et « % » sont des jokers :
  // l'égalité exacte est revérifiée ici.
  const comptes = email ? (await prisma.user.findMany({ where: { email: { equals: email, mode: 'insensitive' } }, select: { id: true, email: true } })).filter(c => c.email.toLowerCase() === email) : []
  if (comptes.length === 1 && (await porteurActif(orgId, comptes[0].id))) return { porteur: nom, porteurId: comptes[0].id }
  return { porteur: saisie?.trim() || null, porteurId: null }
}

/** Le responsable enregistré peut-il encore répondre (compte actif, accès à l'organisation) ? */
export async function porteurActif(orgId: string, porteurId: string | null): Promise<boolean> {
  if (!porteurId) return false
  const u = await prisma.user.findUnique({ where: { id: porteurId }, select: { role: true, isActive: true } })
  return !!u?.isActive && !!(await getEffectiveRoleForOrg(porteurId, u.role as UserRole, orgId))
}

/** Responsable d'une action CRÉÉE : texte et compte désigné. À appeler avant la transaction de création. */
export const champsPorteur = resoudre

/** Champs d'une écriture qui porte sur le responsable. Une adresse est toujours résolue, même si le nom affiché reste le même. */
export async function majPorteurId(orgId: string, avant: string | null, saisie: string | null): Promise<{ porteur: string | null; porteurId?: string | null }> {
  return (avant ?? '') === (saisie ?? '') && !lirePorteur(saisie).email ? { porteur: avant } : resoudre(orgId, saisie)
}
