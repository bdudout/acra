// ─── Préparation NIS 2 (PUR) ─────────────────────────────────────────────────
// Aide au statut, étapes, taux proportionné et prochaine étape de l'écran /conformite/nis2 (docs/specs/preparation-nis2.md).
// Sources : loi n° 2026-1234 du 23/12/2026, art. 9 à 12 (statut), 14 à 19 (obligations) ; ANSSI, ReCyF v2.5. La suggestion
// de statut est toujours à confirmer : les décrets et arrêtés d'application (types d'entités, exemptions) sont attendus.
// Sans base ni React ; la validation de la saisie est dans nis2-preparation-schema, les lectures dans nis2-preparation.server.
import { conformiteStats, type ConformiteEntry } from './conformite'

export const STATUTS_NIS2 = ['A_DETERMINER', 'NON_CONCERNEE', 'IMPORTANTE', 'ESSENTIELLE'] as const
export type StatutNis2 = (typeof STATUTS_NIS2)[number]

export const TYPES_ENTITE = [
  'ENTREPRISE', 'SANTE_PUBLIC', 'SANTE_PRIVE', 'COLLECTIVITE_GRANDE', 'PETITE_COLLECTIVITE', 'INTERCO_GRANDE', 'COMMUNAUTE_COMMUNES', 'SYNDICAT', 'EPA_LOCAL',
  'CDG_SDIS', 'ETAT', 'ETAT_REGALIEN', 'MISSION_NATIONALE', 'ENSEIGNEMENT_RECHERCHE', 'OIV', 'OSE', 'AUTRE',
] as const
export type TypeEntite = (typeof TYPES_ENTITE)[number]

/** Loi, art. 9, I : secteurs hautement critiques. */
export const SECTEURS_HAUTEMENT_CRITIQUES = ['ENERGIE', 'TRANSPORTS', 'BANQUES', 'MARCHES_FINANCIERS', 'SANTE', 'EAU_POTABLE', 'EAUX_USEES', 'INFRA_NUMERIQUE', 'SERVICES_TIC', 'ESPACE'] as const
/** Loi, art. 9, II : secteurs critiques. */
export const SECTEURS_CRITIQUES = ['POSTAL', 'DECHETS', 'CHIMIE', 'ALIMENTATION', 'FABRICATION', 'SERVICES_NUMERIQUES', 'FACTURATION_ELECTRONIQUE', 'RECHERCHE'] as const
/** Activités soumises à des règles propres, quel que soit le secteur (art. 10, 3° à 6° ; art. 11, 2° et 3° ; bureaux d'enregistrement et agents : art. 14 et 20 à 24). */
export const ACTIVITES_PROPRES = ['TELECOM', 'CONFIANCE_QUALIFIE', 'CONFIANCE', 'NOMS_DOMAINE', 'BUREAU_ENREGISTREMENT'] as const
/** Hors de l'art. 9. Assurance et autres entités financières : DORA est à examiner. */
export const ACTIVITES_HORS_LOI = ['ASSURANCE', 'AUTRE_FINANCE', 'AUCUN'] as const
export const SECTEURS_NIS2 = [...SECTEURS_HAUTEMENT_CRITIQUES, ...SECTEURS_CRITIQUES, ...ACTIVITES_PROPRES, ...ACTIVITES_HORS_LOI] as const
export type SecteurNis2 = (typeof SECTEURS_NIS2)[number]
/** DORA s'applique d'abord (art. 15). */
export const SECTEURS_FINANCE: readonly SecteurNis2[] = ['BANQUES', 'MARCHES_FINANCIERS', 'ASSURANCE', 'AUTRE_FINANCE']

export const EFFECTIFS = ['MOINS_50', 'DE_50_A_249', 'PLUS_250'] as const
export type Effectif = (typeof EFFECTIFS)[number]
/** Chiffre d'affaires ET bilan : pas tous deux > 10 M€ ; tous deux > 10 M€ ; CA > 50 M€ et bilan > 43 M€ ; inconnu. */
export const FINANCES = ['SOUS_10', 'PLUS_10', 'PLUS_50_43', 'INCONNU'] as const
export type Finances = (typeof FINANCES)[number]

export interface ReponsesNis2 { type?: TypeEntite; secteur?: SecteurNis2; effectif?: Effectif; finances?: Finances }
export type QuestionNis2 = keyof ReponsesNis2

export type MotifStatut =
  | 'collectiviteGrande' | 'petiteCollectivite' | 'intercoGrande' | 'communauteCommunes' | 'syndicat' | 'epaLocal' | 'cdgSdis' | 'etat' | 'etatRegalien' | 'missionNationale'
  | 'enseignement' | 'oiv' | 'ose' | 'santeGrande' | 'santeMoyenne' | 'grandeEntreprise' | 'moyenneEntreprise' | 'telecomGrand' | 'telecom'
  | 'confianceQualifie' | 'confiance' | 'nomsDomaine' | 'bureauEnregistrement' | 'sousSeuils' | 'tailleInconnue' | 'horsSecteur' | 'assurance' | 'autreFinance' | 'autre'
/** Ce qui peut encore changer la suggestion. */
export type ReserveStatut = 'decret' | 'arrete' | 'regalien' | 'designation' | 'finances' | 'oivServices' | 'reglesPropres'

export interface SuggestionStatut {
  statut: StatutNis2
  motif: MotifStatut
  /** Article de la loi n° 2026-1234 (« 10, 7° b »). */
  article: string
  reserves: ReserveStatut[]
  /** Entité financière : DORA s'applique d'abord. */
  dora: boolean
}

const dans = <T extends string>(liste: readonly T[], v: string | undefined): v is T => !!v && (liste as readonly string[]).includes(v)
const AVEC_SECTEUR: readonly TypeEntite[] = ['ENTREPRISE', 'SYNDICAT', 'EPA_LOCAL', 'OIV', 'OSE', 'AUTRE']
const avecSecteur = (t: TypeEntite | undefined) => dans(AVEC_SECTEUR, t)
const estSante = (t: TypeEntite | undefined) => t === 'SANTE_PUBLIC' || t === 'SANTE_PRIVE'

/** Régime de taille : seuils des art. 10 et 11 (deux niveaux), télécoms (art. 10, 3°), secteur critique (art. 11 seulement). */
function regimeTaille(r: ReponsesNis2): 'deuxNiveaux' | 'telecom' | 'critique' | null {
  if (estSante(r.type)) return 'deuxNiveaux'
  if (r.type !== 'ENTREPRISE') return null
  if (r.secteur === 'TELECOM') return 'telecom'
  if (dans(SECTEURS_HAUTEMENT_CRITIQUES, r.secteur)) return 'deuxNiveaux'
  return dans(SECTEURS_CRITIQUES, r.secteur) ? 'critique' : null
}

/** Questions à poser, dans l'ordre (quatre au plus) : celles qui peuvent encore changer la suggestion. */
export function questionsUtiles(r: ReponsesNis2): QuestionNis2[] {
  const q: QuestionNis2[] = ['type']
  if (avecSecteur(r.type)) q.push('secteur')
  const regime = regimeTaille(r)
  if (!regime) return q
  q.push('effectif')
  if (r.effectif === 'MOINS_50' || (regime === 'deuxNiveaux' && r.effectif === 'DE_50_A_249')) q.push('finances')
  return q
}

/** Statut suggéré, avec son motif et l'article ; null tant qu'une réponse utile manque. Jamais une décision (R1). */
export function suggererStatut(r: ReponsesNis2): SuggestionStatut | null {
  const dora = avecSecteur(r.type) && dans(SECTEURS_FINANCE, r.secteur)
  const rendre = (statut: StatutNis2, motif: MotifStatut, article: string, ...reserves: ReserveStatut[]): SuggestionStatut => ({ statut, motif, article, reserves, dora })
  switch (r.type) {
    case 'COLLECTIVITE_GRANDE': return rendre('ESSENTIELLE', 'collectiviteGrande', '10, 7° b')
    case 'INTERCO_GRANDE': return rendre('ESSENTIELLE', 'intercoGrande', '10, 7° e')
    case 'COMMUNAUTE_COMMUNES': return rendre('IMPORTANTE', 'communauteCommunes', '11, 4°')
    case 'PETITE_COLLECTIVITE': return rendre('NON_CONCERNEE', 'petiteCollectivite', '10, 7° b et f', 'designation')
    case 'CDG_SDIS': return rendre('ESSENTIELLE', 'cdgSdis', '10, 7° c et d')
    case 'ETAT': return rendre('ESSENTIELLE', 'etat', '10, 7° a', 'regalien', 'arrete')
    // Exclus du statut (art. 10, 7° a) ou non cités (juridictions), mais tenus par les art. 16, 18 et 19.
    case 'ETAT_REGALIEN': return rendre('A_DETERMINER', 'etatRegalien', '10, 7° a, 16, 18 et 19')
    case 'MISSION_NATIONALE': return rendre('ESSENTIELLE', 'missionNationale', '10, 7° i', 'arrete')
    case 'ENSEIGNEMENT_RECHERCHE': return rendre('IMPORTANTE', 'enseignement', '11, 5°', 'arrete')
    // Le secteur ne change pas leur statut ; il dit si DORA s'applique d'abord.
    case 'OIV': return rendre('ESSENTIELLE', 'oiv', '10, 8°', 'oivServices')
    case 'OSE': return rendre('ESSENTIELLE', 'ose', '10, 9°')
  }
  if (questionsUtiles(r).some(q => !r[q])) return null
  const sante = estSante(r.type)
  if (!sante) {
    if (r.secteur === 'BUREAU_ENREGISTREMENT') return rendre('A_DETERMINER', 'bureauEnregistrement', '14 et 20 à 24')
    // Hors de l'art. 9 : pas de désignation possible (art. 12 : « activité relevant d'un secteur »).
    if (r.secteur === 'ASSURANCE') return rendre('NON_CONCERNEE', 'assurance', '9', 'decret')
    if (r.secteur === 'AUTRE_FINANCE') return rendre('NON_CONCERNEE', 'autreFinance', '9', 'decret')
    if (r.secteur === 'AUCUN') return rendre('NON_CONCERNEE', 'horsSecteur', '9', 'decret')
    if (r.type === 'SYNDICAT') return rendre('ESSENTIELLE', 'syndicat', '10, 7° f et g', 'decret')
    if (r.type === 'EPA_LOCAL') return rendre('A_DETERMINER', 'epaLocal', '10, 7° b et e, et 11, 4°', 'decret')
    if (r.type === 'AUTRE') return rendre('A_DETERMINER', 'autre', '10 à 12', 'decret')
    if (r.secteur === 'CONFIANCE_QUALIFIE') return rendre('ESSENTIELLE', 'confianceQualifie', '10, 4°')
    if (r.secteur === 'CONFIANCE') return rendre('IMPORTANTE', 'confiance', '11, 3°')
    if (r.secteur === 'NOMS_DOMAINE') return rendre('ESSENTIELLE', 'nomsDomaine', '10, 5° et 6°')
  }

  const regime = regimeTaille(r)
  const plusDe10 = r.finances === 'PLUS_10' || r.finances === 'PLUS_50_43'
  if (regime === 'telecom') {
    if (r.effectif !== 'MOINS_50' || plusDe10) return rendre('ESSENTIELLE', 'telecomGrand', '10, 3°')
    return rendre('IMPORTANTE', 'telecom', '11, 2°', ...(r.finances === 'INCONNU' ? ['finances' as const] : []))
  }
  const [artEssentielle, artImportante] = r.type === 'SANTE_PUBLIC' ? ['10, 7° h', '11, 7°'] : r.type === 'SANTE_PRIVE' ? ['10, 11°', '11, 8°'] : ['10, 1° et 2°', '11, 1° et 10°']
  // Le secteur seul ne suffit pas : un décret listera les types d'entités (art. 9, III). Les établissements de santé sont visés directement.
  const decret: ReserveStatut[] = sante ? [] : ['decret']
  if (regime === 'deuxNiveaux' && (r.effectif === 'PLUS_250' || r.finances === 'PLUS_50_43')) return rendre('ESSENTIELLE', sante ? 'santeGrande' : 'grandeEntreprise', artEssentielle, ...decret)
  if (r.effectif !== 'MOINS_50' || plusDe10) return rendre('IMPORTANTE', sante ? 'santeMoyenne' : 'moyenneEntreprise', artImportante, ...(regime === 'deuxNiveaux' && r.finances === 'INCONNU' ? ['finances' as const] : []), ...decret)
  // DNS, télécoms et services de confiance relèvent du même secteur, mais sans seuil de taille.
  const propres: ReserveStatut[] = r.secteur === 'INFRA_NUMERIQUE' && !sante ? ['reglesPropres'] : []
  if (r.finances === 'INCONNU') return rendre('A_DETERMINER', 'tailleInconnue', '10 et 11', 'finances', ...propres, ...decret)
  return rendre('NON_CONCERNEE', 'sousSeuils', artImportante, 'designation', ...propres)
}

/** Sans statut NIS 2, mais avec des obligations : bureau d'enregistrement ou agent ; défense, sécurité, répression pénale, diplomatie, juridictions. */
export type HorsStatut = 'BUREAU' | 'REGALIEN'
export function horsStatut(r: ReponsesNis2 | null, statut: StatutNis2): HorsStatut | null {
  if (!r || statut !== 'A_DETERMINER') return null
  if (r.type === 'ETAT_REGALIEN') return 'REGALIEN'
  return suggererStatut(r)?.motif === 'bureauEnregistrement' ? 'BUREAU' : null
}

/** Administrations de la loi (art. 10, 7° ; art. 11, 4°, 6°, 7° et 9°). Ni entreprise, EPIC ou régie, ni santé privée. */
const ADMINISTRATIONS: readonly TypeEntite[] = ['COLLECTIVITE_GRANDE', 'PETITE_COLLECTIVITE', 'INTERCO_GRANDE', 'COMMUNAUTE_COMMUNES', 'SYNDICAT', 'EPA_LOCAL', 'CDG_SDIS', 'ETAT', 'MISSION_NATIONALE', 'SANTE_PUBLIC']

/**
 * ReCyF obligatoire (art. 18, al. 3) : administration essentielle ou importante, même désignée (art. 12) ; défense, sécurité,
 * répression pénale, diplomatie et juridictions sans condition de statut. L'opérateur d'importance vitale (al. 2) peut suivre un
 * référentiel reconnu équivalent, sur ses seuls systèmes d'importance vitale : simple mention à l'écran.
 */
export function recyfObligatoire(r: ReponsesNis2 | null, statut: StatutNis2): boolean {
  if (r?.type === 'ETAT_REGALIEN') return statut !== 'NON_CONCERNEE'
  return dans(ADMINISTRATIONS, r?.type) && (statut === 'IMPORTANTE' || statut === 'ESSENTIELLE')
}

/**
 * Secteurs où figurent des services visés par le règlement d'exécution (UE) 2024/2690, qui remplace pour eux les objectifs du
 * décret et le référentiel (art. 15, al. 2, dérogation aux al. 6 et 7 de l'art. 16). Le texte affiché énumère les services.
 */
const SECTEURS_REGLEMENT_EXECUTION: readonly SecteurNis2[] = ['INFRA_NUMERIQUE', 'SERVICES_TIC', 'SERVICES_NUMERIQUES', 'NOMS_DOMAINE', 'CONFIANCE', 'CONFIANCE_QUALIFIE']
export function reglementExecutionVise(r: ReponsesNis2 | null): boolean {
  return !!r && avecSecteur(r.type) && dans(SECTEURS_REGLEMENT_EXECUTION, r.secteur)
}

/** Entité financière : ses réponses ; tant que le secteur n'est pas répondu, les secteurs de l'organisation (codes du catalogue). */
export function estFinanciere(reponses: ReponsesNis2 | null, secteursOrg: readonly string[]): boolean {
  if (reponses?.type && !avecSecteur(reponses.type)) return false
  if (reponses?.type && reponses.secteur) return dans(SECTEURS_FINANCE, reponses.secteur)
  return secteursOrg.some(c => c === 'FINANCE' || c === 'ASSURANCE')
}

/** Secteurs d'organisation (catalogue) susceptibles d'être visés par l'art. 9 ou les administrations de l'art. 10. */
const SECTEURS_ORG_VISES: readonly string[] = ['PUBLIC', 'FINANCE', 'EDUCATION', 'ENERGIE', 'INDUSTRIE', 'SAAS', 'SANTE', 'TELECOM', 'TRANSPORT', 'POSTAL', 'AGRICOLE', 'PROTECTION_SOCIALE']

/** Lien d'entrée (menu, écran Conformité) : statut NIS 2, secteur visé ou évaluation ReCyF ; jamais si « non concernée » (R7). */
export function lienNis2Pertinent(o: { statut: StatutNis2 | null; secteurs: readonly string[]; evaluationRecyf: boolean; reponses?: ReponsesNis2 | null }): boolean {
  if (o.statut === 'NON_CONCERNEE') return false
  if (o.statut === 'IMPORTANTE' || o.statut === 'ESSENTIELLE') return true
  return o.evaluationRecyf || horsStatut(o.reponses ?? null, o.statut ?? 'A_DETERMINER') !== null || o.secteurs.some(s => SECTEURS_ORG_VISES.includes(s))
}

// ─── Mesures (étape 4) et écarts (étape 6) ───────────────────────────────────

const OBJECTIFS = Array.from({ length: 20 }, (_, i) => `RECYF-OS${i + 1}`)
/** ReCyF v2.5 : objectifs 1 à 15 pour toutes les entités, 16 à 20 pour les entités essentielles seulement. */
const NB_COMMUNS = 15

/** Objectifs ReCyF comptés sur cet écran (R3). L'évaluation enregistrée n'est jamais modifiée. */
export function refsApplicables(statut: StatutNis2): string[] {
  return statut === 'IMPORTANTE' ? OBJECTIFS.slice(0, NB_COMMUNS) : OBJECTIFS
}

export interface MesuresNis2 {
  evalues: number
  total: number
  /** conforme / évalués hors « non applicable », en % (même calcul que l'écran Conformité). */
  taux: number
  /** Objectifs 16 à 20 d'une entité importante, hors du taux. */
  facultatifs: { evalues: number; total: number } | null
}

/** Mesures d'un référentiel : `refs` comptées, tous suivis (organisation, entités) mis en commun. */
export function mesuresPour(suivis: ConformiteEntry[][], refs: readonly string[]): MesuresNis2 {
  const comptees = new Set(refs)
  const s = conformiteStats(suivis.flatMap(e => e.filter(x => comptees.has(x.ref))), refs.length * Math.max(1, suivis.length))
  return { evalues: s.evalues, total: s.total, taux: s.tauxConformite, facultatifs: null }
}

export function mesuresRecyf(suivis: ConformiteEntry[][], statut: StatutNis2): MesuresNis2 {
  const m = mesuresPour(suivis, refsApplicables(statut))
  if (statut !== 'IMPORTANTE') return m
  const f = mesuresPour(suivis, OBJECTIFS.slice(NB_COMMUNS))
  return { ...m, facultatifs: { evalues: f.evalues, total: f.total } }
}

/** Un suivi de conformité et les points couverts par une action ouverte ou une dérogation active, dans ce suivi. */
export interface SuiviEcarts { entries: ConformiteEntry[]; couvertes: ReadonlySet<string> }

/** Écarts (partiel, non conforme) et ceux sans action ni décision. Une étiquette « plan d'action » ou « dérogation » ne suffit pas ; l'acceptation du risque suffit. */
export function ecartsSansAction(suivis: readonly SuiviEcarts[], refs: ReadonlySet<string>): { total: number; sansAction: number } {
  const ecarts = suivis.flatMap(s => s.entries.filter(e => refs.has(e.ref) && (e.statut === 'partiel' || e.statut === 'non_conforme'))
    .map(e => e.traitement === 'acceptation_risque' || s.couvertes.has(e.ref)))
  return { total: ecarts.length, sansAction: ecarts.filter(couvert => !couvert).length }
}

// ─── Étapes ──────────────────────────────────────────────────────────────────

export const ETAPES_NIS2 = ['statut', 'enregistrement', 'direction', 'mesures', 'incidents', 'plan'] as const
export type EtapeId = (typeof ETAPES_NIS2)[number]
/** `dora` : étape renvoyée vers DORA (art. 15 : art. 16, 17 et 19 non applicables), hors avancement. */
export type EtatEtape = 'a_faire' | 'en_cours' | 'fait' | 'dora'
export interface EtapeNis2 { id: EtapeId; etat: EtatEtape }

export interface EntreeEtapes {
  statut: StatutNis2
  financiere: boolean
  horsStatut: HorsStatut | null
  /** ReCyF obligatoire alors qu'un autre référentiel est suivi : l'étape 4 ne peut pas être terminée. */
  recyfImpose: boolean
  preEnregistreLe: string | null
  contactNom: string | null
  contactEmail: string | null
  mesuresApprouveesLe: string | null
  directionFormeeLe: string | null
  contactAnssiVerifieLe: string | null
  /** Dernier exercice : test de résilience réalisé, sinon date saisie. */
  exerciceLe: string | null
  incidentsActive: boolean
  /** Régime de notification NIS 2 actif dans le module Incidents : sans lui, les délais (24 h, 72 h) ne sont pas suivis. */
  delaisNis2Suivis: boolean
  mesures: Pick<MesuresNis2, 'evalues' | 'total'>
  ecarts: { total: number; sansAction: number }
}

const selon = (faits: unknown[]): EtatEtape => {
  const n = faits.filter(Boolean).length
  return n === 0 ? 'a_faire' : n === faits.length ? 'fait' : 'en_cours'
}

/** États des étapes (six, moins sans statut), calculés depuis les données existantes ; vide si l'organisation n'est pas concernée. */
export function calculerEtapes(e: EntreeEtapes): EtapeNis2[] {
  if (e.statut === 'NON_CONCERNEE') return []
  const mesures: EtatEtape = e.mesures.evalues === 0 ? 'a_faire' : e.mesures.evalues >= e.mesures.total ? 'fait' : 'en_cours'
  const etats: Record<EtapeId, EtatEtape> = {
    statut: e.statut === 'A_DETERMINER' && !e.horsStatut ? 'a_faire' : 'fait',
    enregistrement: selon([e.preEnregistreLe, e.contactNom && e.contactEmail]),
    direction: e.financiere ? 'dora' : selon([e.mesuresApprouveesLe, e.directionFormeeLe]),
    mesures: e.financiere ? 'dora' : mesures === 'fait' && e.recyfImpose ? 'en_cours' : mesures,
    incidents: e.financiere ? 'dora' : selon([e.incidentsActive, e.delaisNis2Suivis, e.contactAnssiVerifieLe, e.exerciceLe]),
    plan: mesures === 'a_faire' ? 'a_faire' : mesures === 'fait' && e.ecarts.sansAction === 0 ? 'fait' : 'en_cours',
  }
  // Bureau d'enregistrement : art. 14 seulement ; défense, sécurité, juridictions : pas d'enregistrement (art. 14).
  const ids = e.horsStatut === 'BUREAU' ? ETAPES_NIS2.slice(0, 2) : e.horsStatut === 'REGALIEN' ? ETAPES_NIS2.filter(id => id !== 'enregistrement') : ETAPES_NIS2
  return ids.map(id => ({ id, etat: etats[id] }))
}

/** Première étape non terminée ; null si tout est fait ou renvoyé vers DORA. */
export function prochaineEtape(etapes: readonly EtapeNis2[]): EtapeId | null {
  return etapes.find(x => x.etat === 'a_faire' || x.etat === 'en_cours')?.id ?? null
}

export function avancement(etapes: readonly EtapeNis2[]): { faites: number; total: number } {
  const comptees = etapes.filter(x => x.etat !== 'dora')
  return { faites: comptees.filter(x => x.etat === 'fait').length, total: comptees.length }
}
