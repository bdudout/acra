// ─── Donnée golden : demande de validation et badge agrégé (lot G2c-3) ───
// Logique pure des routes /api/qualite/* et du composant QualiteDonnee (tests : qualite-demande.test.ts).
import { analyseValidableQualite, controlerCibleValidation, estCibleQualite, type CibleQualite } from './double-validation'
import { estStatutQualite, type StatutQualite } from './qualite-donnee'
import { actionQuatreYeuxDeCible, quatreYeuxCouvre } from './quatre-yeux-config'
import { isAdminRole, peutGererRegistreTic, peutValiderQualiteRisques, type UserRole } from './permissions'
import { peutQualifierIncident } from './incident'
import { isInSubtree } from './org-context'

export type ErreurDemandeValidation = 'cible_type_invalide' | 'cible_id_invalide' | 'risque_analyse_valide_au_global'

/** Corps `{ cibleType, cibleId }` d'une demande de validation : cible connue, id non vide, risque d'analyse isolé refusé (D11). */
export function validerDemandeValidation(input: unknown): { ok: true; cibleType: CibleQualite; cibleId: string } | { ok: false; erreur: ErreurDemandeValidation } {
  const o = (input && typeof input === 'object' ? input : {}) as Record<string, unknown>
  if (!estCibleQualite(o.cibleType)) return { ok: false, erreur: 'cible_type_invalide' }
  const cibleId = typeof o.cibleId === 'string' ? o.cibleId.trim() : ''
  if (!cibleId) return { ok: false, erreur: 'cible_id_invalide' }
  const refus = controlerCibleValidation(o.cibleType)
  if (refus) return { ok: false, erreur: refus }
  return { ok: true, cibleType: o.cibleType, cibleId }
}

/**
 * Badge d'une analyse à partir de ses risques : BROUILLON si un risque l'est (ou statut inconnu) ou s'il n'y a aucun
 * risque ; VALIDE si au moins un risque est VALIDE ; sinon VALIDE_4_YEUX. Contestée dès qu'un risque l'est.
 */
export function statutQualiteAgrege(risques: readonly { statutQualite: string; contestee: boolean }[]): { statut: StatutQualite; contestee: boolean } {
  const contestee = risques.some(r => r.contestee)
  if (risques.length === 0 || risques.some(r => !estStatutQualite(r.statutQualite) || r.statutQualite === 'BROUILLON')) return { statut: 'BROUILLON', contestee }
  return { statut: risques.some(r => r.statutQualite === 'VALIDE') ? 'VALIDE' : 'VALIDE_4_YEUX', contestee }
}

/** Analyse dont on peut demander la validation : soumise, approuvée ou terminée (D13), et au moins un risque. */
export function controlerAnalyseDemandable(statut: string, nbRisques: number): 'ANALYSE_NON_SOUMISE' | 'analyse_sans_risque' | null {
  if (!analyseValidableQualite(statut)) return 'ANALYSE_NON_SOUMISE'
  return nbRisques === 0 ? 'analyse_sans_risque' : null
}

// ─── Audit UX 2026-12-15, B1 : état affiché, droit de demander la validation, étapes ───

/** État affiché d'une donnée : une demande VALIDATION_4_YEUX en attente (étape 1 ou 2) prime sur le statut qualité. */
export type EtatQualiteAffiche = 'BROUILLON' | 'EN_VALIDATION' | 'VALIDE' | 'VALIDE_4_YEUX'
export function etatQualiteAffiche(statut: string | null | undefined, enValidation: boolean | null | undefined): EtatQualiteAffiche {
  if (enValidation) return 'EN_VALIDATION'
  return estStatutQualite(statut) ? statut : 'BROUILLON'
}

/**
 * Badge « En validation » d'une ANALYSE (O7, rejeu v2-2 2026-12-16) : la demande VALIDATION_4_YEUX créée à la soumission
 * n'est décidable que sur une analyse SOUMIS, APPROUVE ou TERMINE (D13, `analyseValidableQualite`). Archivée ou rouverte,
 * la demande restée EN_ATTENTE ne peut plus être tranchée : elle n'est pas affichée (la donnée n'est pas supprimée).
 */
export function validationAnalyseEnCours(statutAnalyse: string, demandeEnAttente: boolean | null | undefined): boolean {
  return demandeEnAttente === true && analyseValidableQualite(statutAnalyse)
}

/**
 * La validation qualité de ce type d'objet est-elle en vigueur dans l'organisation ? Quatre yeux couvrant l'action
 * (`quatreYeuxCouvre`) ; pour une analyse, aussi la validation RM/RSSI systématique.
 */
export function couvertureValidationQualite(
  cfg: { quatreYeuxNiveau: string; quatreYeuxActions: readonly string[]; validationAnalyseSystematique?: boolean },
  cibleType: CibleQualite,
): boolean {
  if (cibleType === 'ANALYSE' && cfg.validationAnalyseSystematique) return true
  return quatreYeuxCouvre(cfg, actionQuatreYeuxDeCible(cibleType))
}

/**
 * Rôle habilité à trancher la validation qualité d'un type d'objet (source unique, utilisée aussi par
 * double-validation.server) : incident → peutQualifierIncident ; contrat TIC → registre TIC ; processus → ADMIN ;
 * risques (registre, analyse) → RM ou RSSI, plus l'ADMIN si `adminValideur` (orgConfig.adminValideurRisquesActive). Les exclusions de personne (demandeur, auteur) sont à part.
 */
export function roleValideurQualite(cibleType: CibleQualite, role: string, secondeLigneActive: boolean, adminValideur = false): boolean {
  const r = role as UserRole
  switch (cibleType) {
    case 'INCIDENT': return peutQualifierIncident(r, secondeLigneActive)
    case 'CONTRAT_TIC': return peutGererRegistreTic(r)
    case 'PROCESSUS': return isAdminRole(r)
    case 'RISK_ITEM': case 'RISQUE': case 'ANALYSE': return peutValiderQualiteRisques(r, { adminValideur })
  }
}

export type AppartenanceOrg = { userId: string; role: string; scope: string; path: string }
/**
 * Rôle effectif de chaque membre dans l'organisation de chemin `path` (même règle que getEffectiveRoleForOrg) :
 * appartenance directe, sinon appartenance SUBTREE de l'ancêtre le plus proche.
 */
export function membresEffectifs(path: string, appartenances: readonly AppartenanceOrg[]): { userId: string; role: string }[] {
  const out = new Map<string, string>()
  for (const a of appartenances) if (a.path === path) out.set(a.userId, a.role)
  for (const a of [...appartenances].sort((x, y) => y.path.length - x.path.length)) {
    if (!out.has(a.userId) && a.scope === 'SUBTREE' && a.path !== path && isInSubtree(path, a.path)) out.set(a.userId, a.role)
  }
  return [...out].map(([userId, role]) => ({ userId, role }))
}

/**
 * Existe-t-il, parmi les membres, assez de personnes habilitées à trancher, distinctes du demandeur et de l'auteur ?
 * `requis` = nombre de valideurs DISTINCTS nécessaires (2 quand le quatre yeux est exigé pour l'objet : le valideur de
 * l'étape 1 ne compte pas à l'étape 2) ; 1 par défaut.
 */
export function valideurEligibleExiste(p: {
  cibleType: CibleQualite; membres: readonly { userId: string; role: string }[]; demandeurId: string; auteurId?: string | null; secondeLigneActive: boolean
  requis?: number; adminValideur?: boolean
}): boolean {
  const eligibles = new Set(p.membres.filter(m => m.userId !== p.demandeurId && m.userId !== p.auteurId && roleValideurQualite(p.cibleType, m.role, p.secondeLigneActive, p.adminValideur === true)).map(m => m.userId))
  return eligibles.size >= (p.requis ?? 1)
}

export type BlocageDemandeValidation = 'quatre_yeux_inactif' | 'aucun_valideur' | 'second_valideur_absent'
/**
 * Motif de refus de « Demander la validation » (null = demande possible) : quatre yeux ne couvrant pas l'objet, aucune
 * personne habilitée, ou une seule alors que le quatre yeux exige deux valideurs distincts (recette 2026-12-16 B-K8).
 */
export function blocageDemandeValidation(p: { couvert: boolean; valideurEligible: boolean; secondValideurManquant?: boolean }): BlocageDemandeValidation | null {
  if (!p.couvert) return 'quatre_yeux_inactif'
  if (!p.valideurEligible) return 'aucun_valideur'
  return p.secondValideurManquant ? 'second_valideur_absent' : null
}

/**
 * Nombre d'étapes d'une demande VALIDATION_4_YEUX : 2 dès l'étape 2, ou si le quatre yeux est EXIGÉ pour cet objet
 * (périmètre réel : exigeQuatreYeux, pas seulement la couverture de l'action — recette 2026-12-16 B-K6) ; 1 sinon.
 */
export function etapesValidationQualite(p: { etape: 1 | 2; quatreYeuxRequis: boolean }): 1 | 2 {
  return p.etape === 2 || p.quatreYeuxRequis ? 2 : 1
}

/** État qualité d'un objet (ou d'un risque d'une analyse) pour le calcul du périmètre réel. */
export type EtatObjetQualite = { statut: string; valideurs: readonly string[]; quatreYeuxRequis: boolean }
/**
 * Synthèse d'une cible (un objet, ou tous les risques d'une analyse) : quatre yeux requis si au moins un objet l'exige ;
 * valideurs déjà comptés = ceux de l'étape 1 des objets VALIDE soumis au quatre yeux (ils ne peuvent pas trancher l'étape 2).
 */
export function syntheseCibleQualite(objets: readonly EtatObjetQualite[]): { quatreYeuxRequis: boolean; dejaComptes: string[] } {
  const dejaComptes = new Set<string>()
  for (const o of objets) if (o.statut === 'VALIDE' && o.quatreYeuxRequis) for (const v of o.valideurs) dejaComptes.add(v)
  return { quatreYeuxRequis: objets.some(o => o.quatreYeuxRequis), dejaComptes: [...dejaComptes] }
}

/**
 * Motif pour lequel « Approuver » n'est pas proposé à l'utilisateur (B-K6 / D-6) ; null = il peut trancher.
 * `statutAnalyse` (cible ANALYSE seulement) : une analyse non validable (EN_COURS, REJETE, ARCHIVE…) donne
 * ANALYSE_NON_SOUMISE, comme la décision côté serveur (recette 2026-12-16 KO-O7a).
 */
export function motifNonDecidable(p: { userId: string; dejaComptes: readonly string[]; statutAnalyse?: string | null }): 'ANALYSE_NON_SOUMISE' | 'valideur_deja_compte' | null {
  if (typeof p.statutAnalyse === 'string' && !analyseValidableQualite(p.statutAnalyse)) return 'ANALYSE_NON_SOUMISE'
  return p.dejaComptes.includes(p.userId) ? 'valideur_deja_compte' : null
}
