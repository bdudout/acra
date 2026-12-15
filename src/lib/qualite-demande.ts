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
 * risques (registre, analyse) → RM ou RSSI. Les exclusions de personne (demandeur, auteur) sont à part.
 */
export function roleValideurQualite(cibleType: CibleQualite, role: string, secondeLigneActive: boolean): boolean {
  const r = role as UserRole
  switch (cibleType) {
    case 'INCIDENT': return peutQualifierIncident(r, secondeLigneActive)
    case 'CONTRAT_TIC': return peutGererRegistreTic(r)
    case 'PROCESSUS': return isAdminRole(r)
    case 'RISK_ITEM': case 'RISQUE': case 'ANALYSE': return peutValiderQualiteRisques(r)
  }
}

export type AppartenanceOrg = { userId: string; role: string; scope: string; path: string }
/**
 * Rôle effectif de chaque membre dans l'organisation de chemin `path` (même règle que getEffectiveRoleForOrg) :
 * appartenance directe, sinon appartenance SUBTREE d'un ancêtre.
 */
export function membresEffectifs(path: string, appartenances: readonly AppartenanceOrg[]): { userId: string; role: string }[] {
  const out = new Map<string, string>()
  for (const a of appartenances) if (a.path === path) out.set(a.userId, a.role)
  for (const a of appartenances) {
    if (!out.has(a.userId) && a.scope === 'SUBTREE' && a.path !== path && isInSubtree(path, a.path)) out.set(a.userId, a.role)
  }
  return [...out].map(([userId, role]) => ({ userId, role }))
}

/** Existe-t-il, parmi les membres, une personne habilitée à trancher, distincte du demandeur et de l'auteur ? */
export function valideurEligibleExiste(p: {
  cibleType: CibleQualite; membres: readonly { userId: string; role: string }[]; demandeurId: string; auteurId?: string | null; secondeLigneActive: boolean
}): boolean {
  return p.membres.some(m => m.userId !== p.demandeurId && m.userId !== p.auteurId && roleValideurQualite(p.cibleType, m.role, p.secondeLigneActive))
}

export type BlocageDemandeValidation = 'quatre_yeux_inactif' | 'aucun_valideur'
/** Motif de masquage de « Demander la validation » (null = demande possible). */
export function blocageDemandeValidation(p: { couvert: boolean; valideurEligible: boolean }): BlocageDemandeValidation | null {
  if (!p.couvert) return 'quatre_yeux_inactif'
  return p.valideurEligible ? null : 'aucun_valideur'
}

/** Nombre d'étapes d'une demande VALIDATION_4_YEUX : 2 dès l'étape 2, ou si le quatre yeux couvre l'objet ; 1 sinon. */
export function etapesValidationQualite(p: { etape: 1 | 2; couvert: boolean }): 1 | 2 {
  return p.etape === 2 || p.couvert ? 2 : 1
}
