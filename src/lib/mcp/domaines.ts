// ─── Registre unique des domaines MCP (lot G5, PUR) ──────────────────────────
// Spec docs/specs/puits-donnees-golden-reporting.md §7.3 : un registre (nom, objet, filtres, droits, statut qualité)
// génère les descriptions des outils de lecture `list_*` / `get_*`. Les handlers restent dans les fichiers
// `tools-*.server.ts` ; `reponse` désigne où lire la liste, son total et sa troncature dans leur réponse d'origine ; le test mcp-domaines vérifie que chaque outil list_/get_ exposé a son entrée, et inversement.
// `api` décrit la route de liste de l'API publique v1 qui expose le même domaine : le document OpenAPI en est généré
// (lib/api-v1-openapi.ts) ; à terme, le même registre décrira aussi les colonnes des exports tabulaires.

/** Modèle Prisma qui porte `statutQualite` / `contestee` pour le domaine (null : pas de statut qualité). */
import type { ReponseListe } from './enveloppe'

export type ModeleQualite = 'riskItem' | 'incident' | 'arrangementTic'

export interface Domaine {
  /** Nom canonique de l'outil MCP. */
  outil: string
  verbe: 'list' | 'get'
  /** Domaine métier (regroupement). */
  domaine: string
  /** Objet renvoyé. */
  objet: string
  description: string
  /** Arguments de filtre (noms exacts des propriétés du schéma d'entrée). */
  filtres: string[]
  /** Droits de lecture (module requis, rôles). */
  lecture: string
  qualite: ModeleQualite | null
  /** list_ seulement : clés de la réponse d'origine (liste, total, troncature, plafond). */
  reponse?: ReponseListe
  /** Route de liste de l'API publique v1 qui expose ce domaine (absent : pas de route v1). */
  api?: ApiV1
}

/** Schéma JSON simple (sous-ensemble OpenAPI 3.0.3 / JSON Schema). */
export type SchemaJson = { [cle: string]: unknown }

export interface ApiV1 {
  /** Chemin relatif à /api/v1 (ex. `/risks`). */
  chemin: string
  operationId: string
  resume: string
  /** Paramètres de requête acceptés en plus de `enveloppe` (aucun aujourd'hui : liste complète de l'organisation). */
  filtres: string[]
  /** Nom du schéma de composant et schéma d'un élément de `data`. */
  nomElement: string
  element: SchemaJson
}

const d = (outil: string, domaine: string, objet: string, description: string, filtres: string[], lecture: string, qualite: ModeleQualite | null = null): Domaine =>
  ({ outil, verbe: outil.startsWith('get_') ? 'get' : 'list', domaine, objet, description, filtres, lecture, qualite, ...(REPONSES[outil] ? { reponse: REPONSES[outil] } : {}), ...(APIS_V1[outil] ? { api: APIS_V1[outil] } : {}) })

const str = { type: 'string' }
// Schémas au format OpenAPI 3.0.3 (`nullable`), comme le contrat publié de l'API v1.
const strN = { type: 'string', nullable: true }
const intN = { type: 'integer', nullable: true }
const numN = { type: 'number', nullable: true }
const bool = { type: 'boolean' }
const dateN = { type: 'string', nullable: true, format: 'date-time' }
const obj = (properties: Record<string, unknown>): SchemaJson => ({ type: 'object', properties })

/** Routes de liste de l'API publique v1 (src/app/api/v1/<chemin>/route.ts, GET), par outil MCP du même domaine. */
const APIS_V1: Record<string, ApiV1> = {
  list_risques: {
    chemin: '/risks', operationId: 'listRisks', resume: 'Registre de risques', filtres: [], nomElement: 'Risk',
    element: obj({
      id: str, intitule: str, description: strN, categorie: strN, familleRisqueTic: strN, proprietaire: strN, statut: str,
      niveauInherent: intN, niveauResiduel: intN,
      cotation: obj({ graviteInherente: intN, vraisemblanceInherente: intN, graviteResiduelle: intN, vraisemblanceResiduelle: intN }),
      createdAt: { type: 'string', format: 'date-time' },
    }),
  },
  list_controles: {
    chemin: '/controls', operationId: 'listControls', resume: 'Bibliothèque de contrôles', filtres: [], nomElement: 'Control',
    element: obj({
      id: str, intitule: str, niveau: str, periodicite: str, responsable: strN, actif: bool, referentielCode: strN,
      derniereExecution: dateN, prochaineEcheance: { type: 'string', format: 'date-time' }, etatEcheance: strN,
      tauxConformite: intN, efficacite: strN, nbExecutions: { type: 'integer' },
      typeControle: { type: 'string', nullable: true, enum: ['PREVENTIF', 'DETECTIF', 'CORRECTIF'] },
      modeControle: { type: 'string', enum: ['MANUEL', 'AUTOMATIQUE'] }, cle: bool,
      appreciation: { type: 'string', enum: ['EFFICACE', 'A_SURVEILLER', 'DEFAILLANT', 'NON_EVALUE'] }, fluxInterrompu: bool,
    }),
  },
  list_incidents: {
    chemin: '/incidents', operationId: 'listIncidents', resume: 'Incidents & pertes (LDC)', filtres: [], nomElement: 'Incident',
    element: obj({
      id: str, intitule: str, description: strN, statut: str, categorie: strN, entite: strN,
      dateSurvenance: dateN, dateDetection: dateN, montantBrut: numN, recuperations: numN, perteNette: numN,
      createdAt: { type: 'string', format: 'date-time' },
    }),
  },
}

/** Clés des réponses d'origine des outils list_ (les listes paginées lisent d'abord `pagination`). */
const REPONSES: Record<string, ReponseListe> = {
  list_referentiels: { liste: 'referentiels', plafond: { arg: 'limit', defaut: 50, max: 200 } },
  list_exemples_secteur: { liste: 'exemples', total: 'total' },
  list_regimes_notification: { liste: 'regimes' },
  list_incidents_types: { liste: 'types', plafond: { arg: 'limit', defaut: 30, max: 100 } },
  list_champs_dora: { liste: 'fields' },
  list_catalogue: { liste: 'items', plafond: { arg: 'limit', defaut: 30, max: 100 } },
  list_tests_resilience: { liste: 'art25' },
  list_analyses: { liste: 'analyses', plafond: { arg: 'limite', defaut: 30, max: 100 } },
  list_plans_actions: { liste: 'actions' },
  list_risques: { liste: 'risques' },
  list_conformite: { liste: 'suivis', total: 'suivisTotal', tronque: 'suivisTronques' },
  list_controles: { liste: 'controles' },
  list_audits: { liste: 'missions' },
  list_incidents: { liste: 'incidents' },
  list_registre_tic: { liste: 'arrangements' },
  list_resilience: { liste: 'fonctions' },
  list_strategies: { liste: 'strategies', tronque: 'tronque' },
}

const ORG = 'organisation de la clé'

export const DOMAINES: readonly Domaine[] = [
  // ─── Référentiels et connaissance de méthode ───
  d('list_referentiels', 'referentiels', 'referentiel',
    "Référentiels (PSSI, politiques, cadres réglementaires et normes) de l'organisation ; fournir un `code` pour obtenir en plus les exigences détaillées de ce référentiel.",
    ['code', 'limit'], ORG),
  d('get_taxonomie', 'methode', 'taxonomie',
    "Taxonomie EBIOS RM de référence : critères de sécurité (DICT), échelles de gravité et de vraisemblance, catégories de biens supports, stratégies de traitement et méta des 5 ateliers. Vocabulaire de la méthode, utile pour cadrer une proposition.",
    [], 'aucun droit particulier (contenu de méthode)'),
  d('list_exemples_secteur', 'methode', 'exemple-sectoriel',
    "Exemples sectoriels livrés par catégorie EBIOS (valeurs métier, biens supports, événements redoutés, sources de risque, scénarios stratégiques, parties prenantes). Sans `secteur`, liste les familles disponibles.",
    ['secteur', 'sousSecteur', 'sousSecteurs', 'patterns', 'category', 'locale'], 'aucun droit particulier (contenu de méthode)'),
  d('get_posture_risque', 'analyses', 'posture',
    "Synthèse de la posture de risque de l'organisation : analyses par statut, statut des risques résiduels, répartition des risques par palier (initial et résiduel) et plans d'action par statut. Agrégats uniquement.",
    [], ORG),
  d('list_regimes_notification', 'connaissance', 'regime',
    "Régimes de déclaration d'incident livrés (DORA, NIS2, RGPD art. 33, CRA art. 14, SEC 8-K, NYDFS 500.17, HIPAA, US bancaire fédéral, FTC Safeguards…) : base légale, destinataire, déclencheur, délais exacts, canal, sources et phases chiffrées.",
    ['code', 'locale'], 'aucun droit particulier (connaissance réglementaire)'),
  d('list_incidents_types', 'connaissance', 'incident-type',
    "Incidents types (cyber, autres risques et propres à un secteur) : intitulé, catégorie, caractère TIC, données personnelles probables, régimes de notification à examiner et informations à recueillir.",
    ['query', 'sectors', 'locale', 'limit'], 'aucun droit particulier (connaissance)'),
  d('list_champs_dora', 'connaissance', 'champ-dora',
    "Champs de la déclaration d'incident majeur DORA (règlement d'exécution (UE) 2025/302, annexe II) par étape (INITIAL, INTERMEDIATE, FINAL, cumulatives) : numéro, intitulé officiel, format, caractère obligatoire, condition et valeurs admises. `stage` requis.",
    ['stage', 'mandatoryOnly'], 'aucun droit particulier (connaissance réglementaire)'),
  d('list_catalogue', 'connaissance', 'element-catalogue',
    "Catalogue sectoriel ACRA (processus, risques, contrôles-types, KRI, missions d'audit, plans de test de résilience) : suggestions à qualifier par un expert du secteur, jamais des éléments évalués.",
    ['sector', 'patterns', 'kind', 'query', 'locale', 'limit'], 'aucun droit particulier (connaissance)'),
  d('list_tests_resilience', 'connaissance', 'type-test',
    "Programme de tests de résilience opérationnelle numérique DORA : les douze types de tests de l'article 25 § 1 (libellés officiels) et les règles essentielles du test de pénétration fondé sur la menace (TLPT, article 26).",
    ['locale'], 'aucun droit particulier (connaissance réglementaire)'),
  // ─── Analyses et projets ───
  d('list_analyses', 'analyses', 'analyse',
    "Analyses de risques et projets 360 de l'organisation (identifiant, nom, méthode, statut, secteur, sous-secteurs, mise en service), les plus récents d'abord. Donne l'`analyseId` à passer à get_projet, recommend_risks_scenarios et aux outils propose_* / import_submit.",
    ['methode', 'recherche', 'limite'], ORG),
  d('get_projet', 'analyses', 'projet',
    "Contexte complet d'un projet 360 : description, objectifs, secteur, sous-secteurs, patterns d'architecture, mise en service, météo, échelle de cotation, risques (référence R1, R2…, domaine, cotations brut / actuel / résiduel), plans d'action et risques visés. À lire avant de proposer : ne proposez que ce qui manque.",
    ['analyseId'], ORG),
  // ─── Domaines GRC ───
  d('list_plans_actions', 'plans-actions', 'action',
    "Plans d'action unifiés (mesures d'analyse, actions du registre, conformité, contrôles, audits, incidents, résilience, préconisations). Retards d'abord, puis priorité et échéance ; synthèse (taux d'avancement, retards) sur la sélection.",
    ['origine', 'statut', 'priorite', 'enRetard', 'familleTic', 'recherche', 'page', 'taille'], `${ORG}, mêmes droits que la page Plans d'action`),
  d('list_risques', 'registre-risques', 'risque',
    "Registre des risques (risques canoniques, hors analyses) : intitulé, catégorie de taxonomie, famille de risque TIC, provenance, processus, entité, propriétaire, statut, niveaux inhérent et résiduel. Synthèse sur tout le registre.",
    ['familleTic', 'statut', 'niveau', 'provenance', 'recherche', 'page', 'taille'], 'module registre des risques', 'riskItem'),
  d('list_conformite', 'conformite', 'suivi-conformite',
    "Conformité : référentiels activés, puis pour chaque suivi (référentiel × entité) le taux de conformité, la répartition des statuts, la couverture des écarts (plan d'action, dérogation, acceptation) et la liste des écarts.",
    ['referentiel', 'ecartsMax'], 'module conformité et rôle lecteur de la conformité'),
  d('list_controles', 'controle-permanent', 'controle',
    "Contrôle permanent : bibliothèque de contrôles (niveau, responsable, périodicité, dernière réalisation, échéance EN_RETARD / DU / A_VENIR, anomalies), campagnes non archivées et dernières anomalies. La 1re ligne et la lecture seule ne voient que leurs contrôles.",
    ['etat', 'niveau', 'anomaliesSeules', 'recherche', 'page', 'taille'], 'module contrôle permanent, visibilité comme l’écran'),
  d('list_audits', 'audit-interne', 'mission',
    "Audit interne : missions (type, statut, dates, responsable, synthèse des constats) et constats encore ouverts (criticité, source, échéance, responsable), les plus critiques d'abord.",
    ['statut', 'type', 'inclureArchives', 'constatsMax', 'page', 'taille'], 'module audit interne, visibilité comme l’écran'),
  d('list_incidents', 'incidents', 'incident',
    "Registre des incidents : intitulé, statut, catégorie, processus, entité, dates, perte nette, risques associés et, pour DORA, classe de l'incident avec prochaine échéance de déclaration. Sans description libre ni données de déclarant. Synthèse sur tous les incidents.",
    ['statut', 'recherche', 'page', 'taille'], 'module incidents', 'incident'),
  d('list_registre_tic', 'reglementaire', 'arrangement-tic',
    "Registre d'informations DORA (art. 28) : accords contractuels TIC (référence, prestataire, LEI, pays, service, fonction soutenue, criticité, dates, sous-traitance, stratégie de sortie, champs manquants), complétude et synthèse, puis fonctions critiques ou importantes et usages de services TIC. Aucun point d'accès exposé.",
    ['criticite', 'page', 'taille'], 'module réglementaire, rôle de gouvernance ou de lecture du dispositif', 'arrangementTic'),
  d('list_resilience', 'reglementaire', 'fonction-critique',
    "Résilience opérationnelle (DORA) : fonctions critiques ou importantes (RTO, RPO, tolérance d'impact, dernier test, scénarios sévères, écarts, concentration), programme de tests de l'année et risques TIC proposés encore à traiter.",
    ['annee'], 'module réglementaire, rôle de gouvernance ou de lecture du dispositif'),
  d('list_strategies', 'strategie', 'strategie',
    "Stratégies cyber / IT / résilience : type, période, statut, version, références internes et externes, date de validation et nombre d'axes. Archivées exclues par défaut ; 50 au plus (tronque = true si la limite est atteinte).",
    ['statut', 'inclureArchivees'], 'module Stratégie, mêmes droits que l’écran'),
  d('get_strategie', 'strategie', 'strategie',
    "Cadre complet d'une stratégie : axes, objectifs (indicateur, cible, échéance, KRI), rattachements, identifiants internes, écart entre cadre validé et cadre courant, 20 dernières évolutions. Identifiant obtenu avec list_strategies.",
    ['strategieId'], 'module Stratégie, mêmes droits que l’écran'),
]

export function domaineDe(outil: string): Domaine | undefined {
  return DOMAINES.find(x => x.outil === outil)
}

/** Description d'outil générée depuis le registre (français, comme l'existant). */
export function descriptionOutil(x: Domaine): string {
  const filtres = x.filtres.length ? x.filtres.join(', ') : 'aucun'
  const reponse = x.verbe === 'list'
    ? ` Réponse : enveloppe commune { data, page, taille, total, tronque, asOf, qualite, source } (total null et tronque true si la liste est tronquée sans total connu)${x.qualite ? ' ; qualite = répartition par statut qualité (brouillon, validé, validé 4 yeux, contestées) sur tout le domaine de l’organisation, filtres non appliqués' : ''}.`
    : ''
  return `${x.description} Arguments : ${filtres}. Droits : ${x.lecture}. Lecture seule, bornée à l'organisation de la clé.${reponse}`
}
