// ─── Double validation (quatre yeux), activable par organisation ─────────────────────────────────────────────────────
// Quand `doubleValidationActive` est activé, certaines actions ne s'exécutent pas directement : elles deviennent une
// demande qu'une SECONDE personne habilitée approuve (l'action est alors exécutée) ou rejette (motif obligatoire).
//  • ACCEPTATION_RISQUES_ANALYSE : accepter les risques résiduels d'une analyse dont au moins un est hors appétit ;
//  • ACCEPTATION_RISQUE_REGISTRE : passer un risque du registre au statut ACCEPTE alors qu'il est hors appétit ;
//  • SUPPRESSION_CONTRAT_TIC : supprimer un contrat du registre TIC critique ou important (fonction critique ou
//    importante au sens DORA) ;
//  • ABAISSEMENT_CRITICITE_TIC : rendre NON_CRITIQUE un contrat critique ou important (sinon la suppression, ensuite
//    directe, contournerait la demande précédente).
// Logique pure et testée (double-validation.test.ts) ; l'exécution est dans double-validation.server.ts.
import { estHorsAppetit, type AppetitConfig } from './appetit'

export const TYPES_DEMANDE = ['ACCEPTATION_RISQUES_ANALYSE', 'ACCEPTATION_RISQUE_REGISTRE', 'SUPPRESSION_CONTRAT_TIC', 'ABAISSEMENT_CRITICITE_TIC'] as const
export type TypeDemande = typeof TYPES_DEMANDE[number]
export const STATUTS_DEMANDE = ['EN_ATTENTE', 'APPROUVEE', 'REJETEE', 'ANNULEE'] as const
export type DecisionDemande = 'APPROUVER' | 'REJETER' | 'ANNULER'
export const MAX_MOTIF = 2000

/** Nombre de risques résiduels d'une analyse au-dessus du seuil d'appétit applicable (catégorie, sinon global). */
export function risquesHorsAppetit(risques: { niveauResiduel: number | null; taxonomieCode: string | null }[], appetit: AppetitConfig): number {
  return risques.filter(r => estHorsAppetit({ niveauResiduel: r.niveauResiduel, taxonomieCode: r.taxonomieCode }, appetit)).length
}

/** Risque du registre hors appétit : résiduel = gravité × vraisemblance résiduelles (non coté = non évaluable). */
export function risqueRegistreHorsAppetit(r: { graviteResiduelle: number | null; vraisemblanceResiduelle: number | null; taxonomieCode: string | null }, appetit: AppetitConfig): boolean {
  const niveau = r.graviteResiduelle != null && r.vraisemblanceResiduelle != null ? r.graviteResiduelle * r.vraisemblanceResiduelle : null
  return estHorsAppetit({ niveauResiduel: niveau, taxonomieCode: r.taxonomieCode }, appetit)
}

/** Contrat TIC soumis à double validation pour sa suppression : critique ou important. */
export function contratTicCritique(criticite: string | null | undefined): boolean {
  return criticite === 'CRITIQUE' || criticite === 'IMPORTANTE'
}

export type ErreurDecision = 'demande_close' | 'auto_validation_interdite' | 'droits_insuffisants' | 'annulation_reservee_au_demandeur' | 'motif_requis'
/**
 * Contrôle d'une décision : le demandeur ne décide jamais de sa propre demande (il peut seulement l'annuler) ; approuver ou
 * rejeter exige le droit de l'action (`autorise`, évalué par l'appelant dans l'organisation de la demande) ; rejet motivé.
 */
export function controlerDecision(d: { statut: string; demandeurId: string; valideurId: string; decision: DecisionDemande; autorise: boolean; motif?: string | null }): ErreurDecision | null {
  if (d.statut !== 'EN_ATTENTE') return 'demande_close'
  const estDemandeur = d.demandeurId === d.valideurId
  if (d.decision === 'ANNULER') return estDemandeur ? null : 'annulation_reservee_au_demandeur'
  if (estDemandeur) return 'auto_validation_interdite'
  if (!d.autorise) return 'droits_insuffisants'
  if (d.decision === 'REJETER' && !d.motif?.trim()) return 'motif_requis'
  return null
}

/** Abaissement de criticité soumis à validation : un contrat critique ou important devient non critique. */
export function abaissementCriticiteTic(avant: string | null | undefined, apres: string | null | undefined): boolean {
  return contratTicCritique(avant) && !contratTicCritique(apres)
}

/** Demande visible dans la liste : par son demandeur, par la personne qui l'a tranchée, ou par qui peut la trancher. */
export function demandeVisible(d: { demandeurId: string; valideurId: string | null }, userId: string, peutTrancher: boolean): boolean {
  return d.demandeurId === userId || d.valideurId === userId || peutTrancher
}

/** Champs d'un risque du registre qui décident de l'acceptation (statut et cotation résiduelle). */
export type EtatRegistre = { statut: string; graviteResiduelle: number | null; vraisemblanceResiduelle: number | null; taxonomieCode: string | null }

/** État FINAL d'une modification : chaque champ fourni par le corps (défini, même null) remplace celui de la base. */
export function etatFinalRegistre(base: EtatRegistre, corps: Partial<EtatRegistre>): EtatRegistre {
  const pick = <K extends keyof EtatRegistre>(k: K): EtatRegistre[K] => (corps[k] !== undefined ? corps[k] as EtatRegistre[K] : base[k])
  return { statut: pick('statut'), graviteResiduelle: pick('graviteResiduelle'), vraisemblanceResiduelle: pick('vraisemblanceResiduelle'), taxonomieCode: pick('taxonomieCode') }
}

export type DecisionRegistre = { action: 'appliquer' } | { action: 'demander'; statut: string } | { action: 'refuser'; error: 'cotation_residuelle_requise' }
/**
 * Acceptation d'un risque du registre, évaluée sur l'ÉTAT FINAL (base + corps ; base null = création), option active :
 *  • l'acceptation n'est réexaminée que si elle est nouvelle ou si la cotation résiduelle / catégorie change (un risque
 *    déjà accepté et inchangé reste modifiable directement) ;
 *  • sans cotation résiduelle complète, l'acceptation est refusée (sinon le risque n'est jamais « hors appétit ») ;
 *  • hors appétit → demande ; le statut enregistré est celui d'origine (EVALUE si le risque était déjà accepté ou créé).
 */
export function decisionAcceptationRegistre(base: EtatRegistre | null, final: EtatRegistre, doubleValidationActive: boolean, appetit: AppetitConfig): DecisionRegistre {
  if (!doubleValidationActive || final.statut !== 'ACCEPTE') return { action: 'appliquer' }
  const change = !base || base.statut !== 'ACCEPTE' || base.graviteResiduelle !== final.graviteResiduelle
    || base.vraisemblanceResiduelle !== final.vraisemblanceResiduelle || base.taxonomieCode !== final.taxonomieCode
  if (!change) return { action: 'appliquer' }
  if (final.graviteResiduelle == null || final.vraisemblanceResiduelle == null) return { action: 'refuser', error: 'cotation_residuelle_requise' }
  if (!risqueRegistreHorsAppetit(final, appetit)) return { action: 'appliquer' }
  return { action: 'demander', statut: base && base.statut !== 'ACCEPTE' ? base.statut : 'EVALUE' }
}

/** Cotation résiduelle et catégorie sur lesquelles porte une demande d'acceptation (enregistrées dans son payload). */
export type InstantaneRegistre = Pick<EtatRegistre, 'graviteResiduelle' | 'vraisemblanceResiduelle' | 'taxonomieCode'>
export function instantaneRegistre(e: InstantaneRegistre): InstantaneRegistre {
  return { graviteResiduelle: e.graviteResiduelle, vraisemblanceResiduelle: e.vraisemblanceResiduelle, taxonomieCode: e.taxonomieCode }
}
/**
 * L'état actuel du risque diffère-t-il de celui sur lequel la demande a été émise ? (A demande à 3×4 puis re-cote à 5×5 :
 * B ne doit pas accepter 5×5 sans l'avoir vu.) Une demande sans instantané (antérieure) est considérée modifiée.
 */
export function cibleRegistreModifiee(payload: unknown, actuel: InstantaneRegistre): boolean {
  const p = (payload ?? {}) as Record<string, unknown>
  if (!('graviteResiduelle' in p) || !('vraisemblanceResiduelle' in p) || !('taxonomieCode' in p)) return true
  return p.graviteResiduelle !== actuel.graviteResiduelle || p.vraisemblanceResiduelle !== actuel.vraisemblanceResiduelle
    || (p.taxonomieCode ?? null) !== (actuel.taxonomieCode ?? null)
}

/**
 * Import API d'un risque (option active) : sans cotation résiduelle, l'acceptation est refusée ; hors appétit, elle devient
 * une demande, qui exige un demandeur identifié (clé API sans créateur → refus, sinon personne n'est exclu de l'approbation).
 */
export function erreurImportRegistre(item: { statut: string; graviteResiduelle?: number | null; vraisemblanceResiduelle?: number | null; taxonomieCode?: string | null },
  doubleValidationActive: boolean, appetit: AppetitConfig, demandeurIdentifie: boolean): 'cotation_residuelle_requise' | 'demandeur_requis' | null {
  const d = statutCreationRegistre(item, doubleValidationActive, appetit)
  if (d.erreur) return d.erreur
  return d.demander && !demandeurIdentifie ? 'demandeur_requis' : null
}

/**
 * Création d'un risque du registre directement au statut ACCEPTE (option active) : hors appétit, il est enregistré au
 * statut EVALUE (cotation faite, décision en attente) et une demande de double validation est ouverte ; sans cotation
 * résiduelle, la création est refusée (`erreur`).
 */
export function statutCreationRegistre<T extends { statut: string; graviteResiduelle?: number | null; vraisemblanceResiduelle?: number | null; taxonomieCode?: string | null }>(
  item: T, doubleValidationActive: boolean, appetit: AppetitConfig,
): { item: T; demander: boolean; erreur?: 'cotation_residuelle_requise' } {
  const d = decisionAcceptationRegistre(null, { statut: item.statut, graviteResiduelle: item.graviteResiduelle ?? null, vraisemblanceResiduelle: item.vraisemblanceResiduelle ?? null, taxonomieCode: item.taxonomieCode ?? null }, doubleValidationActive, appetit)
  if (d.action === 'refuser') return { item, demander: false, erreur: d.error }
  if (d.action === 'appliquer') return { item, demander: false }
  return { item: { ...item, statut: d.statut }, demander: true }
}
