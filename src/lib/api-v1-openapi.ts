// ─── Document OpenAPI de l'API publique v1, généré depuis le registre (lot G4e, PUR) ────────────────
// Spec docs/specs/puits-donnees-golden-reporting.md §7.2-7.3 : les routes GET de liste sont décrites par le registre
// des domaines (lib/mcp/domaines.ts, champ `api`) ; l'enveloppe commune y est en opt-in (`?enveloppe=1`), sans le
// paramètre la réponse historique { data, count } est inchangée. Les opérations d'écriture restent décrites ici.
import type { ApiV1, Domaine, SchemaJson } from '@/lib/mcp/domaines'
import { APP_VERSION } from '@/lib/app-version'

/** Opt-in strict de l'enveloppe commune : `enveloppe=1` ou `enveloppe=true`. */
export function veutEnveloppe(params: URLSearchParams): boolean {
  const v = params.get('enveloppe')
  return v === '1' || v === 'true'
}

/** Entrée du registre dont la route v1 de liste a ce chemin (source du modèle de qualité de l'enveloppe). */
export function domaineDeRouteV1(domaines: readonly Domaine[], chemin: string): Domaine | undefined {
  return domaines.find(d => d.verbe === 'list' && d.api?.chemin === chemin)
}

/** Routes v1 de liste déclarées par le registre (une par domaine qui porte `api`). */
export function routesListeV1(domaines: readonly Domaine[]): ApiV1[] {
  return domaines.flatMap(d => (d.verbe === 'list' && d.api ? [d.api] : []))
}

const ref = (nom: string) => ({ $ref: `#/components/schemas/${nom}` })

const SCHEMA_ENVELOPPE: SchemaJson = {
  type: 'object',
  required: ['data', 'page', 'taille', 'total', 'tronque', 'asOf', 'qualite', 'source'],
  properties: {
    data: { type: 'array', items: {} },
    page: { type: 'integer', minimum: 1 },
    taille: { type: 'integer', minimum: 0, description: 'Nombre d’éléments renvoyés (API v1 : liste complète, sans pagination)' },
    total: { type: 'integer', nullable: true, description: 'null quand la liste est tronquée sans total connu' },
    tronque: { type: 'boolean' },
    asOf: { type: 'string', format: 'date-time' },
    qualite: {
      type: 'object', nullable: true,
      description: 'Répartition par statut qualité sur tout le domaine de l’organisation (null si le domaine n’a pas de statut qualité)',
      properties: { brouillon: { type: 'integer' }, valide: { type: 'integer' }, valide4yeux: { type: 'integer' }, contestees: { type: 'integer' } },
    },
    source: { type: 'object', properties: { organisation: { type: 'string' }, edition: { type: 'string', nullable: true } } },
  },
}

const PARAM_ENVELOPPE = {
  name: 'enveloppe', in: 'query', required: false,
  description: 'Mettre à 1 pour recevoir l’enveloppe commune { data, page, taille, total, tronque, asOf, qualite, source } au lieu de { data, count }.',
  schema: { type: 'string', enum: ['1', 'true'] },
}

function operationListe(r: ApiV1) {
  const element = ref(r.nomElement)
  return {
    summary: r.resume,
    operationId: r.operationId,
    description: 'Scope read. Liste complète de l’organisation de la clé.',
    parameters: [PARAM_ENVELOPPE, ...r.filtres.map(name => ({ name, in: 'query', required: false, schema: { type: 'string' } }))],
    responses: {
      '200': {
        // Schéma historique inchangé (contrat public) ; la forme enveloppée (enveloppe=1) est décrite en extension.
        description: 'Liste',
        content: { 'application/json': { schema: {
          type: 'object',
          properties: { data: { type: 'array', items: element }, count: { type: 'integer' } },
        } } },
        'x-acra-enveloppe': ref('Enveloppe'),
      },
      '401': { description: 'Clé d\'API absente, invalide, révoquée ou expirée' },
      '403': { description: 'Scope insuffisant' },
    },
  }
}

const ECRITURES: Record<string, Record<string, unknown>> = {
  '/controls/{id}/results': {
    post: {
      summary: 'Résultat d’un contrôle automatique',
      operationId: 'pushControlResult',
      description: 'Nécessite le scope write. Le contrôle doit être actif, de mode AUTOMATIQUE et appartenir à l’organisation de la clé. Corps { resultat: CONFORME | ANOMALIE | NON_APPLICABLE, dateRealisation?, constat?, tailleTestee?, anomaliesTrouvees? }. Une anomalie crée l’action liée au risque du contrôle. Un flux interrompu (aucun résultat depuis plus d’une période) est signalé dans /controls (fluxInterrompu).',
      parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string' } }],
      requestBody: { required: true, content: { 'application/json': { schema: { type: 'object', required: ['resultat'], properties: {
        resultat: { type: 'string', enum: ['CONFORME', 'ANOMALIE', 'NON_APPLICABLE'] }, dateRealisation: { type: 'string', format: 'date-time' },
        constat: { type: 'string' }, tailleTestee: { type: 'integer' }, anomaliesTrouvees: { type: 'integer' },
      } } } } },
      responses: { '201': { description: 'Résultat enregistré' }, '400': { description: 'Contrôle non automatique, inactif ou résultat invalide' }, '404': { description: 'Contrôle introuvable' } },
    },
  },
  '/incidents': {
    post: {
      summary: 'Déclarer des incidents en masse', operationId: 'createIncidents',
      description: 'Nécessite le scope write. Corps { incidents: [...] } (500 max), chaque item validé comme une déclaration (intitule requis, dates, montants, typeEvenement…). Les invalides sont remontés par index. Le déclarant est le créateur de la clé.',
      requestBody: { required: true, content: { 'application/json': { schema: { type: 'object', required: ['incidents'], properties: { incidents: { type: 'array', items: { type: 'object' } } } } } } },
      responses: { '200': { description: 'Résultat { crees, erreurs }' }, '400': { description: 'Corps invalide ou clé sans créateur' } },
    },
  },
  '/import': {
    post: {
      summary: 'Import en masse (risques, contrôles)',
      operationId: 'bulkImport',
      description: 'Nécessite le scope write. Corps { risks?: [...], controls?: [...] }. Chaque item est validé ; les invalides sont remontés par index (l\'import continue). Plafond de 500 items par ressource.',
      requestBody: { content: { 'application/json': { schema: { type: 'object', properties: { risks: { type: 'array', items: { type: 'object' } }, controls: { type: 'array', items: { type: 'object' } } } } } } },
      responses: {
        '201': { description: 'Import traité', content: { 'application/json': { schema: { type: 'object', properties: { created: { type: 'object' }, skipped: { type: 'object' }, errors: { type: 'array', items: { type: 'object', properties: { resource: { type: 'string' }, index: { type: 'integer' }, error: { type: 'string' } } } } } } } } },
        '400': { description: 'Aucun item créé (erreurs de validation ou module inactif)' },
        '401': { description: 'Authentification requise' },
        '403': { description: 'Scope write requis' },
      },
    },
  },
}

/**
 * Document OpenAPI 3.0.3 de l'API publique v1. `info.version` = version du contrat d'API (1.0.0) ; la version du
 * paquet ACRA est en `x-acra-version`. Un GET par route de liste du registre, plus les écritures. */
export const VERSION_CONTRAT_V1 = '1.0.0'

export function genererOpenApi(domaines: readonly Domaine[], versionAcra: string = APP_VERSION): Record<string, unknown> {
  const listes = routesListeV1(domaines)
  const paths: Record<string, Record<string, unknown>> = {}
  for (const [chemin, ops] of Object.entries(ECRITURES)) paths[chemin] = { ...ops }
  for (const r of listes) paths[r.chemin] = { get: operationListe(r), ...(paths[r.chemin] ?? {}) }
  const schemas: Record<string, SchemaJson> = { Enveloppe: SCHEMA_ENVELOPPE }
  for (const r of listes) schemas[r.nomElement] = r.element
  return {
    openapi: '3.0.3',
    info: {
      title: 'ACRA — API publique',
      version: VERSION_CONTRAT_V1,
      'x-acra-version': versionAcra,
      description: 'Accès machine en lecture au dispositif de maîtrise des risques (registre, contrôle permanent, incidents), porté par une clé d\'API à portée d\'organisation.',
    },
    servers: [{ url: '/api/v1' }],
    security: [{ apiKey: [] }],
    components: {
      securitySchemes: {
        apiKey: { type: 'http', scheme: 'bearer', bearerFormat: 'acra_<prefix>_<secret>', description: 'En-tête Authorization: Bearer acra_…' },
      },
      schemas,
    },
    paths,
  }
}
