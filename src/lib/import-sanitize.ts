/**
 * Assainissement des analyses importées (JSON/CSV) — fonctions PURES et testables.
 *
 * Objectifs de sécurité (#117) :
 *  - **Cap de cardinalité** (`capArr`, `IMPORT_MAX_ITEMS`) : un fichier importé ne
 *    peut pas créer un nombre illimité d'enregistrements (anti-DoS / anti-abus du
 *    stockage). La limite de 2 Mo du payload ne borne PAS le nombre d'items (des
 *    milliers de petits objets tiennent dans 2 Mo).
 *  - **Clamp des cotations** (`clampInt`) : les scores importés (gravité,
 *    vraisemblance, niveau de risque, priorité, efficacité…) sont ramenés dans
 *    leur plage EBIOS valide. Sans cela `Number(x) || def` laisse passer 9999,
 *    -5 ou 42, qui faussent la matrice des risques et les graphiques.
 *
 * Allowlist par modèle : évite aussi le mass-assignment si le schéma évolue.
 */

/** Nombre maximal d'éléments conservés par collection importée. */
export const IMPORT_MAX_ITEMS = 500

/** Tronque un tableau à `max` éléments ; renvoie `[]` si l'entrée n'est pas un tableau. */
export function capArr<T = unknown>(arr: unknown, max: number = IMPORT_MAX_ITEMS): T[] {
  return Array.isArray(arr) ? (arr.slice(0, max) as T[]) : []
}

/**
 * Ramène `v` à un entier dans `[min, max]`. Conserve la sémantique historique
 * `Number(x) || def` : une valeur absente / non numérique / nulle / zéro retombe
 * sur `def` (les échelles EBIOS commencent à 1, donc 0 est invalide). Une valeur
 * fournie mais hors plage (négative ou trop grande) est ramenée dans `[min, max]`.
 * Si `def` est omis, renvoie `undefined` dans ces cas (pour les champs optionnels).
 */
export function clampInt(v: unknown, min: number, max: number, def?: number): number | undefined {
  const n = Number(v)
  if (!Number.isFinite(n) || n === 0) return def
  return Math.max(min, Math.min(max, Math.round(n)))
}

// ─── Cleaners par modèle ────────────────────────────────────────────────────
//
// Recette 2026-12-16 (KO-0) : chaque cleaner produit EXACTEMENT des champs du modèle Prisma
// (test : clés ⊆ `Prisma.<Modèle>ScalarFieldEnum`), sinon `prisma.analyse.create` rejette tout
// l'import (« Unknown argument », 422). Jamais `id`/`analyseId`/horodatages venus du fichier ;
// jamais d'attribut de gouvernance (statut qualité, valideurs…) ni de lien vers un objet d'une
// autre organisation (tiers, entité, règle de qualification) : CWE-915.
// Les liens internes (source → scénario stratégique → opérationnel → risque → mesure) sont
// recâblés par `prepareImportCollections`, qui attribue de nouveaux identifiants.

/* eslint-disable @typescript-eslint/no-explicit-any */

/** Contexte de recâblage : nouvel identifiant de la ligne et résolution des références de l'analyse source. */
export interface ImportRefCtx {
  id?: string
  ref?: (kind: 'source' | 'scenarioStrat' | 'scenarioOp' | 'risque', ancienId: unknown) => string | undefined
}

const txt = (v: unknown, max: number) => (v != null ? String(v).slice(0, max) : undefined)
const json = (v: unknown) => (Array.isArray(v) ? v.slice(0, IMPORT_MAX_ITEMS) : undefined)
const pick = <T extends string>(v: unknown, allowed: readonly T[], def: T): T => (allowed.includes(v as T) ? (v as T) : def)
const withId = (ctx?: ImportRefCtx) => (ctx?.id ? { id: ctx.id } : {})

/** Assainit le cadrage importé (atelier 1) : champs du modèle `Cadrage`, textes tronqués, tableaux cappés. */
export function cleanCadrage(obj: any): any {
  if (!obj) return obj
  return {
    perimetre:          txt(obj.perimetre, 5000),
    // `objectifs` : nom porté par d'anciens fichiers.
    objectifsEtude:     txt(obj.objectifsEtude ?? obj.objectifs, 5000),
    missions:           typeof obj.missions === 'string' ? obj.missions.slice(0, 5000) : undefined,
    tailleAnalyse:      ['STANDARD', 'TPE', 'PME', 'ETI_GE'].includes(obj.tailleAnalyse) ? obj.tailleAnalyse : undefined,
    valeursMetier:      json(obj.valeursMetier),
    biensSupports:      json(obj.biensSupports),
    evenementsRedoutes: json(obj.evenementsRedoutes),
    referentiels:       json(obj.referentiels),
    socleSecurite:      json(obj.socleSecurite),
    customControles:    json(obj.customControles),
  }
}

/** Catégories de source de risque valides (enum Prisma `CategorieSource`). */
const CATEGORIES_SOURCE = [
  'CYBERCRIMINEL', 'ETAT_NATION', 'CONCURRENT', 'ACTIVISTE',
  'EMPLOYE_MALVEILLANT', 'PRESTATAIRE', 'AMATEUR', 'TERRORISTE', 'AUTRE',
] as const
const TYPES_PARTIE_PRENANTE = ['FOURNISSEUR', 'CLIENT', 'PARTENAIRE', 'PRESTATAIRE', 'ORGANISME_REGULATION', 'AUTRE'] as const
const STRATEGIES = ['REDUIRE', 'ACCEPTER', 'TRANSFERER', 'REFUSER', 'SURVEILLER'] as const
const TYPES_MESURE = ['PREVENTIVE', 'DETECTIVE', 'CORRECTIVE', 'DISSUASIVE', 'ORGANISATIONNELLE', 'TECHNIQUE'] as const
const STATUTS_MESURE = ['A_FAIRE', 'EN_COURS', 'REALISE', 'REPORTE'] as const
const CATEGORIES_EBIOS = ['GOUVERNANCE', 'PROTECTION', 'DEFENSE', 'RESILIENCE'] as const

/** Assainit une source de risque importée : allowlist de catégorie (défaut AUTRE), scores clampés 1-4, textes tronqués. */
export function cleanSourceRisque(obj: any, ctx?: ImportRefCtx): any {
  return {
    ...withId(ctx),
    nom:            String(obj.nom        ?? '').slice(0, 255),
    // `categorie` est un enum REQUIS : valider contre l'allowlist et retomber sur
    // AUTRE si absent/inconnu (sinon Prisma rejette tout l'import → 422).
    categorie:      pick(obj.categorie, CATEGORIES_SOURCE, 'AUTRE'),
    pertinence:     clampInt(obj.pertinence, 1, 4, 3),
    retenu:         Boolean(obj.retenu),
    // FM4 : motivation/ressources/activite sont du TEXTE LIBRE (String?) dans le
    // schéma ; les scores associés sont des entiers 1-4 séparés.
    motivation:      txt(obj.motivation, 500),
    ressources:      txt(obj.ressources, 500),
    activite:        txt(obj.activite, 500),
    motivationScore: obj.motivationScore != null ? clampInt(obj.motivationScore, 1, 4, 1) : undefined,
    ressourcesScore: obj.ressourcesScore != null ? clampInt(obj.ressourcesScore, 1, 4, 1) : undefined,
    activiteScore:   obj.activiteScore   != null ? clampInt(obj.activiteScore, 1, 4, 1)   : undefined,
    description:    txt(obj.description, 2000),
    justification:  txt(obj.justification, 2000),
    objectifsVises: capArr(obj.objectifsVises),
  }
}

/** Assainit une partie prenante importée : 4 sous-critères clampés 1-4, exposition/fiabilité recalculées (méthode Club EBIOS). */
export function cleanPartiePrenante(obj: any, ctx?: ImportRefCtx): any {
  // Méthode Club EBIOS : 4 sous-critères 1-4 → exposition = dép×pén · fiabilité = mat×conf.
  const dependance  = clampInt(obj.dependance, 1, 4, 2) as number
  const penetration = clampInt(obj.penetration, 1, 4, 2) as number
  const maturite    = clampInt(obj.maturite, 1, 4, 3) as number
  const confiance   = clampInt(obj.confiance, 1, 4, 3) as number
  return {
    ...withId(ctx),
    nom:         String(obj.nom ?? '').slice(0, 255),
    nomCourt:    txt(obj.nomCourt, 12),
    type:        obj.type == null ? 'FOURNISSEUR' : pick(obj.type, TYPES_PARTIE_PRENANTE, 'AUTRE'),
    rang:        clampInt(obj.rang, 1, 3, 1),
    // Clés stables côté client (relient une PP connexe à sa parente, internes à l'analyse).
    cle:         txt(obj.cle, 100),
    parentCle:   txt(obj.parentCle, 100),
    critique:    obj.critique === true,
    dependance, penetration, maturite, confiance,
    exposition:  dependance * penetration,
    fiabilite:   maturite * confiance,
    description: txt(obj.description, 2000),
    // `tierId` (tiers d'une organisation) n'est jamais repris d'un fichier.
  }
}

/** Assainit un scénario stratégique importé (atelier 3) : cotations clampées, textes tronqués, JSON cappés. */
export function cleanScenarioStrat(obj: any, ctx?: ImportRefCtx): any {
  return {
    ...withId(ctx),
    nom:                   String(obj.nom ?? '').slice(0, 255),
    sourceRisqueId:        ctx?.ref?.('source', obj.sourceRisqueId),
    vraisemblance:         clampInt(obj.vraisemblance, 1, 4, 2),
    gravite:               clampInt(obj.gravite, 1, 4, 2),
    niveauRisque:          clampInt(obj.niveauRisque, 1, 16, 4),
    retenu:                Boolean(obj.retenu),
    description:           txt(obj.description, 2000),
    objectifVise:          txt(obj.objectifVise, 500),
    evenementRedouteRef:   txt(obj.evenementRedouteRef, 255),
    evenementsRedoutesIds: json(obj.evenementsRedoutesIds),
    cheminAttaque:         json(obj.cheminAttaque),
    mesuresEcosysteme:     capArr(obj.mesuresEcosysteme),
  }
}

/** Assainit un scénario opérationnel importé (atelier 4) : cotations clampées, actions élémentaires cappées. */
export function cleanScenarioOp(obj: any, ctx?: ImportRefCtx): any {
  return {
    ...withId(ctx),
    nom:                   String(obj.nom ?? '').slice(0, 255),
    scenarioStrategiqueId: ctx?.ref?.('scenarioStrat', obj.scenarioStrategiqueId),
    vraisemblance:         clampInt(obj.vraisemblance, 1, 4, 2),
    gravite:               clampInt(obj.gravite, 1, 4, 2),
    description:           txt(obj.description, 2000),
    // `cheminsAttaque` : nom porté par d'anciens fichiers ; le modèle n'a que `actionsElementaires`.
    actionsElementaires:   json(obj.actionsElementaires ?? obj.cheminsAttaque),
  }
}

/** Assainit un risque importé (atelier 5) : cotations clampées dans leur plage EBIOS, stratégie valide, textes tronqués. */
export function cleanRisque(obj: any, ctx?: ImportRefCtx): any {
  const g = (v: unknown) => (v != null ? clampInt(v, 1, 4) : undefined)
  const n = (v: unknown) => (v != null ? clampInt(v, 1, 16) : undefined)
  return {
    ...withId(ctx),
    nom:                       String(obj.nom ?? '').slice(0, 255),
    scenarioOpId:              ctx?.ref?.('scenarioOp', obj.scenarioOpId),
    gravite:                   clampInt(obj.gravite, 1, 4, 2),
    vraisemblance:             clampInt(obj.vraisemblance, 1, 4, 2),
    niveauRisque:              clampInt(obj.niveauRisque, 1, 16, 4),
    strategie:                 pick(obj.strategie, STRATEGIES, 'REDUIRE'),
    description:               txt(obj.description, 2000),
    taxonomieCode:             txt(obj.taxonomieCode, 100),
    evenementRedouteRef:       txt(obj.evenementRedouteRef, 255),
    vulnerabilitesResiduelles: json(obj.vulnerabilitesResiduelles),
    vulnerabilites:            json(obj.vulnerabilites),
    facteursAggravants:        json(obj.facteursAggravants),
    graviteActuelle:           g(obj.graviteActuelle),
    vraisemblanceActuelle:     g(obj.vraisemblanceActuelle),
    niveauActuel:              n(obj.niveauActuel),
    graviteResiduelle:         g(obj.graviteResiduelle),
    vraisemblanceResiduelle:   g(obj.vraisemblanceResiduelle),
    niveauResiduel:            obj.niveauResiduel != null ? clampInt(obj.niveauResiduel, 1, 16, 1) : undefined,
    justificationResiduelle:   txt(obj.justificationResiduelle, 5000),
    proprietaire:              txt(obj.proprietaire, 200),
    domaine:                   txt(obj.domaine, 50),
    // Non repris : statut qualité / valideurs (donnée golden à revalider), signalement régulateur,
    // règle de qualification, risque et analyse d'origine, demande de suppression.
  }
}

/** Date valide ou `undefined` (une date illisible ferait échouer tout l'import). */
function dateOuRien(v: unknown): Date | undefined {
  if (v == null || v === '') return undefined
  const d = new Date(v as string)
  return Number.isNaN(d.getTime()) ? undefined : d
}

/** Assainit une mesure de traitement importée : priorité/efficacité clampées, enums valides, échéance lisible. */
export function cleanMesure(obj: any, ctx?: ImportRefCtx): any {
  return {
    ...withId(ctx),
    nom:            String(obj.nom ?? '').slice(0, 255),
    risqueId:       ctx?.ref?.('risque', obj.risqueId),
    description:    txt(obj.description, 2000),
    type:           pick(obj.type, TYPES_MESURE, 'PREVENTIVE'),
    priorite:       clampInt(obj.priorite, 1, 4, 2),
    statut:         pick(obj.statut, STATUTS_MESURE, 'A_FAIRE'),
    responsable:    txt(obj.responsable, 200),
    entite:         obj.entite != null && String(obj.entite).trim() ? String(obj.entite).trim().slice(0, 100) : undefined,
    echeance:       dateOuRien(obj.echeance),
    cout:           txt(obj.cout, 100),
    efficacite:     obj.efficacite != null ? clampInt(obj.efficacite, 1, 4, 1) : undefined,
    categorieEbios: pick(obj.categorieEbios, CATEGORIES_EBIOS, 'PROTECTION'),
    // `entiteId` (référentiel d'entités d'une organisation) n'est jamais repris d'un fichier.
  }
}

// ─── Préparation des collections (identifiants neufs + liens recâblés) ─────

export interface ImportCollections {
  sourcesRisque: any[]
  partiesPrenantes: any[]
  scenariosStrategiques: any[]
  scenariosOperationnels: any[]
  risques: any[]
  mesures: any[]
}

/**
 * Assainit les collections d'une analyse importée et leur attribue de NOUVEAUX identifiants (`genId`),
 * en recâblant les liens internes vers les lignes recréées. Une référence inconnue (autre analyse,
 * identifiant forgé) est abandonnée : aucune ligne importée ne pointe hors de la nouvelle analyse.
 */
export function prepareImportCollections(src: any, genId: () => string): ImportCollections {
  const maps = { source: new Map<string, string>(), scenarioStrat: new Map<string, string>(), scenarioOp: new Map<string, string>(), risque: new Map<string, string>() }
  const ref: ImportRefCtx['ref'] = (kind, ancien) => (typeof ancien === 'string' ? maps[kind].get(ancien) : undefined)
  const prep = (arr: unknown, kind: keyof typeof maps | null, clean: (o: any, c: ImportRefCtx) => any) =>
    capArr<any>(arr).filter(o => o && typeof o === 'object').map(o => {
      const id = genId()
      if (kind && typeof o.id === 'string') maps[kind].set(o.id, id)
      return clean(o, { id, ref })
    })
  // Ordre : une collection n'est préparée qu'après celles qu'elle référence.
  const sourcesRisque          = prep(src?.sourcesRisque, 'source', cleanSourceRisque)
  const partiesPrenantes       = prep(src?.partiesPrenantes, null, cleanPartiePrenante)
  const scenariosStrategiques  = prep(src?.scenariosStrategiques, 'scenarioStrat', cleanScenarioStrat)
  const scenariosOperationnels = prep(src?.scenariosOperationnels, 'scenarioOp', cleanScenarioOp)
  const risques                = prep(src?.risques, 'risque', cleanRisque)
  const mesures                = prep(src?.mesures, null, cleanMesure)
  return { sourcesRisque, partiesPrenantes, scenariosStrategiques, scenariosOperationnels, risques, mesures }
}
