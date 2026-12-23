// ─── SCIM 2.0 — couche serveur (provisioning per-org via OrgMembership) ──────
// Un IdP (SailPoint/Azure AD/Okta) provisionne/déprovisionne les comptes d'UNE
// organisation, authentifié par une clé d'API à scope `provision`. Le compte
// ACRA (User) est partagé entre organisations ; l'appartenance à l'org passe par
// OrgMembership. Déprovisionner = retirer l'appartenance à CETTE org SANS toucher
// à l'identité globale (F02) : une clé d'org ne suspend ni ne réactive un compte
// d'instance, et n'écrase pas son profil global.

import { detacherMembre } from '@/lib/detachement-membre.server'
import { getMembershipMode, inviteToOrganization } from '@/lib/org-invitation.server'
import { prisma } from '@/lib/prisma'
import { acraUserToScim, type AcraUserFields } from '@/lib/scim'

/** Rôle par défaut des comptes provisionnés par SCIM (moindre privilège). */
export const SCIM_DEFAULT_ROLE = 'LECTEUR' as const

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const db = prisma as any

/** Un utilisateur (avec appartenance à l'org) → ressource SCIM, ou null. */
export async function scimGetById(orgId: string, id: string) {
  const m = await db.orgMembership.findFirst({ where: { organizationId: orgId, userId: id }, include: { user: true } })
  if (!m) return null
  return acraUserToScim({ id: m.user.id, email: m.user.email, name: m.user.name, isActive: m.user.isActive })
}

/** Recherche par e-mail (filtre userName eq) dans l'org. */
export async function scimFindByEmail(orgId: string, email: string) {
  const m = await db.orgMembership.findFirst({ where: { organizationId: orgId, user: { email } }, include: { user: true } })
  if (!m) return null
  return acraUserToScim({ id: m.user.id, email: m.user.email, name: m.user.name, isActive: m.user.isActive })
}

/**
 * Provisionne un compte dans l'org. Crée l'utilisateur s'il n'existe pas encore
 * (identité alors née de cette org). S'il EXISTE déjà (compte global partagé),
 * on ajoute seulement l'appartenance — sans modifier son identité globale (F02).
 * Renvoie { conflict, resource }. Appartenance déjà présente → conflit.
 *
 * Mode d'adhésion de l'instance (T23, audit 2026-12-23) : en INVITATION, une clé d'organisation ne rattache ni ne crée
 * de compte sans consentement. Une invitation part (même réponse que l'e-mail ait un compte ou non), `invited: true` et
 * la ressource reste inactive tant que la personne n'a pas accepté.
 */
export async function scimProvision(orgId: string, fields: AcraUserFields, invitePar: string): Promise<{ conflict: boolean; invited?: boolean; resource: ReturnType<typeof acraUserToScim> }> {
  if ((await getMembershipMode()).mode === 'INVITATION') {
    const membre = (await scimFindByEmail(orgId, fields.email)) ?? (await scimFindByEmail(orgId, fields.email.trim().toLowerCase()))
    if (membre) return { conflict: true, resource: membre }
    const { invitationId } = await inviteToOrganization({ organizationId: orgId, email: fields.email, role: SCIM_DEFAULT_ROLE, scope: 'NODE', invitedById: invitePar })
    return { conflict: false, invited: true, resource: acraUserToScim({ id: invitationId, email: fields.email, name: fields.name, isActive: false }) }
  }
  const existingUser = await db.user.findUnique({ where: { email: fields.email } })
  if (existingUser) {
    const membership = await db.orgMembership.findUnique({ where: { userId_organizationId: { userId: existingUser.id, organizationId: orgId } } })
    if (membership) {
      return { conflict: true, resource: acraUserToScim({ id: existingUser.id, email: existingUser.email, name: existingUser.name, isActive: existingUser.isActive }) }
    }
    // F02 (CWE-863) : une clé limitée à UNE organisation ne doit PAS écrire sur
    // l'identité GLOBALE d'un compte pré-existant, partagé entre organisations.
    // On ajoute seulement l'appartenance à cette org ; on ne lève PAS une éventuelle
    // suspension d'instance (isActive) et on n'écrase PAS le profil (name). La levée
    // d'une suspension d'instance relève d'un administrateur d'instance, hors SCIM.
    await db.orgMembership.create({ data: { userId: existingUser.id, organizationId: orgId, role: SCIM_DEFAULT_ROLE } })
    return { conflict: false, resource: acraUserToScim({ id: existingUser.id, email: existingUser.email, name: existingUser.name, isActive: existingUser.isActive }) }
  }
  const user = await db.user.create({
    data: { email: fields.email, name: fields.name, isActive: fields.active, role: SCIM_DEFAULT_ROLE, memberships: { create: { organizationId: orgId, role: SCIM_DEFAULT_ROLE } } },
  })
  return { conflict: false, resource: acraUserToScim({ id: user.id, email: user.email, name: user.name, isActive: user.isActive }) }
}

/** Met à jour un compte de l'org (nom, active). active=false → déprovisionne. */
export async function scimUpdate(orgId: string, id: string, fields: { active: boolean; name: string | null }) {
  const m = await db.orgMembership.findFirst({ where: { organizationId: orgId, userId: id }, include: { user: true } })
  if (!m) return null
  if (!fields.active) { await scimDeprovision(orgId, id); return acraUserToScim({ id, email: m.user.email, name: m.user.name, isActive: false }) }
  // F02 (CWE-863) : active=true garantit l'APPARTENANCE à l'org (déjà présente ici),
  // mais ne modifie PAS l'identité globale — pas de levée de suspension d'instance
  // ni d'écrasement du profil depuis une clé d'org. No-op au niveau global.
  return acraUserToScim({ id: m.user.id, email: m.user.email, name: m.user.name, isActive: m.user.isActive })
}

/**
 * Déprovisionne : retire l'appartenance à CETTE org, ses accès nominatifs et ses analyses (réattribuées à un ADMIN),
 * et révoque ses clés d'API hors périmètre (MCP-11). Un départ constaté par l'annuaire coupe toujours l'accès, même
 * pour le dernier ADMIN. F02 (CWE-863) : l'identité GLOBALE n'est pas suspendue (décision d'administrateur
 * d'instance). Renvoie false si l'utilisateur n'était pas dans l'org.
 */
export async function scimDeprovision(orgId: string, id: string): Promise<boolean> {
  const m = await db.orgMembership.findFirst({ where: { organizationId: orgId, userId: id } })
  if (!m) return false
  await detacherMembre({ userId: id, organizationIds: [orgId], dernierAdmin: 'autoriser' })
  return true
}
