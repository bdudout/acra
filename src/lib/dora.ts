// ─── Reporting réglementaire — Registre d'incidents ICT (DORA) ───────────────
// Aide à la CLASSIFICATION d'un incident lié aux TIC selon DORA (UE 2022/2554,
// art. 18) et son RTS de classification, le règlement délégué (UE) 2024/1772
// (texte officiel : docs/sources/rts-2024-1772-classification-incidents-fr.txt).
// Outil d'AIDE À LA DÉCISION — ne vaut pas qualification réglementaire officielle.
// Logique PURE et testée.
//
// Règle codée (RTS 2024/1772, art. 8 § 1) : un incident est MAJEUR lorsqu'il a
// touché des services critiques (art. 6) ET que :
//   a) le seuil de l'art. 9 § 5 b (accès réussi, malveillant et non autorisé
//      susceptible d'entraîner des pertes de données) est atteint, OU
//   b) au moins deux des autres seuils de l'art. 9 § 1 à 6 sont atteints.
// Les SIX critères à seuil (art. 9) : clients/contreparties/transactions (§ 1,
// UN seul critère quelles que soient les conditions a–f), réputation (§ 2),
// durée et interruptions (§ 3), répartition géographique (§ 4), pertes de
// données (§ 5 a), conséquences économiques (§ 6).
// Hors périmètre : incidents récurrents (art. 8 § 2), seuils par organisation.
//
// Classe SIGNIFICATIF : la notion n'existe pas dans DORA (majeur / non majeur).
// Elle est conservée pour l'export ITS et les tableaux de bord et signifie
// « non majeur, à surveiller » : une seule des deux conditions cumulatives de
// l'art. 8 § 1 est partiellement réunie (services critiques touchés sans
// seuil suffisant, ou au moins un seuil de l'art. 9 atteint sans service
// critique). MINEUR : aucun service critique ni aucun seuil atteint.
//
// RÉTROCOMPATIBILITÉ des critères saisis avant ce modèle (JSON `doraCriteres`,
// sans migration) :
//   - `clientsAffectes` (nombre absolu) = nombre de clients touchés de l'art. 9
//     § 1 b (seuil : dépasse 100 000) ; l'ancien seuil de 1 000 ne s'applique plus ;
//   - `dureeIndispoMinutes` = interruption de service de l'art. 9 § 3 b (seuil :
//     dépasse 2 h, services TIC soutenant des fonctions critiques ou importantes) ;
//   - `transactionsAffectees` (nombre absolu) ne peut pas être comparé au § 1 d
//     (10 % du nombre moyen journalier) : il ne déclenche plus rien seul et sert
//     uniquement au champ 3.9 de l'ITS ;
//   - `pertesDonnees` = art. 9 § 5 a ; `impactEconomique` = § 6 (> 100 000 EUR).
//   Tous les seuils du texte disent « dépasse » : comparaison stricte (>).

export const DORA_CLASSES = ['MAJEUR', 'SIGNIFICATIF', 'MINEUR'] as const
/** Classe d'un incident : majeur (art. 8 § 1), « significatif » = non majeur à surveiller, mineur. */
export type DoraClasse = (typeof DORA_CLASSES)[number]

/** Seuils d'importance significative du RTS 2024/1772, art. 9 (pourcentages en %, durées en minutes, montants en EUR). */
export interface DoraSeuils {
  clientsPct: number // art. 9 § 1 a : > 10 % des clients du service touché
  clientsNombre: number // art. 9 § 1 b : > 100 000 clients touchés
  contrepartiesPct: number // art. 9 § 1 c : > 30 % des contreparties financières
  transactionsNombrePct: number // art. 9 § 1 d : > 10 % du nombre moyen journalier
  transactionsValeurPct: number // art. 9 § 1 e : > 10 % de la valeur moyenne journalière
  dureeIncidentMinutes: number // art. 9 § 3 a : durée > 24 heures
  interruptionMinutes: number // art. 9 § 3 b : interruption > 2 heures
  impactEconomique: number // art. 9 § 6 : > 100 000 EUR
}

export const DORA_SEUILS_DEFAUT: DoraSeuils = {
  clientsPct: 10, // art. 9 § 1 a
  clientsNombre: 100_000, // art. 9 § 1 b
  contrepartiesPct: 30, // art. 9 § 1 c
  transactionsNombrePct: 10, // art. 9 § 1 d
  transactionsValeurPct: 10, // art. 9 § 1 e
  dureeIncidentMinutes: 24 * 60, // art. 9 § 3 a
  interruptionMinutes: 2 * 60, // art. 9 § 3 b
  impactEconomique: 100_000, // art. 9 § 6
}

/** Critères saisis pour un incident (tous facultatifs ; absent = non atteint). */
export interface DoraCriteres {
  // Art. 9 § 1 — clients, contreparties financières et transactions (art. 1er).
  clientsPct?: number | null // § 1 a : % des clients utilisant le service touché
  clientsAffectes?: number | null // § 1 b : nombre de clients touchés (ITS 3.4)
  contrepartiesPct?: number | null // § 1 c : % des contreparties financières du service
  transactionsNombrePct?: number | null // § 1 d : % du nombre moyen journalier de transactions
  transactionsValeurPct?: number | null // § 1 e : % de la valeur moyenne journalière
  clientsImportants?: boolean // § 1 f : clients/contreparties importants (art. 1er § 3)
  transactionsAffectees?: number | null // nombre absolu (ITS 3.9) — ne déclenche rien seul
  // Art. 9 § 2 — atteinte à la réputation (art. 2, points a à d).
  reputation?: boolean
  // Art. 9 § 3 — durée et interruptions de service (art. 3).
  dureeIncidentMinutes?: number | null // § 3 a : durée de l'incident
  dureeIndispoMinutes?: number | null // § 3 b : interruption des services TIC soutenant des fonctions critiques ou importantes
  // Art. 9 § 4 — répartition géographique (art. 4) : ≥ 2 États membres.
  etendueGeo?: boolean
  // Art. 9 § 5 — pertes de données (art. 5).
  pertesDonnees?: boolean // § 5 a : incidence nuisant aux objectifs opérationnels ou réglementaires
  accesMalveillant?: boolean // § 5 b : accès réussi, malveillant et non autorisé susceptible d'entraîner des pertes de données
  // Art. 9 § 6 — conséquences économiques (art. 7), en EUR.
  impactEconomique?: number | null
  // Art. 6 — criticité des services touchés (points a et b ; le point c découle de accesMalveillant).
  serviceCritique?: boolean
}

/** Les six critères à seuil de l'art. 9 § 1 à 6 (§ 5 limité au point a). */
export const DORA_CRITERES_SECONDAIRES = ['clients', 'duree', 'economique', 'reputation', 'geo', 'donnees'] as const
/** Critère déclenché : un des six seuils de l'art. 9, le seuil § 5 b (accesMalveillant) ou les services critiques (art. 6). */
export type DoraCritere = (typeof DORA_CRITERES_SECONDAIRES)[number] | 'accesMalveillant' | 'serviceCritique'

const nb = (v: number | null | undefined): number => (typeof v === 'number' && Number.isFinite(v) ? v : 0)
/** « dépasse » (art. 9) : strictement supérieur, seuil positif. */
const depasse = (v: number | null | undefined, seuil: number): boolean => seuil > 0 && nb(v) > seuil

/** Liste des critères déclenchés pour un incident, selon les seuils de l'art. 9. */
export function criteresDeclenches(c: DoraCriteres, seuils: DoraSeuils = DORA_SEUILS_DEFAUT): DoraCritere[] {
  const out: DoraCritere[] = []
  // Art. 9 § 1 : seuil atteint lorsque L'UNE des conditions a) à f) est remplie → un seul critère.
  if (depasse(c.clientsPct, seuils.clientsPct) // § 1 a
    || depasse(c.clientsAffectes, seuils.clientsNombre) // § 1 b
    || depasse(c.contrepartiesPct, seuils.contrepartiesPct) // § 1 c
    || depasse(c.transactionsNombrePct, seuils.transactionsNombrePct) // § 1 d
    || depasse(c.transactionsValeurPct, seuils.transactionsValeurPct) // § 1 e
    || c.clientsImportants === true) out.push('clients') // § 1 f
  // Art. 9 § 3 : durée > 24 h (a) OU interruption > 2 h (b).
  if (depasse(c.dureeIncidentMinutes, seuils.dureeIncidentMinutes) || depasse(c.dureeIndispoMinutes, seuils.interruptionMinutes)) out.push('duree')
  if (depasse(c.impactEconomique, seuils.impactEconomique)) out.push('economique') // art. 9 § 6
  if (c.reputation === true) out.push('reputation') // art. 9 § 2 (art. 2 a–d)
  if (c.etendueGeo === true) out.push('geo') // art. 9 § 4
  if (c.pertesDonnees === true) out.push('donnees') // art. 9 § 5 a
  if (c.accesMalveillant === true) out.push('accesMalveillant') // art. 9 § 5 b
  // Art. 6 a/b saisis ; art. 6 c : un accès réussi, malveillant et non autorisé aux réseaux
  // et systèmes d'information rend le critère de criticité des services rempli.
  if (c.serviceCritique === true || c.accesMalveillant === true) out.push('serviceCritique')
  return out
}

/** Résultat d'évaluation DORA d'un incident : classe retenue + critères déclencheurs. */
export interface DoraEvaluation {
  classe: DoraClasse
  serviceCritique: boolean
  declenches: DoraCritere[]
  /** Nombre de seuils de l'art. 9 § 1 à 6 atteints (hors § 5 b). */
  nbSeuils: number
}

/**
 * Classe un incident TIC (RTS 2024/1772, art. 8 § 1) : MAJEUR si services critiques
 * touchés ET (seuil art. 9 § 5 b OU ≥ 2 autres seuils art. 9 § 1 à 6).
 * SIGNIFICATIF (non majeur, à surveiller) : service critique ou ≥ 1 seuil. MINEUR sinon.
 */
export function classifierIncident(c: DoraCriteres, seuils: DoraSeuils = DORA_SEUILS_DEFAUT): DoraEvaluation {
  const declenches = criteresDeclenches(c, seuils)
  const serviceCritique = declenches.includes('serviceCritique')
  const acces = declenches.includes('accesMalveillant')
  const nbSeuils = declenches.filter(d => (DORA_CRITERES_SECONDAIRES as readonly string[]).includes(d)).length
  const majeur = serviceCritique && (acces || nbSeuils >= 2) // art. 8 § 1 a) et b)
  const significatif = !majeur && (serviceCritique || acces || nbSeuils >= 1)
  const classe: DoraClasse = majeur ? 'MAJEUR' : significatif ? 'SIGNIFICATIF' : 'MINEUR'
  return { classe, serviceCritique, declenches, nbSeuils }
}

const DORA_NUM_KEYS = [
  'clientsPct', 'clientsAffectes', 'contrepartiesPct', 'transactionsNombrePct', 'transactionsValeurPct',
  'transactionsAffectees', 'dureeIncidentMinutes', 'dureeIndispoMinutes', 'impactEconomique',
] as const
const DORA_PCT_KEYS: ReadonlySet<string> = new Set(['clientsPct', 'contrepartiesPct', 'transactionsNombrePct', 'transactionsValeurPct'])
const DORA_BOOL_KEYS = ['clientsImportants', 'reputation', 'etendueGeo', 'pertesDonnees', 'accesMalveillant', 'serviceCritique'] as const

/** Un incident est « évalué DORA » dès qu'au moins un critère est renseigné. */
export function estEvalueDora(c: DoraCriteres | null | undefined): boolean {
  if (!c || typeof c !== 'object') return false
  const src = c as Record<string, unknown>
  return DORA_NUM_KEYS.some(k => typeof src[k] === 'number' && Number.isFinite(src[k])) || DORA_BOOL_KEYS.some(k => src[k] === true)
}

/** Critères enregistrés AVANT le modèle du RTS 2024/1772 : cleanDoraCriteres écrit désormais toujours la clé `accesMalveillant`. */
export function criteresAvantRts(c: DoraCriteres | null | undefined): boolean {
  return !c || typeof c !== 'object' || !('accesMalveillant' in c)
}

/** Normalise les critères saisis (nombres finis ≥ 0 ou null, pourcentages ≤ 100 ; booléens stricts). */
export function cleanDoraCriteres(input: unknown): DoraCriteres {
  const src = input && typeof input === 'object' ? (input as Record<string, unknown>) : {}
  const num = (k: string): number | null => {
    const v = src[k]
    if (v == null || v === '') return null
    const n = Number(v)
    if (!Number.isFinite(n) || n < 0) return null
    return DORA_PCT_KEYS.has(k) && n > 100 ? null : n
  }
  const out: Record<string, number | boolean | null> = {}
  for (const k of DORA_NUM_KEYS) out[k] = num(k)
  for (const k of DORA_BOOL_KEYS) out[k] = src[k] === true
  return out as DoraCriteres
}

// ─── Synthèses réglementaires ────────────────────────────────────────────────

export interface DoraSynthese {
  evalues: number // incidents évalués DORA
  majeurs: number
  significatifs: number
  mineurs: number
}

/** Synthèse d'un lot d'incidents classés DORA : nombre d'évalués et répartition majeurs/significatifs/mineurs. */
export function synthetiserDora(classes: DoraClasse[]): DoraSynthese {
  const s: DoraSynthese = { evalues: classes.length, majeurs: 0, significatifs: 0, mineurs: 0 }
  for (const c of classes) {
    if (c === 'MAJEUR') s.majeurs++
    else if (c === 'SIGNIFICATIF') s.significatifs++
    else s.mineurs++
  }
  return s
}

// ─── LDC (Loss Data Collection) — collecte des données de pertes ─────────────
// Agrégat des pertes des incidents pour la remise ACPR (arrêté du 3-11-2014, référence à vérifier).

export interface LdcLigne {
  montantBrut: number | null
  recuperations: number | null
  statut: string // exclut les REJETE
}

/** Synthèse de la collecte des données de pertes (LDC) : nombre d'incidents et pertes brute/récupérations/nette (hors REJETE). */
export interface LdcSynthese {
  nbIncidents: number // hors REJETE
  perteBruteTotale: number
  recuperationsTotales: number
  perteNetteTotale: number
}

/** Synthèse de la collecte des données de pertes (LDC) : nombre d'incidents et pertes brute/récupérations/nette (hors REJETE). */
export function synthetiserLdc(lignes: LdcLigne[]): LdcSynthese {
  const s: LdcSynthese = { nbIncidents: 0, perteBruteTotale: 0, recuperationsTotales: 0, perteNetteTotale: 0 }
  for (const l of lignes) {
    if (l.statut === 'REJETE') continue
    s.nbIncidents++
    const brut = typeof l.montantBrut === 'number' ? l.montantBrut : 0
    const recup = typeof l.recuperations === 'number' ? l.recuperations : 0
    s.perteBruteTotale += brut
    s.recuperationsTotales += recup
    s.perteNetteTotale += Math.max(0, brut - recup)
  }
  const round = (n: number) => Math.round(n * 100) / 100
  s.perteBruteTotale = round(s.perteBruteTotale)
  s.recuperationsTotales = round(s.recuperationsTotales)
  s.perteNetteTotale = round(s.perteNetteTotale)
  return s
}
