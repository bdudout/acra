// ─── Qualité de la donnée : état d'une LISTE (audit UX 2026-12-15, B1) ───
// Pour chaque ligne d'une liste mono-organisation (registre, incidents, contrats TIC, processus, en-tête d'analyse) :
//  • validationEnAttente : une demande VALIDATION_4_YEUX EN_ATTENTE existe (étape 1 ou 2) → badge « En validation » ;
//  • blocageDemande : motif de masquage de « Demander la validation » (quatre yeux ne couvrant pas l'objet, ou aucune
//    personne habilitée à trancher dans l'organisation, demandeur et auteur exclus) ; null = demande possible.
// Requêtes en nombre FIXE (demandes en attente, chemin de l'org, appartenances, super-admins), jamais par ligne.
// La règle d'habilitation est celle du serveur (roleValideurQualite) : la matrice RBAC n'est pas modifiée ici.
import { prisma } from '@/lib/prisma'
import {
  blocageDemandeValidation, couvertureValidationQualite, membresEffectifs, valideurEligibleExiste,
  type BlocageDemandeValidation,
} from '@/lib/qualite-demande'
import type { CibleQualite } from '@/lib/double-validation'

export type EtatQualiteLigne = { validationEnAttente: boolean; blocageDemande: BlocageDemandeValidation | null }

type CfgQualite = { quatreYeuxNiveau: string; quatreYeuxActions: readonly string[]; secondeLigneActive: boolean; validationAnalyseSystematique?: boolean }

/** Membres actifs de l'organisation avec leur rôle effectif (directe, sinon SUBTREE d'un ancêtre ; super-admins). */
async function membresOrganisation(orgId: string): Promise<{ userId: string; role: string }[]> {
  const org = await prisma.organization.findUnique({ where: { id: orgId }, select: { path: true } })
  if (!org) return []
  const [rows, supers] = await Promise.all([
    prisma.orgMembership.findMany({
      where: { OR: [{ organizationId: orgId }, { scope: 'SUBTREE' }], user: { isActive: true } },
      select: { userId: true, role: true, scope: true, organization: { select: { path: true } } },
    }),
    prisma.user.findMany({ where: { role: 'SUPER_ADMIN', isActive: true }, select: { id: true } }),
  ])
  const membres = membresEffectifs(org.path, rows.map(r => ({ userId: r.userId, role: r.role, scope: r.scope, path: r.organization.path })))
  const deja = new Set(membres.map(m => m.userId))
  return [...membres, ...supers.filter(s => !deja.has(s.id)).map(s => ({ userId: s.id, role: 'SUPER_ADMIN' }))]
}

/** État qualité de chaque ligne (clé = id), pour l'utilisateur `userId` (demandeur potentiel). */
export async function qualiteListe(p: {
  orgId: string; cfg: CfgQualite; cibleType: CibleQualite; userId: string; items: readonly { id: string; auteurId?: string | null }[]
}): Promise<Map<string, EtatQualiteLigne>> {
  const out = new Map<string, EtatQualiteLigne>()
  if (p.items.length === 0) return out
  const ids = p.items.map(i => i.id)
  const enAttente = new Set((await prisma.demandeValidation.findMany({
    where: { organizationId: p.orgId, type: 'VALIDATION_4_YEUX', statut: 'EN_ATTENTE', cibleId: { in: ids } }, select: { cibleId: true },
  })).map(d => d.cibleId))
  const couvert = couvertureValidationQualite(p.cfg, p.cibleType)
  const membres = couvert ? await membresOrganisation(p.orgId) : []
  for (const i of p.items) {
    const valideurEligible = couvert && valideurEligibleExiste({ cibleType: p.cibleType, membres, demandeurId: p.userId, auteurId: i.auteurId, secondeLigneActive: p.cfg.secondeLigneActive })
    out.set(i.id, { validationEnAttente: enAttente.has(i.id), blocageDemande: blocageDemandeValidation({ couvert, valideurEligible }) })
  }
  return out
}
