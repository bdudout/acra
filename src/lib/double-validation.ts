// ─── Double validation (quatre yeux), activable par organisation ─────────────────────────────────────────────────────
// Quand le contrôle quatre yeux couvre l'action (lib/quatre-yeux-config.quatreYeuxCouvre), certaines actions ne s'exécutent pas directement : elles deviennent une
// demande qu'une SECONDE personne habilitée approuve (l'action est alors exécutée) ou rejette (motif obligatoire).
//  • ACCEPTATION_RISQUES_ANALYSE : accepter les risques résiduels d'une analyse dont au moins un est hors appétit ;
//  • ACCEPTATION_RISQUE_REGISTRE : passer un risque du registre au statut ACCEPTE alors qu'il est hors appétit ;
//  • SUPPRESSION_CONTRAT_TIC : supprimer un contrat du registre TIC critique ou important (fonction critique ou
//    importante au sens DORA) ;
//  • ABAISSEMENT_CRITICITE_TIC : rendre NON_CRITIQUE un contrat critique ou important (sinon la suppression, ensuite
//    directe, contournerait la demande précédente) ;
//  • VALIDATION_4_YEUX (lot G2b) : validation qualité d'une donnée golden (statut BROUILLON → VALIDE → VALIDE_4_YEUX,
//    cf. lib/qualite-donnee) ; payload { cibleType, etape: 1|2 } — l'étape 2 est ouverte à l'approbation de l'étape 1
//    quand l'objet est dans le périmètre du quatre yeux ;
//  • REVUE_DONNEE (lot G2b) : signalement d'une donnée (drapeau « contestée ») ; approuver = signalement fondé (retour
//    en BROUILLON), rejeter = justification obligatoire (motif de décision).
//  • ACCEPTATION_ECART_CONFORMITE (recette 2026-12-16, C-5) : acceptation du risque d'un écart de conformité ; le
//    traitement (EN_ATTENTE_VALIDATION) devient ACTIVE à l'approbation, REJETE au rejet ou à l'annulation.
// Logique pure et testée (double-validation.test.ts) ; l'exécution est dans double-validation.server.ts.
import { estHorsAppetit, type AppetitConfig } from './appetit'
import { appliquerValidation, estStatutQualite, statutApresModification, type ErreurValidation, type ObjetQualite, type StatutQualite } from './qualite-donnee'

export const TYPES_DEMANDE = ['ACCEPTATION_RISQUES_ANALYSE', 'ACCEPTATION_RISQUE_REGISTRE', 'SUPPRESSION_CONTRAT_TIC', 'ABAISSEMENT_CRITICITE_TIC', 'VALIDATION_4_YEUX', 'REVUE_DONNEE', 'ACCEPTATION_ECART_CONFORMITE'] as const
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

// ─── Donnée golden : VALIDATION_4_YEUX et REVUE_DONNEE (lot G2b) ───
/**
 * Objets portant un statut qualité persistant (colonnes statutQualite, qualiteValideurIds, qualiteValideLe, contestee).
 * ANALYSE (lot G2c-2, D11) : pas de colonne propre — la validation porte au global sur tous les risques de l'analyse.
 */
export const CIBLES_QUALITE = ['INCIDENT', 'CONTRAT_TIC', 'PROCESSUS', 'RISQUE', 'RISK_ITEM', 'ANALYSE'] as const
export type CibleQualite = typeof CIBLES_QUALITE[number]
export const MOTIFS_REVUE = ['INEXACTE', 'OBSOLETE', 'DOUBLON', 'AUTRE'] as const
export type MotifRevue = typeof MOTIFS_REVUE[number]

export function estCibleQualite(x: unknown): x is CibleQualite {
  return typeof x === 'string' && (CIBLES_QUALITE as readonly string[]).includes(x)
}

export type PayloadRevue = { cibleType: CibleQualite; motif: MotifRevue; commentaire?: string }
export type ErreurRevue = 'cible_type_invalide' | 'motif_signalement_invalide' | 'commentaire_trop_long'

/** Contrôle du signalement : cible et motif connus, commentaire facultatif (≤ MAX_MOTIF) ; champs inconnus retirés. */
export function validerPayloadRevue(input: unknown): { ok: true; payload: PayloadRevue } | { ok: false; erreur: ErreurRevue } {
  const o = (input && typeof input === 'object' ? input : {}) as Record<string, unknown>
  if (!estCibleQualite(o.cibleType)) return { ok: false, erreur: 'cible_type_invalide' }
  if (typeof o.motif !== 'string' || !(MOTIFS_REVUE as readonly string[]).includes(o.motif)) return { ok: false, erreur: 'motif_signalement_invalide' }
  if (o.commentaire != null && (typeof o.commentaire !== 'string' || o.commentaire.trim().length > MAX_MOTIF)) return { ok: false, erreur: 'commentaire_trop_long' }
  const commentaire = typeof o.commentaire === 'string' ? o.commentaire.trim() : ''
  return { ok: true, payload: { cibleType: o.cibleType, motif: o.motif as MotifRevue, ...(commentaire ? { commentaire } : {}) } }
}

export type PayloadValidation4Yeux = { cibleType: CibleQualite; etape: 1 | 2 }
/** Lecture du payload d'une demande VALIDATION_4_YEUX (étape 1 par défaut) ; cible inconnue → null. */
export function lirePayload4Yeux(payload: unknown): PayloadValidation4Yeux | null {
  const o = (payload && typeof payload === 'object' ? payload : {}) as Record<string, unknown>
  if (!estCibleQualite(o.cibleType)) return null
  return { cibleType: o.cibleType, etape: o.etape === 2 ? 2 : 1 }
}

export type PatchQualite = { statutQualite?: StatutQualite; qualiteValideurIds?: string[]; qualiteValideLe?: Date | null; contestee?: boolean }

/**
 * Effet d'une décision sur une REVUE_DONNEE : approuvée (signalement fondé) → retour en BROUILLON, valideurs vidés ;
 * rejetée ou annulée → drapeau levé seulement. Le drapeau reste levé si une autre revue est en attente sur la cible.
 */
export function effetRevue(decision: DecisionDemande, autreRevueEnAttente = false): PatchQualite {
  if (decision === 'APPROUVER') return { statutQualite: 'BROUILLON', contestee: autreRevueEnAttente, qualiteValideurIds: [], qualiteValideLe: null }
  return { contestee: autreRevueEnAttente }
}

/**
 * Effet de l'approbation d'une VALIDATION_4_YEUX (s'appuie sur appliquerValidation) : patch de l'objet et, quand l'objet
 * passe VALIDE alors que le quatre yeux est requis, ouverture de l'étape 2. Depuis BROUILLON, les anciens valideurs sont
 * oubliés (une redescente vide la liste). Statut inconnu en base → lu comme BROUILLON.
 */
export function effetValidation4Yeux(p: {
  statut: string; auteurId: string | null; valideurId: string; valideursPrecedents: readonly string[]; quatreYeuxRequis: boolean; maintenant: Date
  /** Arbitrage 1.0.6 : même personne aux deux niveaux (option `memeValideurDeuxNiveauxActive`). */
  memeValideurAutorise?: boolean
}): { patch: Required<Pick<PatchQualite, 'statutQualite' | 'qualiteValideurIds' | 'qualiteValideLe'>>; ouvrirEtape2: boolean } | { erreur: ErreurValidation } {
  const statut: StatutQualite = estStatutQualite(p.statut) ? p.statut : 'BROUILLON'
  const precedents = statut === 'BROUILLON' ? [] : [...p.valideursPrecedents]
  const r = appliquerValidation({ statut, auteurId: p.auteurId, valideurId: p.valideurId, valideursPrecedents: precedents, quatreYeuxRequis: p.quatreYeuxRequis, memeValideurAutorise: p.memeValideurAutorise })
  if ('erreur' in r) return r
  return {
    patch: { statutQualite: r.statut, qualiteValideurIds: [...precedents, p.valideurId], qualiteValideLe: p.maintenant },
    ouvrirEtape2: r.statut === 'VALIDE' && p.quatreYeuxRequis,
  }
}

/**
 * Objet qualité (lib/qualite-donnee) d'une cible, pour exigeQuatreYeux : incident majeur = classé majeur DORA ; risque du
 * registre coté sur sa cotation RÉSIDUELLE (D12). ANALYSE n'a pas d'objet propre (chacun de ses risques est évalué).
 */
export function objetQualitePour(cibleType: Exclude<CibleQualite, 'ANALYSE'>, row: {
  doraClasseMajeurLe?: Date | null; criticiteDora?: string | null; gravite?: number | null; vraisemblance?: number | null
  graviteInherente?: number | null; vraisemblanceInherente?: number | null
  graviteResiduelle?: number | null; vraisemblanceResiduelle?: number | null; reporteRegulateur?: boolean | null
}): ObjetQualite {
  switch (cibleType) {
    case 'INCIDENT': return { type: 'INCIDENT', classeMajeur: row.doraClasseMajeurLe != null }
    case 'CONTRAT_TIC': return { type: 'CONTRAT_TIC' }
    case 'PROCESSUS': return { type: 'PROCESSUS', criticiteDora: row.criticiteDora ?? null }
    case 'RISQUE': return { type: 'RISQUE', gravite: row.gravite ?? null, vraisemblance: row.vraisemblance ?? null, reporteRegulateur: row.reporteRegulateur === true }
    case 'RISK_ITEM': return { type: 'RISQUE', gravite: row.graviteResiduelle ?? null, vraisemblance: row.vraisemblanceResiduelle ?? null, reporteRegulateur: row.reporteRegulateur === true }
  }
}

// ─── Risques d'analyse validés au global (lot G2c-2, D11) ───
/**
 * Cible admise pour une VALIDATION_4_YEUX : un risque d'analyse ne se valide plus isolément, mais avec toute son analyse
 * (cible ANALYSE). Son signalement (REVUE_DONNEE) reste permis.
 */
export function controlerCibleValidation(cibleType: CibleQualite): 'risque_analyse_valide_au_global' | null {
  return cibleType === 'RISQUE' ? 'risque_analyse_valide_au_global' : null
}

export type PatchRisqueAnalyse = { id: string; statutAttendu: string; patch: Required<Pick<PatchQualite, 'statutQualite' | 'qualiteValideurIds' | 'qualiteValideLe'>> }

/**
 * Effet de l'approbation d'une VALIDATION_4_YEUX sur une ANALYSE : effetValidation4Yeux appliqué à chaque risque. Un
 * risque déjà VALIDE_4_YEUX ou déjà validé (`deja_valide`) est ignoré ; l'auteur de l'analyse ou un valideur déjà compté
 * fait échouer toute la validation. Étape 2 ouverte si au moins un risque requis reste VALIDE. Sans risque : rien à faire.
 */
export function effetValidationAnalyse(p: {
  risques: readonly { id: string; statut: string; valideurs: readonly string[]; quatreYeuxRequis: boolean }[]
  auteurId: string | null; valideurId: string; maintenant: Date; memeValideurAutorise?: boolean
}): { patches: PatchRisqueAnalyse[]; ouvrirEtape2: boolean } | { erreur: ErreurValidation } {
  const patches: PatchRisqueAnalyse[] = []
  let ouvrirEtape2 = false
  for (const r of p.risques) {
    if (r.statut === 'VALIDE_4_YEUX') continue
    const e = effetValidation4Yeux({ statut: r.statut, auteurId: p.auteurId, valideurId: p.valideurId, valideursPrecedents: r.valideurs, quatreYeuxRequis: r.quatreYeuxRequis, maintenant: p.maintenant, memeValideurAutorise: p.memeValideurAutorise })
    if ('erreur' in e) {
      if (e.erreur === 'deja_valide') continue
      return { erreur: e.erreur }
    }
    patches.push({ id: r.id, statutAttendu: r.statut, patch: e.patch })
    if (e.ouvrirEtape2) ouvrirEtape2 = true
  }
  return { patches, ouvrirEtape2 }
}

/**
 * Une analyse soumise passe-t-elle par la validation globale RM / RSSI ? Jamais sans risque ni en petite structure (aucun
 * valideur éligible hors propriétaire). Sinon oui si l'option systématique est active (anti-sous-déclaration : même sans
 * risque majeur et même quatre yeux DESACTIVE), ou si le quatre yeux couvre les analyses et qu'un risque y est requis.
 */
export function analyseExigeValidationGlobale(p: { systematique: boolean; couvreAnalyse: boolean; risquesRequis: readonly boolean[]; nbRisques: number; petiteStructure: boolean }): boolean {
  if (p.nbRisques === 0 || p.petiteStructure) return false
  return p.systematique || (p.couvreAnalyse && p.risquesRequis.some(Boolean))
}

/** Statuts d'analyse admettant la validation qualité de ses risques (gel compris, D13) ; sinon ANALYSE_NON_SOUMISE. */
export function analyseValidableQualite(statut: string): boolean {
  return statut === 'SOUMIS' || statut === 'APPROUVE' || statut === 'TERMINE'
}

/**
 * effetValidation4Yeux selon l'étape : une étape 2 devenue non requise entre-temps (deja_valide, ex. périmètre recalculé)
 * se clôt sans rien écrire ; en étape 1, deja_valide reste une erreur.
 */
export function effetValidationEtape(p: Parameters<typeof effetValidation4Yeux>[0] & { etape: 1 | 2 }): ReturnType<typeof effetValidation4Yeux> | { rien: true } {
  const { etape, ...q } = p
  const e = effetValidation4Yeux(q)
  return 'erreur' in e && e.erreur === 'deja_valide' && etape === 2 ? { rien: true } : e
}

/**
 * À la décision d'une revue d'analyse : risques dont le drapeau « contestée » reste posé (une autre revue de l'analyse en
 * attente, ou leur propre revue en attente) et ceux dont il est levé.
 */
export function repartitionContesteeAnalyse(risqueIds: readonly string[], risquesAvecRevue: readonly string[], autreRevueAnalyse: boolean): { maintenus: string[]; leves: string[] } {
  if (autreRevueAnalyse) return { maintenus: [...risqueIds], leves: [] }
  return { maintenus: risqueIds.filter(id => risquesAvecRevue.includes(id)), leves: risqueIds.filter(id => !risquesAvecRevue.includes(id)) }
}

/**
 * Patch à appliquer après modification d'une donnée validée : un champ non neutre la fait redescendre en BROUILLON et
 * vide ses valideurs et sa date de validation ; sinon (ou déjà BROUILLON, ou statut inconnu) aucun patch.
 */
export function patchApresModification(statut: string, champsModifies: readonly string[], neutres?: readonly string[]): PatchQualite {
  if (!estStatutQualite(statut) || statut === 'BROUILLON') return {}
  return statutApresModification(statut, champsModifies, neutres) === 'BROUILLON'
    ? { statutQualite: 'BROUILLON', qualiteValideurIds: [], qualiteValideLe: null } : {}
}

const estDecimal = (v: unknown): v is { toNumber(): number } =>
  typeof v === 'object' && v !== null && typeof (v as { toNumber?: unknown }).toNumber === 'function' && typeof (v as { toFixed?: unknown }).toFixed === 'function'

/** JSON à clés triées (JSONB réordonne les clés : l'ordre ne doit pas compter). */
function jsonStable(v: unknown): string {
  return JSON.stringify(v, (_k, x: unknown) => x && typeof x === 'object' && !Array.isArray(x) && !(x instanceof Date)
    ? Object.fromEntries(Object.keys(x as Record<string, unknown>).sort().map(k => [k, (x as Record<string, unknown>)[k]])) : x)
}

/** Valeur comparable : null/undefined confondus, date → instant, décimal → nombre, tableau/objet → JSON stable. */
function normaliser(v: unknown, dateAttendue: boolean): unknown {
  if (v == null) return null
  if (v instanceof Date) return v.getTime()
  if (dateAttendue && typeof v === 'string') { const t = new Date(v).getTime(); return Number.isNaN(t) ? v : t }
  if (estDecimal(v)) return v.toNumber()
  if (typeof v === 'object') return jsonStable(v)
  return v
}

/**
 * Clés du patch dont la valeur change réellement par rapport à l'état lu `avant`. Les clés à undefined (ignorées par
 * Prisma) ne comptent pas ; une clé inconnue de `avant` compte comme modifiée (prudence : la donnée redescend).
 */
export function champsModifies(avant: Record<string, unknown>, patch: Record<string, unknown>): string[] {
  return Object.keys(patch).filter(k => {
    const apres = patch[k]
    if (apres === undefined) return false
    if (!(k in avant)) return true
    const estDate = avant[k] instanceof Date || apres instanceof Date
    return normaliser(avant[k], estDate) !== normaliser(apres, estDate)
  })
}

/**
 * Patch qualité à fusionner dans les données d'une édition (redescente en BROUILLON si un champ non neutre change).
 * `neutres` : liste propre à l'objet (incident : lib/options-golden.champsNeutresIncident, D14a) ; défaut CHAMPS_NEUTRES.
 */
export function patchQualiteSurEdition(statutActuel: string | null | undefined, avant: Record<string, unknown>, data: Record<string, unknown>, neutres?: readonly string[]): PatchQualite {
  return patchApresModification(statutActuel ?? '', champsModifies(avant, data), neutres)
}

/**
 * PATCH partiel : sous-ensemble des données nettoyées dont la clé figure dans le corps reçu. Un nettoyeur qui remplit
 * des défauts (description null, provenance MANUEL…) n'écrase plus l'existant ni ne fait redescendre la donnée.
 */
export function clesFournies<T extends Record<string, unknown>>(data: T, body: unknown): Partial<T> {
  if (!body || typeof body !== 'object') return {}
  return Object.fromEntries(Object.entries(data).filter(([k]) => k in body)) as Partial<T>
}

/** Erreur `conflit_concurrent` (écriture conditionnée au statut qualité lu, ou demande tranchée entre-temps). */
export function estConflitConcurrent(e: unknown): boolean {
  return typeof e === 'object' && e !== null && (e as { code?: unknown }).code === 'conflit_concurrent'
}

/** Erreur levée quand une écriture conditionnée au statut qualité lu ne touche aucune ligne. */
export function erreurConflitConcurrent(): Error & { code: 'conflit_concurrent' } {
  return Object.assign(new Error('conflit_concurrent'), { code: 'conflit_concurrent' as const })
}

/** Codes d'échec d'exécution exposables au client (traduits dans doubleValidation.erreurs) ; tout autre → erreur_interne. */
export const CODES_ERREUR_EXECUTION = [
  'demande_close', 'cible_introuvable', 'cible_type_invalide', 'conflit_concurrent', 'auteur_exclu', 'valideur_deja_compte', 'deja_valide',
  'ANALYSE_NON_SOUMISE', 'RISQUES_NON_COTES', 'ANALYSE_GELEE', 'type_inconnu', 'execution_impossible', 'risque_analyse_valide_au_global',
  'cible_modifiee',
] as const
/** Statut HTTP d'un échec d'exécution : N1 = N2 refusé (403, arbitrage 1.0.6) ; sinon conflit d'état (409). */
export function statutErreurExecution(code: string): 403 | 409 {
  return code === 'valideur_deja_compte' ? 403 : 409
}
export function codeErreurPublic(code: string | undefined): string {
  return code && (CODES_ERREUR_EXECUTION as readonly string[]).includes(code) ? code : 'erreur_interne'
}
