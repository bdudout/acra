// ─── Qualité de la donnée : état d'une LISTE (audit UX 2026-12-15, B1) ───
// Pour chaque ligne d'une liste mono-organisation (registre, incidents, contrats TIC, processus, en-tête d'analyse) :
//  • validationEnAttente : une demande VALIDATION_4_YEUX EN_ATTENTE existe (étape 1 ou 2) → badge « En validation » ;
//  • blocageDemande : motif de masquage de « Demander la validation » (quatre yeux ne couvrant pas l'objet, ou aucune
//    personne habilitée à trancher dans l'organisation, demandeur et auteur exclus) ; null = demande possible.
// Requêtes en nombre FIXE (demandes en attente, chemin de l'org, appartenances, objets si besoin), jamais par ligne.
// La règle d'habilitation est celle du serveur (roleValideurQualite) : la matrice RBAC n'est pas modifiée ici.
// Recette 2026-12-16 B-K8 : seuls les MEMBRES de l'organisation (appartenance directe ou SUBTREE) comptent comme
// valideurs du circuit ; un SUPER_ADMIN d'instance sans appartenance n'en fait pas partie (sinon « aucun valideur » ne
// se déclenchait jamais). Quand le quatre yeux est EXIGÉ pour l'objet, il faut deux valideurs distincts.
// Option adminValideurRisquesActive : l'ADMIN de l'organisation compte parmi les valideurs des risques.
// Le même calcul sert au refus serveur de POST /api/qualite/validations (B-K7).
import { prisma } from '@/lib/prisma'
import {
  blocageDemandeValidation, couvertureValidationQualite, membresEffectifs, valideurEligibleExiste,
  type BlocageDemandeValidation,
} from '@/lib/qualite-demande'
import type { CibleQualite } from '@/lib/double-validation'
import { etatsCiblesQualite } from '@/lib/double-validation.server'

export type EtatQualiteLigne = { validationEnAttente: boolean; blocageDemande: BlocageDemandeValidation | null }

type CfgQualite = { quatreYeuxNiveau: string; quatreYeuxActions: readonly string[]; secondeLigneActive: boolean; validationAnalyseSystematique?: boolean; adminValideurRisquesActive?: boolean; memeValideurDeuxNiveauxActive?: boolean }

/** Membres actifs de l'organisation avec leur rôle effectif (appartenance directe, sinon SUBTREE d'un ancêtre). */
export async function membresOrganisation(orgId: string): Promise<{ userId: string; role: string }[]> {
  const org = await prisma.organization.findUnique({ where: { id: orgId }, select: { path: true } })
  if (!org) return []
  const rows = await prisma.orgMembership.findMany({
    where: { OR: [{ organizationId: orgId }, { scope: 'SUBTREE' }], user: { isActive: true } },
    select: { userId: true, role: true, scope: true, organization: { select: { path: true } } },
  })
  return membresEffectifs(org.path, rows.map(r => ({ userId: r.userId, role: r.role, scope: r.scope, path: r.organization.path })))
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
  const eligibles = (i: { auteurId?: string | null }, requis: number) =>
    valideurEligibleExiste({ cibleType: p.cibleType, membres, demandeurId: p.userId, auteurId: i.auteurId, secondeLigneActive: p.cfg.secondeLigneActive, requis, adminValideur: p.cfg.adminValideurRisquesActive === true })
  // Un seul valideur possible : le périmètre réel de l'objet décide (quatre yeux exigé → second valideur manquant).
  const aVerifier = couvert ? p.items.filter(i => eligibles(i, 1) && !eligibles(i, 2)).map(i => i.id) : []
  const etats = aVerifier.length ? await etatsCiblesQualite(p.cibleType, aVerifier, p.orgId, p.cfg) : new Map<string, { quatreYeuxRequis: boolean }>()
  for (const i of p.items) {
    const valideurEligible = couvert && eligibles(i, 1)
    // Option « même personne aux deux niveaux » : un seul valideur suffit (arbitrage 1.0.6).
    const secondValideurManquant = etats.get(i.id)?.quatreYeuxRequis === true && p.cfg.memeValideurDeuxNiveauxActive !== true
    out.set(i.id, { validationEnAttente: enAttente.has(i.id), blocageDemande: blocageDemandeValidation({ couvert, valideurEligible, secondValideurManquant }) })
  }
  return out
}
