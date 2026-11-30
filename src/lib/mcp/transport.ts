// ─── Transport HTTP MCP — contrôles PURS (sans DB ni réseau) ──────────────────
// Contrôles appliqués par `app/api/mcp/route.ts` avant tout traitement :
//  - `Origin` : s'il est présent, il doit être celui de l'application (anti-rebinding DNS, spécification MCP) ;
//  - `MCP-Protocol-Version` : s'il est présent, version supportée ;
//  - taille du corps bornée (1 Mo) ;
//  - lots JSON-RPC : plafonnés à 10 messages, refusés quand la version négociée est 2025-06-18 (lots retirés).
// Et le résumé BORNÉ des arguments journalisés (liste blanche d'identifiants et de codes ; jamais de texte libre,
// de recherche ni d'adresse e-mail).

import { MCP_PROTOCOL_VERSIONS } from './protocol'

/** Taille maximale du corps d'une requête MCP (octets). */
export const MCP_MAX_BODY_BYTES = 1_000_000
/** Nombre maximal de messages dans un lot JSON-RPC (versions de protocole qui les admettent). */
export const MCP_MAX_LOT = 10
/** Version du protocole qui a retiré les lots JSON-RPC. */
const VERSION_SANS_LOT = '2025-06-18'

type Refus = { ok: false; status: number; error: string }

/** En-têtes utiles au contrôle de transport (valeurs brutes, `null` si absents). */
export interface EnTetesMcp { origin: string | null; protocolVersion: string | null; contentLength: string | null }

/** Vérifie Origin, version de protocole annoncée et taille annoncée du corps. */
export function verifierTransport(h: EnTetesMcp, appOrigin: string, versions: readonly string[] = MCP_PROTOCOL_VERSIONS): { ok: true } | Refus {
  if (h.origin !== null && h.origin !== appOrigin) return { ok: false, status: 403, error: 'origin_not_allowed' }
  if (h.protocolVersion !== null && !versions.includes(h.protocolVersion)) return { ok: false, status: 400, error: 'unsupported_protocol_version' }
  if (h.contentLength !== null) {
    const n = Number(h.contentLength)
    if (Number.isFinite(n) && n > MCP_MAX_BODY_BYTES) return { ok: false, status: 413, error: 'payload_too_large' }
  }
  return { ok: true }
}

/**
 * Origine de l'application : celle de NEXTAUTH_URL, jamais de l'en-tête Host ni de l'URL de requête (injection d'hôte).
 * Sans NEXTAUTH_URL valide : chaîne vide, donc toute requête qui porte un en-tête Origin est refusée.
 */
export function originApplication(nextAuthUrl: string | undefined): string {
  if (!nextAuthUrl) return ''
  try { return new URL(nextAuthUrl).origin } catch { return '' }
}

/**
 * Lit le corps en flux et s'arrête dès que `max` octets sont dépassés (le flux est annulé, la suite n'est jamais lue) :
 * la limite tient même sans Content-Length ou avec un Content-Length mensonger.
 */
export async function lireCorpsBorne(flux: ReadableStream<Uint8Array> | null, max: number): Promise<{ ok: true; texte: string } | { ok: false }> {
  if (!flux) return { ok: true, texte: '' }
  const lecteur = flux.getReader()
  const morceaux: Uint8Array[] = []
  let total = 0
  for (;;) {
    const { done, value } = await lecteur.read()
    if (done) break
    total += value.byteLength
    if (total > max) { await lecteur.cancel().catch(() => {}); return { ok: false } }
    morceaux.push(value)
  }
  const tout = new Uint8Array(total)
  let pos = 0
  for (const m of morceaux) { tout.set(m, pos); pos += m.byteLength }
  return { ok: true, texte: new TextDecoder().decode(tout) }
}

/** Normalise le corps en liste de messages ; refuse un lot vide, trop long, ou interdit par la version négociée. */
export function verifierLot(body: unknown, protocolVersion: string | null): { ok: true; lot: boolean; messages: unknown[] } | Refus {
  if (!Array.isArray(body)) return { ok: true, lot: false, messages: [body] }
  if (protocolVersion === VERSION_SANS_LOT) return { ok: false, status: 400, error: 'batch_not_supported' }
  if (body.length === 0) return { ok: false, status: 400, error: 'empty_batch' }
  if (body.length > MCP_MAX_LOT) return { ok: false, status: 400, error: 'batch_too_large' }
  return { ok: true, lot: true, messages: body }
}

const MAX_ARGS = 20
const MAX_CLE = 40
/** Valeur « identifiant / code » : un seul mot, sans espace ni @, au plus 80 caractères. */
const JETON = /^[\p{L}\p{N}_.:/-]{1,80}$/u
/**
 * Liste blanche des arguments dont la VALEUR est journalisée : identifiants d'objets et filtres codés (énumérations).
 * Tout autre argument texte (recherche, q, noms, descriptions, porteurs…) n'est journalisé que par sa longueur.
 */
const ARGS_JOURNALISES = new Set([
  'analyseId', 'targetId', 'targetType', 'code', 'referentiel', 'ref', 'methode', 'origine', 'kinds', 'locale', 'profile',
  'statut', 'priorite', 'niveau', 'criticite', 'etat', 'domaine', 'strategie', 'provenance', 'familleTic', 'category',
  'type', 'stage', 'sousSecteur',
])

/**
 * Résumé journalisable des arguments d'un appel d'outil : identifiants, codes, nombres et booléens conservés ; texte
 * libre réduit à sa longueur ; objets et listes réduits à leur taille. Au plus 20 arguments (`_tronque` sinon).
 */
export function resumerArguments(args: unknown): Record<string, unknown> {
  if (typeof args !== 'object' || args === null || Array.isArray(args)) return {}
  const out: Record<string, unknown> = {}
  const entrees = Object.entries(args as Record<string, unknown>)
  for (const [k, v] of entrees.slice(0, MAX_ARGS)) {
    const cle = k.slice(0, MAX_CLE)
    if (typeof v === 'string') out[cle] = ARGS_JOURNALISES.has(k) && JETON.test(v) ? v : { longueur: v.length }
    else if (typeof v === 'number' || typeof v === 'boolean' || v === null) out[cle] = v
    else if (Array.isArray(v)) out[cle] = { elements: v.length }
    else if (typeof v === 'object') out[cle] = { champs: Object.keys(v as object).length }
    else out[cle] = { type: typeof v }
  }
  if (entrees.length > MAX_ARGS) out._tronque = true
  return out
}
