/**
 * workshop-sanitize.ts — Allowlists de sauvegarde des ateliers EBIOS RM (F006 / CWE-915).
 *
 * La route PUT /api/analyses/[id]/workshop/[num] persiste des entités envoyées par
 * le client. Pour éviter l'assignation de masse (mass assignment) et l'incohérence
 * de durcissement entre ateliers, chaque entité passe par une allowlist EXPLICITE :
 * seuls les champs du schéma Prisma sont retenus, typés et bornés en taille. Tout
 * champ inconnu (champ UI calculé, injection) est silencieusement ignoré — ce qui
 * rend aussi la sauvegarde plus robuste que l'ancien spread `...rest` (qui faisait
 * échouer Prisma au moindre champ hors-schéma).
 *
 * Même esprit que les helpers cleanXxx de src/app/api/import/route.ts.
 */

type Dict = Record<string, unknown>

/** Chaîne bornée ; undefined si la valeur est absente (laisse le défaut Prisma jouer). */
function str(v: unknown, max: number): string | undefined {
  return v != null ? String(v).slice(0, max) : undefined
}
/** Entier ; retombe sur `def` si non numérique (mirroir des helpers d'import). */
function num(v: unknown, def: number): number {
  return Number(v) || def
}
/** Entier optionnel ; undefined si absent (laisse le défaut Prisma jouer). */
function optNum(v: unknown): number | undefined {
  return v != null ? Number(v) : undefined
}
/** Flottant borné à [min,max] ; retombe sur `def` si non numérique. Cotation fine (décimales conservées). */
function numFloat(v: unknown, min: number, max: number, def: number): number {
  const n = Number(v)
  if (!Number.isFinite(n)) return def
  return Math.max(min, Math.min(max, n))
}
/** Booléen explicite ; undefined si absent (laisse le défaut Prisma jouer). */
function optBool(v: unknown): boolean | undefined {
  return typeof v === 'boolean' ? v : undefined
}
/** Valeur JSON (objet/tableau) ; undefined sinon. */
function json(v: unknown): unknown {
  return Array.isArray(v) || (v !== null && typeof v === 'object') ? v : undefined
}

/**
 * Valeur d'énumération Prisma : une valeur inconnue ou absente retombe sur `def` (KO-9, recette 2026-12-16) —
 * une saisie réimportée (#298) ou forgée ne fait plus échouer la sauvegarde en 500.
 */
function enumOu<T extends string>(v: unknown, valeurs: readonly T[], def: T): T {
  return typeof v === 'string' && (valeurs as readonly string[]).includes(v) ? v as T : def
}
const CATEGORIES_SOURCE = ['CYBERCRIMINEL', 'ETAT_NATION', 'CONCURRENT', 'ACTIVISTE', 'EMPLOYE_MALVEILLANT', 'PRESTATAIRE', 'AMATEUR', 'TERRORISTE', 'AUTRE'] as const
const TYPES_PARTIE_PRENANTE = ['FOURNISSEUR', 'CLIENT', 'PARTENAIRE', 'PRESTATAIRE', 'ORGANISME_REGULATION', 'AUTRE'] as const
const TYPES_MESURE = ['PREVENTIVE', 'DETECTIVE', 'CORRECTIVE', 'DISSUASIVE', 'ORGANISATIONNELLE', 'TECHNIQUE'] as const
const STATUTS_MESURE = ['A_FAIRE', 'EN_COURS', 'REALISE', 'REPORTE'] as const

/** Type de mesure (enum TypeMesure) : types des référentiels ramenés (HUMAINE/PHYSIQUE → ORGANISATIONNELLE, TECHNOLOGIQUE → TECHNIQUE), sinon PREVENTIVE. */
export function normaliserTypeMesure(type: unknown): (typeof TYPES_MESURE)[number] {
  if (type === 'HUMAINE' || type === 'PHYSIQUE') return 'ORGANISATIONNELLE'
  if (type === 'TECHNOLOGIQUE') return 'TECHNIQUE'
  return enumOu(type, TYPES_MESURE, 'PREVENTIVE')
}
/** Statut de mesure (enum StatutMesure), A_FAIRE par défaut. */
export function normaliserStatutMesure(statut: unknown): (typeof STATUTS_MESURE)[number] {
  return enumOu(statut, STATUTS_MESURE, 'A_FAIRE')
}

/** Nombre max d'éléments par tableau JSON imbriqué (anti-DoS, audit R03/CWE-400). */
const MAX_JSON_ITEMS = 500

/** Tableau JSON borné en cardinalité ; conserve les éléments tels quels (ids, etc.). */
function jsonCapped(v: unknown, max = MAX_JSON_ITEMS): unknown {
  return Array.isArray(v) ? v.slice(0, max) : json(v)
}

/**
 * Tableau d'objets borné en cardinalité ET réduit aux clés autorisées (audit
 * R03/R04 / CWE-20,400) : élimine les clés arbitraires injectées côté client dans
 * les blobs JSON (l'application ne persiste que le schéma métier attendu).
 */
function jsonObjArray(v: unknown, keys: string[], max = MAX_JSON_ITEMS): unknown {
  if (!Array.isArray(v)) return undefined
  return v.slice(0, max).map(item => {
    if (item === null || typeof item !== 'object') return item
    const src = item as Record<string, unknown>
    const out: Record<string, unknown> = {}
    for (const k of keys) if (k in src) out[k] = src[k]
    return out
  })
}

// ── Atelier 1 : Cadrage ───────────────────────────────────────────────────────

const TAILLES_CADRAGE = ['STANDARD', 'TPE', 'PME', 'ETI_GE']
const CADRAGE_JSON = ['valeursMetier', 'biensSupports', 'evenementsRedoutes', 'referentiels', 'socleSecurite', 'customControles'] as const

/**
 * Allowlist du cadrage (A1) : les champs du schéma seulement (jamais id / analyseId / horodatages). Un champ
 * absent n'est pas renvoyé (sauvegarde partielle sans effacement). Les blobs JSON gardent leurs éléments tels
 * quels (champs métier variés : classification, liens…), bornés en cardinalité.
 */
export function cleanCadrage(c: Dict) {
  const out: Record<string, unknown> = {}
  for (const k of ['perimetre', 'objectifsEtude', 'missions'] as const) {
    const v = str(c[k], 100_000)
    if (v !== undefined) out[k] = v
  }
  if (typeof c.tailleAnalyse === 'string' && TAILLES_CADRAGE.includes(c.tailleAnalyse)) out.tailleAnalyse = c.tailleAnalyse
  for (const k of CADRAGE_JSON) if (Array.isArray(c[k])) out[k] = jsonCapped(c[k])
  return out
}

// ── Atelier 2 : Sources de risque ─────────────────────────────────────────────
export function cleanSourceRisque(s: Dict, analyseId: string) {
  return {
    analyseId,
    nom:             String(s.nom ?? '').slice(0, 255),
    categorie:       enumOu(s.categorie, CATEGORIES_SOURCE, 'AUTRE'), // enum CategorieSource
    description:     str(s.description, 5000),
    motivation:      str(s.motivation, 2000),
    ressources:      str(s.ressources, 2000),
    activite:        str(s.activite, 2000),
    motivationScore: optNum(s.motivationScore),
    ressourcesScore: optNum(s.ressourcesScore),
    activiteScore:   optNum(s.activiteScore),
    pertinence:      num(s.pertinence, 1),
    objectifsVises:  jsonObjArray(s.objectifsVises, ['id', 'nom', 'description', 'priorite', 'pertinenceOV']) as never,
    retenu:          optBool(s.retenu),
    justification:   str(s.justification, 5000),
  }
}

// ── Atelier 3 : Parties prenantes ─────────────────────────────────────────────
// Méthode Club EBIOS : 4 sous-critères flottants (échelles configurables, 1-4 par
// défaut) → exposition = dépendance × pénétration · fiabilité = maturité × confiance.
// Clamp défensif large [1,100] (l'UI borne à l'échelle réelle) pour ne pas tronquer
// une échelle étendue (ex. 1-5, 1-10).
export function cleanPartiePrenante(p: Dict, analyseId: string) {
  const dependance  = numFloat(p.dependance, 1, 100, 2)
  const penetration = numFloat(p.penetration, 1, 100, 2)
  const maturite    = numFloat(p.maturite, 1, 100, 3)
  const confiance   = numFloat(p.confiance, 1, 100, 3)
  const nomCourt = String(p.nomCourt ?? '').trim().slice(0, 12)
  return {
    analyseId,
    nom:         String(p.nom ?? '').slice(0, 255),
    nomCourt:    nomCourt || null, // nom court radar (≤12) ; null ⇒ réf T1…
    type:        enumOu(p.type, TYPES_PARTIE_PRENANTE, 'AUTRE'), // enum TypePartiePrenante
    description: str(p.description, 5000),
    dependance,
    penetration,
    maturite,
    confiance,
    exposition:  dependance * penetration, // 1-N²
    fiabilite:   maturite * confiance,      // 1-N²
    critique:    optBool(p.critique) ?? false, // marquage manuel tiers critique
    // Profondeur d'écosystème (rangs 2/3) — clés stables côté client.
    rang:        Math.max(1, Math.min(3, Math.round(num(p.rang, 1)))),
    cle:         str(p.cle, 40) ?? null,
    parentCle:   str(p.parentCle, 40) ?? null,
    // Identité du tiers (facultative) : conservée à chaque sauvegarde ; l'autorisation est vérifiée par la route (sanitizeTierLinks).
    tierId:      str(p.tierId, 40) || null,
  }
}

// ── Atelier 3 : Scénarios stratégiques ────────────────────────────────────────
export function cleanScenarioStrategique(s: Dict, analyseId: string) {
  return {
    analyseId,
    nom:                 String(s.nom ?? '').slice(0, 255),
    sourceRisqueId:      str(s.sourceRisqueId, 255),
    objectifVise:        str(s.objectifVise, 500),
    description:         str(s.description, 5000),
    evenementRedouteRef: str(s.evenementRedouteRef, 255),
    evenementsRedoutesIds: jsonCapped(s.evenementsRedoutesIds) as never,
    cheminAttaque:       jsonCapped(s.cheminAttaque) as never,
    mesuresEcosysteme:   jsonCapped(s.mesuresEcosysteme) as never,
    vraisemblance:       num(s.vraisemblance, 2),
    gravite:             num(s.gravite, 2),
    niveauRisque:        num(s.niveauRisque, 4),
    retenu:              optBool(s.retenu),
  }
}

// ── Atelier 4 : Scénarios opérationnels ───────────────────────────────────────
export function cleanScenarioOperationnel(s: Dict, analyseId: string) {
  return {
    analyseId,
    nom:                   String(s.nom ?? '').slice(0, 255),
    scenarioStrategiqueId: str(s.scenarioStrategiqueId, 255),
    description:           str(s.description, 5000),
    actionsElementaires:   jsonObjArray(s.actionsElementaires, ['id', 'type', 'nom', 'description', 'bienSupport', 'bienSupportCustom', 'vulnerabilite', 'operateur', 'probabiliteSucces', 'difficulteTechnique']) as never,
    vraisemblance:         num(s.vraisemblance, 2),
    gravite:               num(s.gravite, 2),
  }
}
