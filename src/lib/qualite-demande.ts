// ─── Donnée golden : demande de validation et badge agrégé (lot G2c-3) ───
// Logique pure des routes /api/qualite/* et du composant QualiteDonnee (tests : qualite-demande.test.ts).
import { analyseValidableQualite, controlerCibleValidation, estCibleQualite, type CibleQualite } from './double-validation'
import { estStatutQualite, type StatutQualite } from './qualite-donnee'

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
