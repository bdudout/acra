// ─── Journal d'audit infalsifiable : chaînage par empreintes ─────────────────────────────────────────────────────────
// Chaque entrée scellée porte `hashPrecedent` (empreinte de l'entrée précédente dans l'ordre `seq`) et `hash` =
// HMAC-SHA256(clé, contenu canonique + hashPrecedent) — ou SHA-256 sans clé (AUDIT_CHAIN_KEY absente : la chaîne détecte
// une altération isolée mais un attaquant ayant l'accès en écriture à la base pourrait la recalculer entièrement).
// Toute modification, suppression ou insertion au milieu est détectée et localisée. Logique pure, testée
// (audit-chaine.test.ts) ; scellement et vérification sur la base : audit-chaine.server.ts.
import { createHash, createHmac } from 'node:crypto'

export const GENESE = 'GENESE'
export interface EntreeAudit {
  seq: bigint; createdAt: Date; action: string; userId: string | null; userEmail: string | null; userRole: string | null
  targetId: string | null; targetType: string | null; ip: string | null; details: string | null; organizationId: string | null
}
export type EntreeScellee = EntreeAudit & { hashPrecedent: string | null; hash: string | null }

/** Contenu canonique (ordre et forme figés : toute évolution exigerait une nouvelle version de chaîne). */
function canonique(e: EntreeAudit, precedent: string): string {
  return JSON.stringify(['v1', e.seq.toString(), e.createdAt.toISOString(), e.action, e.userId, e.userEmail, e.userRole, e.targetId, e.targetType, e.ip, e.details, e.organizationId, precedent])
}

/**
 * Empreinte d'une entrée. Le MODE est mémorisé dans la valeur : « k1:<hex> » = HMAC-SHA256 avec la clé ; hexadécimal nu =
 * SHA-256 sans clé. Une installation peut ainsi ajouter AUDIT_CHAIN_KEY en cours de vie : les entrées déjà scellées sans
 * clé restent vérifiables, les suivantes sont scellées avec la clé.
 */
export function empreinte(e: EntreeAudit, precedent: string, cle?: string | null): string {
  const data = canonique(e, precedent)
  return cle ? `k1:${createHmac('sha256', cle).update(data).digest('hex')}` : createHash('sha256').update(data).digest('hex')
}

export type RaisonRupture = 'maillon_manquant' | 'contenu_modifie' | 'mode_degrade' | 'cle_absente' | 'ancre_incoherente'
export type ResultatSegment = { ok: true; verifiees: number; dernierHash: string; sansCle: number } | { ok: false; verifiees: number; rupture: { seq: string; raison: RaisonRupture } }

const avecCle = (h: string | null | undefined) => !!h && h.startsWith('k1:')

/**
 * Vérifie des entrées scellées consécutives (ordre `seq`) à partir de l'empreinte `precedent` ; s'arrête à la 1ʳᵉ rupture.
 * Chaque entrée est vérifiée dans SON mode (avec ou sans clé). Une fois une entrée scellée avec la clé, une entrée
 * suivante sans clé est une rétrogradation (falsification possible par recalcul sans la clé) : `mode_degrade`.
 */
export function verifierSegment(entrees: EntreeScellee[], precedent: string, cle?: string | null): ResultatSegment {
  let prev = precedent
  let n = 0
  let cleVue = avecCle(precedent)
  let sansCle = 0
  for (const e of entrees) {
    const seq = e.seq.toString()
    if (e.hashPrecedent !== prev) return { ok: false, verifiees: n, rupture: { seq, raison: 'maillon_manquant' } }
    const k = avecCle(e.hash)
    if (cleVue && !k) return { ok: false, verifiees: n, rupture: { seq, raison: 'mode_degrade' } }
    if (k && !cle) return { ok: false, verifiees: n, rupture: { seq, raison: 'cle_absente' } }
    if (e.hash !== empreinte(e, prev, k ? cle : null)) return { ok: false, verifiees: n, rupture: { seq, raison: 'contenu_modifie' } }
    if (k) cleVue = true; else sansCle++
    prev = e.hash!; n++
  }
  return { ok: true, verifiees: n, dernierHash: prev, sansCle }
}

/** Ancre d'une purge de rétention (ligne `AuditPurge`) : la vérification de la chaîne repart de la plus haute. */
export interface AncrePurge { jusquaSeq: bigint; dernierHash: string; nb: number }
export type ResultatAncres = { ok: true; ancre: AncrePurge | null } | { ok: false; rupture: { seq: string; raison: RaisonRupture } }

/**
 * Contrôle des ancres de purge (SEC-3, audit 2026-11-28) AVANT de leur faire confiance. Une fausse ancre insérée en base
 * (« purgé jusqu'à N », empreinte recopiée de l'entrée N) masquerait toute altération des entrées ≤ N encore présentes.
 * Une purge légitime supprime TOUTES les entrées ≤ N, donc :
 * - il ne doit rester aucune entrée de numéro ≤ N, scellée ou non (`premiereRestante` = plus petite entrée restante) —
 *   ce contrôle couvre aussi « l'empreinte de l'ancre ≠ celle de l'entrée N encore présente » ;
 * - les ancres, triées par `jusquaSeq` (jamais par `createdAt`, libre pour l'attaquant et sujet au décalage d'horloge entre
 *   instances), sont distinctes et chacune purge entre 1 et (N − N précédent) entrées.
 * Refus : rupture `ancre_incoherente` au numéro N de l'ancre fautive.
 * Limite : un attaquant capable de supprimer aussi les entrées ≤ N (déclencheur levé ou désactivé) fabrique une purge
 * indiscernable ici ; seuls l'archive (empreinte SHA-256) et l'ancre transmise au SIEM permettent alors de le détecter.
 */
export function controlerAncres(ancres: AncrePurge[], premiereRestante: { seq: bigint } | null): ResultatAncres {
  const triees = [...ancres].sort((x, y) => (x.jusquaSeq < y.jusquaSeq ? -1 : x.jusquaSeq > y.jusquaSeq ? 1 : 0))
  const refus = (a: AncrePurge): ResultatAncres => ({ ok: false, rupture: { seq: a.jusquaSeq.toString(), raison: 'ancre_incoherente' } })
  let precedent = BigInt(0)
  for (const a of triees) {
    if (a.jusquaSeq <= precedent || a.nb < 1 || BigInt(a.nb) > a.jusquaSeq - precedent) return refus(a)
    precedent = a.jusquaSeq
  }
  const ancre = triees.at(-1) ?? null
  if (!ancre) return { ok: true, ancre: null }
  if (premiereRestante && premiereRestante.seq <= ancre.jusquaSeq) return refus(ancre)
  return { ok: true, ancre }
}
