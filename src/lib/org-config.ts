/**
 * org-config.ts — Configuration PAR organisation avec héritage (multi-organisation, L2).
 *
 * Module pur (sans Prisma) → testé unitairement. Le helper serveur
 * `org-config.server.ts` récupère la chaîne d'organisations (nœud + ancêtres via le
 * chemin matérialisé) et appelle `resolveOrgConfig`.
 *
 * Règle d'héritage (chaîne ordonnée du nœud vers la racine) :
 *  - champ JSON (tableaux/objets)  → la 1ʳᵉ valeur NON VIDE en remontant gagne ;
 *  - booléen (toggle de feature)   → la 1ʳᵉ organisation possédant un row gagne ;
 *  - sinon → valeur par défaut.
 */

import { normalizeSecteursMasques } from '@/lib/secteurs-masques'
import { sanitizeSocleConfig, type SocleConfig } from '@/lib/projet360-socle'
import {
  DEFAULT_TYPES_IMPACTS,
  DEFAULT_REFERENTIELS,
  DEFAULT_STRATEGIES,
  type TypeImpact,
  type ReferentielActif,
  type StrategieTraitement,
} from '@/lib/org-config-defaults'
import { APPETIT_DEFAULT, type AppetitConfig } from '@/lib/appetit'
import { DEFAULT_ACTION_DELAIS_MOIS, cleanActionDelais, type ActionDelaisMois } from '@/lib/risk-action'
import { sanitizeQualificationConfig, EMPTY_QUALIFICATION_CONFIG, type QualificationConfig } from '@/lib/qualification'
import { normalizePatterns, PATTERNS_MAX_MAX } from '@/lib/patterns-archi'
import { resoudreQuatreYeux, estNiveauQuatreYeux, type NiveauQuatreYeux, type ActionQuatreYeux } from '@/lib/quatre-yeux-config'
import { OPTIONS_GOLDEN_DEFAUT, resoudreOptionsGoldenChaine, ligneOptionsGolden, sansOptionsGolden, type OptionsGolden } from '@/lib/options-golden'

/** Entités responsables de mesures par défaut. */
export const DEFAULT_ENTITES = ['DSI', 'Métier', 'Risques', 'RH', 'Juridique']

/** Forme « brute » d'un row OrganizationConfig (telle que stockée). */
export interface RawOrgConfig {
  entitesMesures: unknown
  typesImpacts: unknown
  referentielsActifs: unknown
  referentielsDesactives: unknown
  qualificationQuestionnaire: unknown
  strategiesTraitement: unknown
  exemplesAteliers: unknown
  echellesEcosysteme: unknown
  qualificationActive: boolean
  qualificationObligatoire: boolean
  conformiteActive: boolean
  conformiteNiveau: string
  conformiteSnapshotMode: string
  conformiteSnapshotPeriode: string
  conseilsAteliersActive: boolean
  acceptationRisquesActive: boolean
  gelApresAcceptationActive: boolean
  interdireAutoApprobation: boolean
  /** Obsolète (remplacé par quatreYeuxNiveau), plus lu. */
  doubleValidationActive?: boolean
  quatreYeuxNiveau?: string
  quatreYeuxActions?: unknown
  /**
   * Recette 2026-12-16 E-K5 : colonnes de la ligne recopiées du parent à sa création et jamais réglées ici — ignorées
   * par la résolution (la filiale continue d'hériter). Absent ou vide = toutes les valeurs de la ligne sont propres.
   */
  clesHeritees?: unknown
  validationAnalyseSystematique?: boolean
  petiteStructure?: boolean
  derogationsActive: boolean
  derogationDureeDefautJours: number
  derogationAlerteJours: number
  derogationDureeMaxJours: number
  archivageMissionsAnnees: number
  /** Plafond de patterns d'architecture cochés par analyse (lot A1) : null = hérité, défaut 12. */
  patternsArchiMax?: number | null
  patternsArchiMasques?: unknown
  secteursMasques?: unknown
  risquesProjetDefaut?: unknown
  derogationWorkflow: string
  derogationDoubleRegard: boolean
  derogationSortCatalogue: boolean
  taxonomieRisques: unknown
  registreRisquesActive: boolean
  incidentsActive?: boolean
  controlePermanentActive?: boolean
  auditInterneActive?: boolean
  kriActive?: boolean
  reglementaireActive?: boolean
  secondeLigneActive?: boolean
  auditeurHorsDefinition?: boolean
  /** Module « Maturité » (profils cibles CMMI sur les référentiels), optionnel. */
  profilsOperationnelsActive?: boolean
  projets360Active?: boolean
  homologationsActive?: boolean
  projetSuppressionValidation?: boolean
  recertificationActive?: boolean
  registreIaActive?: boolean
  campagnesRcsaActive?: boolean
  appetenceActive?: boolean
  rapportsGrcActive?: boolean
  ropaSousTraitantActive?: boolean
  strategieActive?: boolean
  strategieCadreFige?: boolean
  adminValideurRisquesActive?: boolean
  soaLectureSeuleActive?: boolean
  plansPrivesSecondeLigneActive?: boolean
  ajustementsAccordPorteurActive?: boolean
  nis2Active?: boolean
  memeValideurDeuxNiveauxActive?: boolean
  mcpActive?: boolean
  echelleMaturite?: unknown
  processusCartographie?: unknown
  incidentsConfig?: unknown
  vocabulaire?: unknown
  champsPersonnalises?: unknown
  auditConfig?: unknown
  rapportsConfig?: unknown
  planificationConfig?: unknown
  relancesConfig?: unknown
  appetitRisque?: unknown
  actionDelaisMois?: unknown
}

/** Configuration effective résolue (héritage appliqué). */
export interface OrgConfigResolved {
  entitesMesures: string[]
  typesImpacts: TypeImpact[]
  referentielsActifs: ReferentielActif[]
  /** Codes de référentiels GRC (BUILTIN + CUSTOM) désactivés pour l'organisation. */
  referentielsDesactives: string[]
  /** Personnalisation du questionnaire de qualification (overrides natifs + questions custom). */
  qualificationQuestionnaire: QualificationConfig
  strategiesTraitement: StrategieTraitement[]
  exemplesAteliers: Record<string, unknown[]>
  echellesEcosysteme: Record<string, unknown>
  qualificationActive: boolean
  qualificationObligatoire: boolean
  conformiteActive: boolean
  conformiteNiveau: string
  conformiteSnapshotMode: string
  conformiteSnapshotPeriode: string
  conseilsAteliersActive: boolean
  acceptationRisquesActive: boolean
  gelApresAcceptationActive: boolean
  interdireAutoApprobation: boolean
  /** DÉRIVÉ (compat menus) : quatre yeux effectif ≠ DESACTIVE. Pour piloter une action : quatreYeuxCouvre (lib/quatre-yeux-config). */
  doubleValidationActive: boolean
  /** Contrôle quatre yeux (D10) : ACTIF (tout le périmètre), LIMITE (actions cochées), DESACTIVE (défaut). */
  quatreYeuxNiveau: NiveauQuatreYeux
  /** Actions couvertes en mode LIMITE (lib/quatre-yeux-config.ACTIONS_QUATRE_YEUX). */
  quatreYeuxActions: ActionQuatreYeux[]
  /** D11 : chaque analyse passe par le RM ou le RSSI, quel que soit le niveau de ses risques (anti-sous-déclaration). */
  validationAnalyseSystematique: boolean
  /** Petite structure : cumul RSSI + gestionnaire des risques + analyste (cf. permissions.exerceRole). */
  petiteStructure: boolean
  derogationsActive: boolean
  derogationDureeDefautJours: number
  derogationAlerteJours: number
  derogationDureeMaxJours: number
  archivageMissionsAnnees: number
  patternsArchiMax: number
  /** Patterns masqués dans les sélecteurs de l'organisation (les données existantes restent lues). */
  patternsArchiMasques: string[]
  /** Secteurs d'activité masqués à la saisie (libellés français canoniques, lib/secteurs-masques). */
  secteursMasques: string[]
  /** Risques présents par défaut dans tout projet 360 (désactivés / ajoutés par l'organisation). */
  risquesProjetDefaut: SocleConfig
  derogationWorkflow: string
  derogationDoubleRegard: boolean
  derogationSortCatalogue: boolean
  taxonomieRisques: unknown[]
  registreRisquesActive: boolean
  incidentsActive: boolean
  controlePermanentActive: boolean
  auditInterneActive: boolean
  kriActive: boolean
  reglementaireActive: boolean
  /** 2ᵉ ligne de défense (séparation des fonctions). true = mode réglementé (défaut). */
  secondeLigneActive: boolean
  /** Ligne unique : l'auditeur est exclu de la définition des dispositifs (indépendance 3ᵉ ligne, n° 64). */
  auditeurHorsDefinition: boolean
  /** Module « Maturité » (profils cibles CMMI, dont NIST CSF 2.0 / NCSC CAF v4.0), désactivé par défaut. */
  profilsOperationnelsActive: boolean
  /** Module « Projets 360 » (onglet Projets, méthode PROJET_360), activé par défaut. */
  projets360Active: boolean
  /** Module « Homologations » (décisions d'homologation de sécurité des SI), désactivé par défaut. */
  homologationsActive: boolean
  /** Projet 360 : suppression d'un risque validée par le RM (le RSSI si risque cyber). */
  projetSuppressionValidation: boolean
  /** Module « Revues d'habilitations » (campagnes de recertification), désactivé par défaut. */
  recertificationActive: boolean
  /** Module « Registre IA » (algorithmes et systèmes d'IA), désactivé par défaut. */
  registreIaActive: boolean
  /** Campagnes d'auto-évaluation des risques et des contrôles (RCSA) — avec le registre des risques ; désactivées par défaut. */
  campagnesRcsaActive: boolean
  /** Appétence au risque (RAS / RAD, instantanés mensuels) — avec le registre, les KRI ou la maturité ; désactivée par défaut. */
  appetenceActive: boolean
  /** Rapports GRC (éditions figées incidents, pertes, contrôle, audit, synthèse) ; désactivés par défaut. */
  rapportsGrcActive: boolean
  /** Politique d'instance FORCE_OFF sur rapportsGrc (posé par getOrgConfig) : même les arrêtés réglementaires sont fermés. */
  rapportsGrcInterdit: boolean
  /** Registre du sous-traitant (RGPD art. 30 §2), quand l'organisation traite pour le compte de clients ; désactivé par défaut. */
  ropaSousTraitantActive: boolean
  /** Stratégie cyber / IT / résilience (axes, objectifs, rattachements) ; activée par défaut. */
  strategieActive: boolean
  /** Cadre d'une stratégie figé après validation (défaut) ; sinon modifiable avec justification historisée. */
  strategieCadreFige: boolean
  /** L'ADMIN de l'organisation compte comme valideur des risques (registre, analyses) en plus du RM et du RSSI ; désactivé par défaut. */
  adminValideurRisquesActive: boolean
  /** SoA (déclaration d'applicabilité) téléchargeable par les rôles en lecture seule (Lecteur, Métier) : option à 3 niveaux, désactivée par défaut. */
  soaLectureSeuleActive: boolean
  /** Plans d'action des analyses privées visibles en lecture seule par la 2e ligne (CONTROLEUR, CONFORMITE, DPO) : option à 3 niveaux, désactivée par défaut. */
  plansPrivesSecondeLigneActive: boolean
  /** Le responsable d'une action doit accepter les ajustements demandés par d'autres : option à 3 niveaux, désactivée par défaut. */
  ajustementsAccordPorteurActive: boolean
  /** Écran « Préparation NIS 2 » (/conformite/nis2) : option à 3 niveaux, activée par défaut ; le lien ne paraît que si NIS 2 peut concerner l'organisation. */
  nis2Active: boolean
  /** Double validation : la même personne peut valider les deux niveaux (organisations d'une seule personne) : option à 3 niveaux, désactivée par défaut. */
  memeValideurDeuxNiveauxActive: boolean
  /** Serveur MCP autorisé pour cette organisation (défaut : non). */
  mcpActive: boolean
  /** Personnalisation de l'échelle CMMI (0–5) ; [] ⇒ libellés par défaut (i18n). Cf. lib/maturity. */
  echelleMaturite: unknown[]
  /** Processus de cartographie personnalisé ({} ⇒ texte par défaut). Cf. lib/processus-carto. */
  processusCartographie: Record<string, unknown>
  incidentsConfig: Record<string, unknown>
  vocabulaire: Record<string, unknown>
  champsPersonnalises: Record<string, unknown>
  auditConfig: Record<string, unknown>
  rapportsConfig: Record<string, unknown>
  /** Options de la donnée golden (D14a–D14f), stockées dans `rapportsConfig.optionsGolden` (lib/options-golden). */
  optionsGolden: OptionsGolden
  /** Programme d'audit et de contrôle : mode par défaut, préparateurs / validateurs, double regard (lib/planification). */
  planificationConfig: Record<string, unknown>
  /** Relances automatiques (questionnaires, préconisations, plans d'action) — cf. lib/relances. */
  relancesConfig: Record<string, unknown>
  appetitRisque: AppetitConfig
  /** Délais (mois) de l'échéance par défaut d'une action selon sa priorité. */
  actionDelaisMois: ActionDelaisMois
}

export const DEFAULT_ORG_CONFIG: OrgConfigResolved = {
  entitesMesures: DEFAULT_ENTITES,
  typesImpacts: DEFAULT_TYPES_IMPACTS,
  referentielsActifs: DEFAULT_REFERENTIELS,
  referentielsDesactives: [],
  qualificationQuestionnaire: EMPTY_QUALIFICATION_CONFIG,
  strategiesTraitement: DEFAULT_STRATEGIES,
  exemplesAteliers: {},
  echellesEcosysteme: {},
  qualificationActive: true,
  qualificationObligatoire: false,
  // Module conformité activé par défaut (résolution des orgs sans valeur explicite).
  conformiteActive: true,
  conformiteNiveau: 'ORGANISATION',
  conformiteSnapshotMode: 'MANUEL',
  conformiteSnapshotPeriode: 'MENSUEL',
  conseilsAteliersActive: true,
  acceptationRisquesActive: false,
  gelApresAcceptationActive: true,
  interdireAutoApprobation: true,
  doubleValidationActive: false,
  quatreYeuxNiveau: 'DESACTIVE',
  quatreYeuxActions: [],
  validationAnalyseSystematique: false,
  petiteStructure: false,
  derogationsActive: false,
  derogationDureeDefautJours: 180,
  derogationAlerteJours: 30,
  derogationDureeMaxJours: 365,
  archivageMissionsAnnees: 5,
  patternsArchiMax: 12,
  patternsArchiMasques: [],
  secteursMasques: [],
  risquesProjetDefaut: { desactives: [], ajoutes: [] },
  derogationWorkflow: 'RSSI',
  derogationDoubleRegard: true,
  derogationSortCatalogue: true,
  taxonomieRisques: [],
  registreRisquesActive: false,
  incidentsActive: false,
  controlePermanentActive: false,
  auditInterneActive: false,
  kriActive: false,
  reglementaireActive: false,
  secondeLigneActive: true,
  auditeurHorsDefinition: false,
  profilsOperationnelsActive: false,
  projets360Active: true,
  homologationsActive: false,
  projetSuppressionValidation: true,
  recertificationActive: false,
  registreIaActive: false,
  campagnesRcsaActive: false,
  appetenceActive: false,
  rapportsGrcActive: false,
  rapportsGrcInterdit: false,
  ropaSousTraitantActive: false,
  strategieActive: true,
  strategieCadreFige: true,
  adminValideurRisquesActive: false,
  soaLectureSeuleActive: false,
  plansPrivesSecondeLigneActive: false,
  ajustementsAccordPorteurActive: false,
  nis2Active: true,
  memeValideurDeuxNiveauxActive: false,
  mcpActive: false,
  echelleMaturite: [],
  processusCartographie: {},
  incidentsConfig: {},
  vocabulaire: {},
  champsPersonnalises: {},
  auditConfig: {},
  rapportsConfig: {},
  optionsGolden: OPTIONS_GOLDEN_DEFAUT,
  planificationConfig: {},
  relancesConfig: {},
  appetitRisque: APPETIT_DEFAULT,
  actionDelaisMois: DEFAULT_ACTION_DELAIS_MOIS,
}

/** Une valeur JSON est « vide » (⇒ hérite) si null/undefined, [] ou {}. */
function isEmptyJson(v: unknown): boolean {
  if (v == null) return true
  if (Array.isArray(v)) return v.length === 0
  if (typeof v === 'object') return Object.keys(v as object).length === 0
  return false
}

type JsonKey = 'secteursMasques' | 'entitesMesures' | 'typesImpacts' | 'referentielsActifs' | 'referentielsDesactives' | 'qualificationQuestionnaire' | 'strategiesTraitement' | 'exemplesAteliers' | 'echellesEcosysteme' | 'taxonomieRisques' | 'appetitRisque' | 'actionDelaisMois' | 'echelleMaturite' | 'processusCartographie' | 'incidentsConfig' | 'vocabulaire' | 'champsPersonnalises' | 'auditConfig' | 'rapportsConfig' | 'planificationConfig' | 'relancesConfig' | 'patternsArchiMasques' | 'risquesProjetDefaut'
export const BOOL_KEYS = ['mcpActive', 'qualificationActive', 'qualificationObligatoire', 'conformiteActive', 'conseilsAteliersActive', 'acceptationRisquesActive', 'gelApresAcceptationActive', 'interdireAutoApprobation', 'validationAnalyseSystematique', 'petiteStructure', 'derogationsActive', 'derogationDoubleRegard', 'derogationSortCatalogue', 'registreRisquesActive', 'incidentsActive', 'controlePermanentActive', 'auditInterneActive', 'kriActive', 'reglementaireActive', 'secondeLigneActive', 'auditeurHorsDefinition', 'profilsOperationnelsActive', 'projets360Active', 'homologationsActive', 'recertificationActive', 'registreIaActive', 'campagnesRcsaActive', 'appetenceActive', 'rapportsGrcActive', 'ropaSousTraitantActive', 'strategieActive', 'strategieCadreFige', 'projetSuppressionValidation', 'adminValideurRisquesActive', 'soaLectureSeuleActive', 'plansPrivesSecondeLigneActive', 'memeValideurDeuxNiveauxActive', 'ajustementsAccordPorteurActive', 'nis2Active'] as const
type BoolKey = (typeof BOOL_KEYS)[number]
export const STR_KEYS = ['conformiteNiveau', 'conformiteSnapshotMode', 'conformiteSnapshotPeriode', 'derogationWorkflow', 'quatreYeuxNiveau'] as const
type StrKey = (typeof STR_KEYS)[number]
export const INT_KEYS = ['derogationDureeDefautJours', 'derogationAlerteJours', 'derogationDureeMaxJours', 'archivageMissionsAnnees', 'patternsArchiMax'] as const
type IntKey = (typeof INT_KEYS)[number]

/**
 * Résout la configuration effective d'une organisation à partir de la chaîne de ses
 * rows ordonnée du NŒUD vers la RACINE (self-first ; `null` = pas de row à ce niveau).
 */
export function resolveOrgConfig(chainSelfFirst: (RawOrgConfig | null)[], defaults: OrgConfigResolved = DEFAULT_ORG_CONFIG): OrgConfigResolved {
  // E-K5 : une valeur recopiée à la création (clé listée dans `clesHeritees`) n'est pas un réglage de cette ligne.
  const propre = (row: RawOrgConfig | null, key: string): row is RawOrgConfig =>
    !!row && !(Array.isArray(row.clesHeritees) && (row.clesHeritees as unknown[]).includes(key))
  const pickJson = <T,>(key: JsonKey, def: T): T => {
    for (const row of chainSelfFirst) {
      if (row && !isEmptyJson(row[key])) return row[key] as T
    }
    return def
  }
  const pickBool = (key: BoolKey, def: boolean): boolean => {
    for (const row of chainSelfFirst) {
      if (propre(row, key) && typeof row[key] === 'boolean') return row[key]
    }
    return def
  }
  const pickStr = (key: StrKey, def: string): string => {
    for (const row of chainSelfFirst) {
      const v = propre(row, key) ? row[key] : undefined
      if (typeof v === 'string' && v) return v
    }
    return def
  }
  const pickInt = (key: IntKey, def: number): number => {
    for (const row of chainSelfFirst) {
      const v = propre(row, key) ? (row as unknown as Record<string, unknown>)[key] : undefined
      if (typeof v === 'number' && Number.isFinite(v)) return v
    }
    return def
  }
  // Quatre yeux : la 1ʳᵉ ligne portant un niveau VALIDE fixe le niveau ET ses actions, telles quelles ([] = aucune) ;
  // les actions ne s'héritent pas seules et un niveau hors liste est ignoré (on remonte au parent).
  const ligneQuatreYeux = chainSelfFirst.find(r => propre(r, 'quatreYeuxNiveau') && estNiveauQuatreYeux(r.quatreYeuxNiveau))
  const quatreYeux = ligneQuatreYeux
    ? resoudreQuatreYeux(ligneQuatreYeux.quatreYeuxNiveau, ligneQuatreYeux.quatreYeuxActions)
    : resoudreQuatreYeux(defaults.quatreYeuxNiveau, defaults.quatreYeuxActions)
  return {
    entitesMesures: pickJson('entitesMesures', defaults.entitesMesures),
    typesImpacts: pickJson('typesImpacts', defaults.typesImpacts),
    referentielsActifs: pickJson('referentielsActifs', defaults.referentielsActifs),
    referentielsDesactives: pickJson('referentielsDesactives', defaults.referentielsDesactives),
    qualificationQuestionnaire: sanitizeQualificationConfig(pickJson('qualificationQuestionnaire', defaults.qualificationQuestionnaire)),
    strategiesTraitement: pickJson('strategiesTraitement', defaults.strategiesTraitement),
    exemplesAteliers: pickJson('exemplesAteliers', defaults.exemplesAteliers),
    echellesEcosysteme: pickJson('echellesEcosysteme', defaults.echellesEcosysteme),
    qualificationActive: pickBool('qualificationActive', defaults.qualificationActive),
    qualificationObligatoire: pickBool('qualificationObligatoire', defaults.qualificationObligatoire),
    conformiteActive: pickBool('conformiteActive', defaults.conformiteActive),
    conformiteNiveau: pickStr('conformiteNiveau', defaults.conformiteNiveau),
    conformiteSnapshotMode: pickStr('conformiteSnapshotMode', defaults.conformiteSnapshotMode),
    conformiteSnapshotPeriode: pickStr('conformiteSnapshotPeriode', defaults.conformiteSnapshotPeriode),
    conseilsAteliersActive: pickBool('conseilsAteliersActive', defaults.conseilsAteliersActive),
    acceptationRisquesActive: pickBool('acceptationRisquesActive', defaults.acceptationRisquesActive),
    gelApresAcceptationActive: pickBool('gelApresAcceptationActive', defaults.gelApresAcceptationActive),
    interdireAutoApprobation: pickBool('interdireAutoApprobation', defaults.interdireAutoApprobation),
    // L'ancienne colonne doubleValidationActive n'est plus lue : le booléen est dérivé du niveau (compat menus).
    doubleValidationActive: quatreYeux.niveau !== 'DESACTIVE',
    quatreYeuxNiveau: quatreYeux.niveau,
    quatreYeuxActions: quatreYeux.actions,
    validationAnalyseSystematique: pickBool('validationAnalyseSystematique', defaults.validationAnalyseSystematique),
    petiteStructure: pickBool('petiteStructure', defaults.petiteStructure),
    derogationsActive: pickBool('derogationsActive', defaults.derogationsActive),
    derogationDureeDefautJours: pickInt('derogationDureeDefautJours', defaults.derogationDureeDefautJours),
    derogationAlerteJours: pickInt('derogationAlerteJours', defaults.derogationAlerteJours),
    derogationDureeMaxJours: pickInt('derogationDureeMaxJours', defaults.derogationDureeMaxJours),
    archivageMissionsAnnees: pickInt('archivageMissionsAnnees', defaults.archivageMissionsAnnees),
    patternsArchiMax: Math.min(PATTERNS_MAX_MAX, Math.max(1, pickInt('patternsArchiMax', defaults.patternsArchiMax))),
    patternsArchiMasques: normalizePatterns(pickJson('patternsArchiMasques', defaults.patternsArchiMasques), { max: PATTERNS_MAX_MAX }),
    secteursMasques: normalizeSecteursMasques(pickJson('secteursMasques', defaults.secteursMasques)),
    risquesProjetDefaut: sanitizeSocleConfig(pickJson('risquesProjetDefaut', defaults.risquesProjetDefaut)),
    derogationWorkflow: pickStr('derogationWorkflow', defaults.derogationWorkflow),
    derogationDoubleRegard: pickBool('derogationDoubleRegard', defaults.derogationDoubleRegard),
    derogationSortCatalogue: pickBool('derogationSortCatalogue', defaults.derogationSortCatalogue),
    taxonomieRisques: pickJson('taxonomieRisques', defaults.taxonomieRisques),
    registreRisquesActive: pickBool('registreRisquesActive', defaults.registreRisquesActive),
    incidentsActive: pickBool('incidentsActive', defaults.incidentsActive),
    controlePermanentActive: pickBool('controlePermanentActive', defaults.controlePermanentActive),
    auditInterneActive: pickBool('auditInterneActive', defaults.auditInterneActive),
    kriActive: pickBool('kriActive', defaults.kriActive),
    reglementaireActive: pickBool('reglementaireActive', defaults.reglementaireActive),
    secondeLigneActive: pickBool('secondeLigneActive', defaults.secondeLigneActive),
    auditeurHorsDefinition: pickBool('auditeurHorsDefinition', defaults.auditeurHorsDefinition),
    profilsOperationnelsActive: pickBool('profilsOperationnelsActive', defaults.profilsOperationnelsActive),
    projets360Active: pickBool('projets360Active', defaults.projets360Active),
    homologationsActive: pickBool('homologationsActive', defaults.homologationsActive),
    projetSuppressionValidation: pickBool('projetSuppressionValidation', defaults.projetSuppressionValidation),
    recertificationActive: pickBool('recertificationActive', defaults.recertificationActive),
    registreIaActive: pickBool('registreIaActive', defaults.registreIaActive),
    campagnesRcsaActive: pickBool('campagnesRcsaActive', defaults.campagnesRcsaActive),
    appetenceActive: pickBool('appetenceActive', defaults.appetenceActive),
    rapportsGrcActive: pickBool('rapportsGrcActive', defaults.rapportsGrcActive),
    // Politique d'instance : connue seulement de getOrgConfig (applyInstancePolicy).
    rapportsGrcInterdit: false,
    ropaSousTraitantActive: pickBool('ropaSousTraitantActive', defaults.ropaSousTraitantActive),
    strategieActive: pickBool('strategieActive', defaults.strategieActive),
    strategieCadreFige: pickBool('strategieCadreFige', defaults.strategieCadreFige),
    adminValideurRisquesActive: pickBool('adminValideurRisquesActive', defaults.adminValideurRisquesActive),
    soaLectureSeuleActive: pickBool('soaLectureSeuleActive', defaults.soaLectureSeuleActive),
    plansPrivesSecondeLigneActive: pickBool('plansPrivesSecondeLigneActive', defaults.plansPrivesSecondeLigneActive),
    ajustementsAccordPorteurActive: pickBool('ajustementsAccordPorteurActive', defaults.ajustementsAccordPorteurActive),
    nis2Active: pickBool('nis2Active', defaults.nis2Active),
    memeValideurDeuxNiveauxActive: pickBool('memeValideurDeuxNiveauxActive', defaults.memeValideurDeuxNiveauxActive),
    mcpActive: pickBool('mcpActive', defaults.mcpActive),
    echelleMaturite: pickJson('echelleMaturite', defaults.echelleMaturite),
    processusCartographie: pickJson('processusCartographie', defaults.processusCartographie),
    incidentsConfig: pickJson('incidentsConfig', defaults.incidentsConfig),
    vocabulaire: pickJson('vocabulaire', defaults.vocabulaire),
    champsPersonnalises: pickJson('champsPersonnalises', defaults.champsPersonnalises),
    auditConfig: pickJson('auditConfig', defaults.auditConfig),
    // Gabarits / planifications / fréquences : la 1ʳᵉ ligne qui en porte gagne ; des options golden seules n'en sont pas.
    rapportsConfig: (() => {
      for (const row of chainSelfFirst) {
        const reste = sansOptionsGolden(row?.rapportsConfig)
        if (row && !isEmptyJson(reste)) return reste
      }
      return defaults.rapportsConfig
    })(),
    // Options golden : héritées option par option (la 1ʳᵉ ligne de la chaîne qui porte l'option gagne).
    optionsGolden: resoudreOptionsGoldenChaine(chainSelfFirst.map(r => ligneOptionsGolden(r?.rapportsConfig)), defaults.optionsGolden),
    planificationConfig: pickJson('planificationConfig', defaults.planificationConfig),
    relancesConfig: pickJson('relancesConfig', defaults.relancesConfig),
    appetitRisque: pickJson('appetitRisque', defaults.appetitRisque),
    actionDelaisMois: cleanActionDelais(pickJson('actionDelaisMois', defaults.actionDelaisMois)),
  }
}

/** Campagnes RCSA disponibles : le registre des risques ET l'interrupteur des campagnes sont actifs. */
export function campagnesRcsaActives(cfg: { registreRisquesActive?: boolean; campagnesRcsaActive?: boolean }): boolean {
  return !!cfg.registreRisquesActive && !!cfg.campagnesRcsaActive
}

/** Appétence (RAS / RAD) disponible : l'interrupteur est actif ET au moins une source l'alimente (registre, KRI, maturité). */
export function appetenceDisponible(m: { actif: boolean; registre: boolean; kri: boolean; maturite: boolean }): boolean {
  return m.actif && (m.registre || m.kri || m.maturite)
}

/**
 * Colonnes recopiées quand une ligne OrganizationConfig est créée pour une organisation qui n'en avait pas : les colonnes
 * non nullables (interrupteurs, choix, nombres) prendraient sinon leur valeur par défaut et figeraient la filiale hors
 * de l'héritage de son groupe. Les champs JSON et nullables (patternsArchiMax…) restent vides : ils continuent d'hériter.
 */
export const COLONNES_COPIEES_A_LA_CREATION = [...BOOL_KEYS, ...STR_KEYS, ...INT_KEYS.filter(k => k !== 'patternsArchiMax')] as const

/** Valeurs héritées à recopier à la création (cf. COLONNES_COPIEES_A_LA_CREATION). */
export function valeursACopierALaCreation(herite: OrgConfigResolved): Record<string, boolean | string | number | string[]> {
  const v: Record<string, boolean | string | number | string[]> = Object.fromEntries(COLONNES_COPIEES_A_LA_CREATION.map(k => [k, (herite as unknown as Record<string, boolean | string | number>)[k]]))
  // Le niveau du quatre yeux est recopié : ses actions aussi, car elles ne s'héritent qu'avec la ligne qui porte le niveau.
  v.quatreYeuxActions = [...herite.quatreYeuxActions]
  return v
}

// ─── Héritage partiel d'une filiale (recette 2026-12-16 E-K5) ───
/** Le niveau et les actions du quatre yeux ne s'héritent qu'ensemble : écrire l'un détache les deux. */
const CLES_QUATRE_YEUX = ['quatreYeuxNiveau', 'quatreYeuxActions'] as const
/** Clés détachées de l'héritage par une écriture `data` (couplage du quatre yeux appliqué). */
function clesEcrites(data: Record<string, unknown>): Set<string> {
  const ecrites = new Set(Object.keys(data))
  if (CLES_QUATRE_YEUX.some(k => ecrites.has(k))) CLES_QUATRE_YEUX.forEach(k => ecrites.add(k))
  return ecrites
}

/** À la création d'une ligne : colonnes recopiées du parent (valeursACopierALaCreation) et non écrites → héritées. */
export function clesHeriteesALaCreation(data: Record<string, unknown>): string[] {
  const ecrites = clesEcrites(data)
  return [...COLONNES_COPIEES_A_LA_CREATION, 'quatreYeuxActions'].filter(k => !ecrites.has(k))
}

/** Après une écriture sur une ligne existante : les clés écrites cessent d'être héritées. */
export function clesHeriteesApresEcriture(actuelles: unknown, data: Record<string, unknown>): string[] {
  const ecrites = clesEcrites(data)
  return (Array.isArray(actuelles) ? actuelles : []).filter((k): k is string => typeof k === 'string' && !ecrites.has(k))
}
