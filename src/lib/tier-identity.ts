// ─── Identité canonique d'un tiers : validation, rapprochement proposé, couverture (PUR) ──────────────────────────────────
// Un `Tier` représente UNE personne morale du groupe. Le rapprochement n'est jamais décidé par le code : un LEI identique est un
// candidat FORT, un nom ou un alias identique (forme juridique ignorée) un candidat FAIBLE à revoir ; un nom seul ne prouve rien.

import { normalizeTierName } from './tiers'

export interface TierLite { id: string; nom: string; lei: string | null; pays?: string | null; aliases: string[] }
export type CandidateReason = 'LEI' | 'NAME' | 'ALIAS'
export interface TierCandidate { tierId: string; reason: CandidateReason; strength: 'STRONG' | 'WEAK' }
export type TierCoverage = 'CYBER_ONLY' | 'TIC_ONLY' | 'CYBER_AND_TIC' | 'UNUSED'

export const MAX_TIER_NAME = 200
/** Second mot du verrou PostgreSQL pris, par groupe, avant toute création de tiers (à l'unité ou par import). */
export const TIER_WRITE_LOCK = 'tier-import'
const LEGAL_FORMS = new Set([
  'sa', 'sas', 'sasu', 'sarl', 'eurl', 'snc', 'sca', 'scs', 'inc', 'ltd', 'limited', 'llc', 'gmbh', 'kg', 'corp', 'ag', 'spa', 'srl', 'sl',
  'bv', 'nv', 'plc', 'se',
])

/** LEI normalisé : 20 caractères alphanumériques en majuscules ; `null` sinon. */
export function normalizeLei(value: unknown): string | null {
  const v = String(value ?? '').replace(/\s+/g, '').toUpperCase()
  return /^[A-Z0-9]{20}$/.test(v) ? v : null
}

/**
 * Nom comparable : accents, casse, ponctuation et forme juridique ignorés (« Société Générale SA » = « societe generale »).
 * Les sigles à points ou espacés sont recollés avant (« S.A.S. », « s. a. s. », « S.à r.l. » → sas, sarl ; « I.B.M. » → ibm).
 * La forme juridique n'est retirée qu'en tête ou en fin de nom, jamais au milieu ni si le nom s'y réduit (« SA » reste « sa »).
 */
export function comparableTierName(nom: string): string {
  const tokens = normalizeTierName(nom).replace(/[^a-z0-9]+/g, ' ').split(' ').filter(Boolean)
  const mots: string[] = []
  let sigle = ''
  for (const t of tokens) {
    if (/^[a-z]$/.test(t)) { sigle += t; continue }
    if (sigle) { mots.push(sigle); sigle = '' }
    mots.push(t)
  }
  if (sigle) mots.push(sigle)
  let debut = 0, fin = mots.length
  while (fin - debut > 1 && LEGAL_FORMS.has(mots[fin - 1])) fin--
  while (fin - debut > 1 && LEGAL_FORMS.has(mots[debut])) debut++
  return mots.slice(debut, fin).join(' ')
}

/** Candidats de rapprochement parmi `tiers` : fort (LEI) d'abord, puis faibles (nom, alias). Un LEI différent écarte le nom. */
export function findTierCandidates(input: { nom: string; lei?: string | null }, tiers: TierLite[]): TierCandidate[] {
  const lei = normalizeLei(input.lei)
  const name = comparableTierName(input.nom)
  const out: TierCandidate[] = []
  for (const tier of tiers) {
    const tierLei = normalizeLei(tier.lei)
    if (lei && tierLei && lei === tierLei) { out.push({ tierId: tier.id, reason: 'LEI', strength: 'STRONG' }); continue }
    if (lei && tierLei && lei !== tierLei) continue // deux identifiants différents : deux personnes morales
    if (!name) continue
    if (comparableTierName(tier.nom) === name) out.push({ tierId: tier.id, reason: 'NAME', strength: 'WEAK' })
    else if (tier.aliases.some(alias => comparableTierName(alias) === name)) out.push({ tierId: tier.id, reason: 'ALIAS', strength: 'WEAK' })
  }
  return out.sort((a, b) => (a.strength === b.strength ? 0 : a.strength === 'STRONG' ? -1 : 1))
}

/** `findTierCandidates` pour de nombreuses recherches sur la même liste : mêmes résultats, noms normalisés une seule fois. */
export function indexTierCandidates(tiers: TierLite[]): (input: { nom: string; lei?: string | null }) => TierCandidate[] {
  const parCle = new Map<string, Set<number>>()
  const ajouter = (cle: string, i: number) => { const s = parCle.get(cle); if (s) s.add(i); else parCle.set(cle, new Set([i])) }
  tiers.forEach((t, i) => {
    const lei = normalizeLei(t.lei)
    if (lei) ajouter(`lei:${lei}`, i)
    for (const n of [t.nom, ...t.aliases]) { const c = comparableTierName(n); if (c) ajouter(`nom:${c}`, i) }
  })
  return input => {
    const trouves = [...(parCle.get(`lei:${normalizeLei(input.lei)}`) ?? []), ...(parCle.get(`nom:${comparableTierName(input.nom)}`) ?? [])]
    return trouves.length ? findTierCandidates(input, [...new Set(trouves)].sort((a, b) => a - b).map(i => tiers[i])) : []
  }
}

export function classifyTierCoverage(use: { cyber: boolean; tic: boolean }): TierCoverage {
  return use.cyber && use.tic ? 'CYBER_AND_TIC' : use.cyber ? 'CYBER_ONLY' : use.tic ? 'TIC_ONLY' : 'UNUSED'
}

export type TierInputError = 'nom_requis' | 'nom_trop_long' | 'lei_invalide' | 'pays_invalide'
export function cleanTierInput(body: { nom?: unknown; lei?: unknown; pays?: unknown; aliases?: unknown }):
  { ok: true; value: { nom: string; lei: string | null; pays: string | null; aliases: string[] } } | { ok: false; error: TierInputError } {
  const nom = String(body.nom ?? '').trim()
  if (!nom) return { ok: false, error: 'nom_requis' }
  if (nom.length > MAX_TIER_NAME) return { ok: false, error: 'nom_trop_long' }
  const rawLei = String(body.lei ?? '').trim()
  const lei = rawLei ? normalizeLei(rawLei) : null
  if (rawLei && !lei) return { ok: false, error: 'lei_invalide' }
  const rawPays = String(body.pays ?? '').trim().toUpperCase()
  if (rawPays && !/^[A-Z]{2}$/.test(rawPays)) return { ok: false, error: 'pays_invalide' }
  const seen = new Set<string>(); const aliases: string[] = []
  for (const a of Array.isArray(body.aliases) ? body.aliases : []) {
    const alias = String(a ?? '').trim()
    if (!alias || alias.length > MAX_TIER_NAME || seen.has(alias.toLowerCase())) continue
    seen.add(alias.toLowerCase()); aliases.push(alias)
    if (aliases.length >= 20) break
  }
  return { ok: true, value: { nom, lei, pays: rawPays || null, aliases } }
}

/** Racine du groupe d'après le chemin matérialisé `/racine/…/id/` ; une organisation sans chemin est sa propre racine. */
export function rootOrganizationIdOf(path: string | null | undefined, organizationId: string): string {
  const first = (path ?? '').split('/').filter(Boolean)[0]
  return first || organizationId
}

/** Rapprochement en masse : uniquement les arrangements ayant UN SEUL candidat fort (LEI identique). Les correspondances de nom restent à confirmer une à une. */
export function certainMatches(unlinked: readonly { id: string; candidates: readonly { tierId: string; strength: 'STRONG' | 'WEAK' }[] }[]): { arrangementId: string; tierId: string }[] {
  return unlinked.flatMap(a => {
    const strong = a.candidates.filter(x => x.strength === 'STRONG')
    return strong.length === 1 ? [{ arrangementId: a.id, tierId: strong[0].tierId }] : []
  })
}
