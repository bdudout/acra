// ─── Tampon MCP unique (PUR) ──────────────────────────────────────────────────
// Généralise `McpProposal` (spec docs/specs/puits-donnees-golden-reporting.md §5) : tout ce qui arrive par MCP, objet
// unitaire ou lot, attend une décision humaine. Logique pure, testée : mcp-tampon.test.ts.
//  • nature : UNITAIRE (risque, mesure, plan d'action, conformité) ou LOT (import d'analyse, nouvelle analyse, PSSI,
//    projet 360) — déduite du type ;
//  • expiration : 30 jours par défaut (bornée 1–365), appliquée par le cron des relances ;
//  • statut : EN_ATTENTE → ACCEPTEE | REJETEE | EXPIREE, rien depuis un statut final ;
//  • idempotence : clé fournie par le client (caractères sûrs, 8–120), unique par organisation ;
//  • sélection d'un LOT ligne par ligne → acceptation TOTALE ou PARTIELLE.
import { canonicalRef } from '@/lib/import-transforms'

// ─── Nature ───
export const NATURES_PROPOSITION = ['UNITAIRE', 'LOT'] as const
export type NatureProposition = typeof NATURES_PROPOSITION[number]
export const TYPES_UNITAIRE = ['risk', 'measure', 'plan_action', 'conformite'] as const
export const TYPES_LOT = ['analysis_import', 'analysis_create', 'pssi', 'projet360'] as const

export function natureDuType(type: string): NatureProposition {
  return (TYPES_LOT as readonly string[]).includes(type) ? 'LOT' : 'UNITAIRE'
}

// ─── Expiration ───
export const EXPIRATION_DEFAUT_JOURS = 30
const JOUR_MS = 86_400_000

export function bornerJoursExpiration(jours: unknown): number {
  if (typeof jours !== 'number' || !Number.isFinite(jours)) return EXPIRATION_DEFAUT_JOURS
  return Math.min(365, Math.max(1, Math.trunc(jours)))
}

export function expirationParDefaut(depuis: Date, jours?: unknown): Date {
  return new Date(depuis.getTime() + bornerJoursExpiration(jours ?? EXPIRATION_DEFAUT_JOURS) * JOUR_MS)
}

/** Vrai pour une proposition déjà EXPIREE, ou EN_ATTENTE dont l'échéance est passée (le cron ne l'a pas encore marquée). */
export function estExpiree(p: { statut: string; expiresAt: Date | string | null | undefined }, now: Date): boolean {
  if (p.statut === 'EXPIREE') return true
  if (p.statut !== 'EN_ATTENTE' || p.expiresAt == null) return false
  const t = new Date(p.expiresAt).getTime()
  return Number.isFinite(t) && t < now.getTime()
}

// ─── Statut ───
export const STATUTS_PROPOSITION = ['EN_ATTENTE', 'ACCEPTEE', 'REJETEE', 'EXPIREE'] as const
export type StatutProposition = typeof STATUTS_PROPOSITION[number]

export function transitionAutorisee(de: string, vers: string): boolean {
  return de === 'EN_ATTENTE' && (vers === 'ACCEPTEE' || vers === 'REJETEE' || vers === 'EXPIREE')
}

// ─── Idempotence ───
const CLE_SURE = /^[A-Za-z0-9._:-]{8,120}$/

/** Clé d'idempotence fournie par le client : taillée, 8 à 120 caractères parmi [A-Za-z0-9._:-], sinon null. */
export function normaliserCleIdempotence(x: unknown): string | null {
  if (typeof x !== 'string') return null
  const k = x.trim()
  return CLE_SURE.test(k) ? k : null
}

// ─── Rejeu d'une clé déjà déposée ───
/** JSON canonique (clés triées) ; `ignorer` retire des clés du premier niveau. */
function canonique(v: unknown, ignorer: readonly string[] = []): string {
  const trier = (x: unknown): unknown => {
    if (Array.isArray(x)) return x.map(trier)
    if (x && typeof x === 'object') return Object.fromEntries(Object.keys(x as object).sort().map(k => [k, trier((x as Record<string, unknown>)[k])]))
    return x
  }
  const racine = v && typeof v === 'object' && !Array.isArray(v)
    ? Object.fromEntries(Object.entries(v as object).filter(([k]) => !ignorer.includes(k)))
    : v
  return JSON.stringify(trier(racine)) ?? 'null'
}

export type DecisionRejeu = 'rejeu' | 'idempotence_conflit' | 'idempotence_cle_consommee'
type DepotCompare = { type: string; targetType: string; targetId: string; payload: unknown }

/**
 * Même clé d'idempotence déjà déposée dans l'organisation : rejeu seulement si même type, même ancre et même contenu
 * (la clé d'import interne `idempotencyKey` du paquet, générée à chaque dépôt, est ignorée) et si la proposition est
 * EN_ATTENTE (non échue) ou ACCEPTEE. Contenu différent → `idempotence_conflit` ; rejetée, expirée ou échue →
 * `idempotence_cle_consommee` (l'agent doit fournir une nouvelle clé).
 */
export function decisionRejeu(existante: DepotCompare & { statut: string; expiresAt: Date | string | null }, demande: DepotCompare, now: Date): DecisionRejeu {
  const meme = existante.type === demande.type && existante.targetType === demande.targetType && existante.targetId === demande.targetId
    && canonique(existante.payload, ['idempotencyKey']) === canonique(demande.payload, ['idempotencyKey'])
  if (!meme) return 'idempotence_conflit'
  if (existante.statut === 'ACCEPTEE') return 'rejeu'
  if (existante.statut === 'EN_ATTENTE' && !estExpiree(existante, now)) return 'rejeu'
  return 'idempotence_cle_consommee'
}

// ─── Journal ───
export const AUDIT_IDS_MAX = 200
/** Identifiants pour un journal d'audit : au plus 200, puis « +n ». */
export function idsPourAudit(ids: readonly string[]): { ids: string[]; autres?: string } {
  return ids.length > AUDIT_IDS_MAX ? { ids: ids.slice(0, AUDIT_IDS_MAX), autres: `+${ids.length - AUDIT_IDS_MAX}` } : { ids: [...ids] }
}

// ─── Lignes d'un LOT ───
export type CollectionLot = 'risks' | 'measures' | 'actions' | 'exigences'
export interface LigneLot { index: number; collection: CollectionLot; ref: string | null; libelle: string }
export type Acceptation = 'TOTALE' | 'PARTIELLE'
export type ResultatSelection =
  | { ok: true; payload: unknown; acceptation: Acceptation; lignesAcceptees: number[] | null }
  | { ok: false; erreur: 'selection_invalide' }

/** Décision d'acceptation enregistrée sur la proposition (totale par défaut). */
export interface AcceptationLot { acceptation: Acceptation; lignesAcceptees: number[] | null }
export const ACCEPTATION_TOTALE: AcceptationLot = { acceptation: 'TOTALE', lignesAcceptees: null }

/** Champs `acceptation` / `lignesAcceptees` à écrire (lignes omises pour une acceptation totale). */
export function champsAcceptation(a: AcceptationLot = ACCEPTATION_TOTALE): { acceptation: Acceptation; lignesAcceptees?: number[] } {
  return a.acceptation === 'PARTIELLE' && a.lignesAcceptees ? { acceptation: 'PARTIELLE', lignesAcceptees: a.lignesAcceptees } : { acceptation: 'TOTALE' }
}

type Obj = Record<string, unknown>
const estObj = (v: unknown): v is Obj => !!v && typeof v === 'object' && !Array.isArray(v)
const liste = (v: unknown): Obj[] => (Array.isArray(v) ? v.filter(estObj) : [])
const chaine = (v: unknown): string | null => (typeof v === 'string' && v ? v : null)
const COLLECTIONS_IMPORT = ['risks', 'measures', 'actions'] as const

/** Lignes sélectionnables : risques, mesures puis plans d'un import ; exigences d'une PSSI ; aucune sinon. */
export function lignesDuLot(type: string, payload: unknown): LigneLot[] {
  if (!estObj(payload)) return []
  if (type === 'analysis_import' || type === 'analysis_create') {
    const out: LigneLot[] = []
    for (const collection of COLLECTIONS_IMPORT) {
      for (const it of liste(payload[collection])) out.push({ index: out.length, collection, ref: chaine(it.externalId), libelle: chaine(it.title) ?? '' })
    }
    return out
  }
  if (type === 'pssi') {
    const r = payload.referentiel
    if (!estObj(r)) return []
    return liste(r.exigences).map((e, index) => ({ index, collection: 'exigences' as const, ref: chaine(e.ref), libelle: chaine(e.nom) ?? '' }))
  }
  return []
}

/**
 * Applique la sélection d'un relecteur (`indices` absent = tout). Indices entiers, dans les bornes, au moins un ; les
 * doublons sont fusionnés. Pour un import, les rattachements aux risques et plans écartés sont retirés (vulnérabilités,
 * cotations résiduelles, liens supprimés ; mesures et plans conservés sans leur rattachement). L'entrée n'est pas modifiée.
 */
export function appliquerSelection(type: string, payload: unknown, indices: unknown): ResultatSelection {
  if (indices === undefined || indices === null) return { ok: true, payload, acceptation: 'TOTALE', lignesAcceptees: null }
  const lignes = lignesDuLot(type, payload)
  if (!Array.isArray(indices) || indices.length === 0 || lignes.length === 0) return { ok: false, erreur: 'selection_invalide' }
  if (!indices.every(i => Number.isInteger(i) && i >= 0 && i < lignes.length)) return { ok: false, erreur: 'selection_invalide' }
  const choisis = [...new Set(indices as number[])].sort((a, b) => a - b)
  if (choisis.length === lignes.length) return { ok: true, payload, acceptation: 'TOTALE', lignesAcceptees: null }
  const garde = new Set(choisis)
  const p = payload as Obj

  if (type === 'pssi') {
    const r = p.referentiel as Obj
    const exigences = liste(r.exigences).filter((_, i) => garde.has(i))
    return { ok: true, payload: { ...p, referentiel: { ...r, exigences } }, acceptation: 'PARTIELLE', lignesAcceptees: choisis }
  }

  // Import : index global risques → mesures → plans.
  const retenus: Record<(typeof COLLECTIONS_IMPORT)[number], Obj[]> = { risks: [], measures: [], actions: [] }
  const ecartes = { risks: new Set<string>(), actions: new Set<string>() }
  for (const l of lignes) {
    const item = liste(p[l.collection])[l.index - lignes.findIndex(x => x.collection === l.collection)]
    if (garde.has(l.index)) retenus[l.collection as keyof typeof retenus].push(item)
    else if (l.ref && (l.collection === 'risks' || l.collection === 'actions')) ecartes[l.collection].add(l.ref)
  }
  const risqueEcarte = (ref: unknown) => typeof ref === 'string' && ecartes.risks.has(ref)
  const risqueEcarteCanon = new Set([...ecartes.risks].map(canonicalRef))
  const sansRisqueEcarte = (it: Obj): Obj => {
    if (!risqueEcarte(it.riskExternalId)) return it
    const { riskExternalId: _r, ...reste } = it
    void _r
    return reste
  }
  const out: Obj = {
    ...p,
    risks: retenus.risks,
    measures: retenus.measures.map(sansRisqueEcarte),
    actions: retenus.actions.map(sansRisqueEcarte),
  }
  if (Array.isArray(p.vulnerabilities)) out.vulnerabilities = liste(p.vulnerabilities).filter(v => !risqueEcarte(v.riskExternalId))
  if (Array.isArray(p.links)) out.links = liste(p.links).filter(k => !risqueEcarte(k.riskExternalId) && !(typeof k.actionExternalId === 'string' && ecartes.actions.has(k.actionExternalId)))
  if (Array.isArray(p.residualRisks)) out.residualRisks = liste(p.residualRisks).filter(r => !(typeof r.riskExternalId === 'string' && risqueEcarteCanon.has(canonicalRef(r.riskExternalId))))
  return { ok: true, payload: out, acceptation: 'PARTIELLE', lignesAcceptees: choisis }
}
