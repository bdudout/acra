// ─── Enregistrement d'un atelier : verrou optimiste (T9) et brouillon local (intégrité) ──────
// Le client envoie la révision qu'il a chargée (`If-Match`) et retient celle renvoyée ; si un autre
// éditeur a enregistré entre-temps, le serveur répond 409 et rien n'est écrasé (cf. lib/atelier-revision).
// Décision du 16/10/2026 (intégrité) : une saisie qui n'a pas pu être enregistrée n'est JAMAIS perdue —
// elle est gardée dans le navigateur avec la révision sur laquelle elle s'appuie, puis renvoyée
// (automatiquement par useAutoSave tant que la page est ouverte, ou depuis le bandeau après rechargement).
// Issue #298 : les envois d'un même atelier partent UN PAR UN (file d'attente par onglet) avec la dernière
// révision produite par cet onglet — deux envois rapprochés ne se signalent plus en conflit l'un l'autre ;
// après un vrai conflit, le bandeau peut REMPLACER la version enregistrée (confirmé) ; le fichier téléchargé
// porte l'analyse et l'atelier et se réimporte depuis la liste des analyses.

// KO-1 (recette 2026-12-16) : au départ de la page (pagehide / beforeunload), le brouillon est écrit de façon SYNCHRONE
// AVANT l'envoi, qui part hors file d'attente avec `keepalive` (le navigateur le termine après la fermeture de l'onglet).
// Au retour, un brouillon « départ » identique aux données chargées signifie que l'envoi a abouti : il est effacé sans bandeau.
// BAL-KO-1 (recette 2026-12-16) : un rechargement 0,4 s après la saisie peut rendre la page AVANT que l'envoi keepalive
// soit écrit en base ; l'ancienne page effaçait alors le brouillon dès la réponse 200 → ancienne valeur affichée, puis 409.
// Désormais le brouillon « départ » est GARDÉ avec la révision confirmée (`enregistree`) ; au retour, `reconcilierBrouillon`
// compare brouillon et données rendues : identiques → effacé ; page rendue trop tôt → un seul rechargement (`recharge`),
// qui repart de la version enregistrée (plus de 409) ; sinon bandeau de reprise. Aucune saisie n'est perdue.
/** `depart` : brouillon écrit à la fermeture de la page, dont l'envoi (keepalive) a pu aboutir.
 *  `enregistree` : révision renvoyée par le serveur pour cet envoi (confirmé). `recharge` : la page a déjà été rechargée une fois. */
export interface BrouillonAtelier { data: unknown; revision: number; date: string; depart?: boolean; enregistree?: number; recharge?: boolean }
/** Corps maximal d'un envoi keepalive (limite navigateur : 64 Kio pour l'ensemble des requêtes keepalive en vol). */
export const LIMITE_KEEPALIVE_OCTETS = 60_000
/** `depart` : la page se ferme (envoi keepalive, brouillon écrit avant l'envoi). */
export interface OptionsEnregistrement { depart?: boolean }
/** Erreur d'enregistrement : `reessayable` = une nouvelle tentative peut réussir (réseau, serveur). */
export type ErreurEnregistrement = Error & { reessayable: boolean }

const cle = (analyseId: string, num: number) => `acra:brouillon-atelier:${analyseId}:${num}`
const erreur = (message: string, reessayable: boolean): ErreurEnregistrement => Object.assign(new Error(message), { reessayable })

/** Brouillon non enregistré de l'atelier, ou null (stockage indisponible → null, jamais d'exception). */
export function lireBrouillon(analyseId: string, num: number): BrouillonAtelier | null {
  try {
    const v = localStorage.getItem(cle(analyseId, num))
    const b = v ? JSON.parse(v) as BrouillonAtelier : null
    return b && typeof b.revision === 'number' && typeof b.date === 'string' ? b : null
  } catch { return null }
}
/** Garde une saisie (telle quelle) comme brouillon de l'atelier — utilisé pour réimporter un fichier téléchargé. */
export function garderBrouillon(analyseId: string, num: number, b: BrouillonAtelier): void {
  try {
    localStorage.setItem(cle(analyseId, num), JSON.stringify({
      data: b.data, revision: b.revision, date: b.date,
      ...(b.depart ? { depart: true } : {}),
      ...(typeof b.enregistree === 'number' ? { enregistree: b.enregistree } : {}),
      ...(b.recharge ? { recharge: true } : {}),
    }))
  } catch { /* stockage plein ou interdit */ }
}
function ecrireBrouillon(analyseId: string, num: number, data: unknown, revision: number): void {
  garderBrouillon(analyseId, num, { data, revision, date: new Date().toISOString() })
}
/** Sérialisation à clés triées : deux saisies égales donnent la même chaîne, quel que soit l'ordre des clés. */
function stable(v: unknown): string {
  if (Array.isArray(v)) return `[${v.map(stable).join(',')}]`
  if (v && typeof v === 'object') return `{${Object.keys(v as object).sort().map(k => `${JSON.stringify(k)}:${stable((v as Record<string, unknown>)[k])}`).join(',')}}`
  return JSON.stringify(v) ?? 'null'
}
/** Brouillon écrit au départ de la page et identique aux données chargées : son envoi keepalive a abouti. */
export function brouillonDejaEnregistre(b: BrouillonAtelier, actuel: unknown): boolean {
  return b.depart === true && stable(b.data) === stable(actuel)
}
/** Issue de la comparaison d'un brouillon local avec les données rendues par le serveur (BAL-KO-1). */
export type Reconciliation = 'aucun' | 'effacer' | 'recharger' | 'proposer'
/**
 * Brouillon ↔ données chargées (révision `revisionChargee`). Fonction pure.
 *  - identique (brouillon « départ ») → effacer ;
 *  - enregistrement confirmé à une révision plus récente que la page, ou issue inconnue sans que le serveur ait avancé
 *    (keepalive peut-être encore en vol) → recharger, une seule fois (`recharge`) ;
 *  - enregistrement confirmé puis dépassé par une version plus récente → effacer (la saisie a été enregistrée) ;
 *  - sinon (échec, conflit, issue inconnue) → proposer (bandeau de reprise).
 */
export function reconcilierBrouillon(b: BrouillonAtelier | null, actuel: unknown, revisionChargee: number | undefined): Reconciliation {
  if (!b) return 'aucun'
  if (actuel !== undefined && brouillonDejaEnregistre(b, actuel)) return 'effacer'
  if (b.depart !== true || typeof revisionChargee !== 'number') return 'proposer'
  if (typeof b.enregistree === 'number') {
    if (b.enregistree <= revisionChargee) return 'effacer'
    return b.recharge ? 'proposer' : 'recharger'
  }
  return b.revision >= revisionChargee && !b.recharge ? 'recharger' : 'proposer'
}
export function effacerBrouillon(analyseId: string, num: number): void {
  try { localStorage.removeItem(cle(analyseId, num)) } catch { /* stockage interdit */ }
}

// File d'attente par atelier (un envoi à la fois) et dernière révision produite par cet onglet.
const fileAttente = new Map<string, Promise<unknown>>()
const revisionsConnues = new Map<string, number>()
/** Tests uniquement : oublie la file et les révisions retenues par l'onglet. */
export function reinitialiserEnvois(): void { fileAttente.clear(); revisionsConnues.clear() }
function enSerie<T>(k: string, tache: () => Promise<T>): Promise<T> {
  const suite = (fileAttente.get(k) ?? Promise.resolve()).catch(() => undefined).then(tache)
  fileAttente.set(k, suite)
  return suite
}

/** `revision` null = remplacement (sans If-Match) : la version enregistrée est écrasée. */
async function envoyer(analyseId: string, num: number, data: unknown, revision: number | null, keepalive = false): Promise<'ok' | 'conflit' | 'echec' | number> {
  try {
    const res = await fetch(`/api/analyses/${analyseId}/workshop/${num}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', ...(revision !== null ? { 'If-Match': String(revision) } : {}) },
      body: JSON.stringify(data),
      ...(keepalive ? { keepalive: true } : {}),
    })
    if (res.status === 409) return 'conflit'
    if (!res.ok) return 'echec'
    const d = await res.json().catch(() => null) as { revision?: unknown } | null
    return typeof d?.revision === 'number' ? d.revision : 'ok'
  } catch { return 'echec' }
}

/** Envoie l'atelier `num` ; met à jour `revision.current` ; en cas d'échec garde un brouillon et lève une erreur affichable. */
export async function enregistrerAtelier(
  analyseId: string,
  num: number,
  data: unknown,
  revision: { current: number },
  messages: { conflit: string; echec: string },
  options: OptionsEnregistrement = {},
): Promise<void> {
  const k = cle(analyseId, num)
  if (options.depart) return enregistrerAuDepart(analyseId, num, data, revision, messages)
  return enSerie(k, async () => {
    // Révision lue APRÈS l'envoi précédent ; un écran rechargé entre-temps repart de la révision produite ici.
    let base = Math.max(revision.current, revisionsConnues.get(k) ?? -1)
    let r = await envoyer(analyseId, num, data, base)
    // Révision retenue par l'onglet devenue fausse (version remise à zéro côté serveur) : une seule reprise avec celle de l'écran.
    if (r === 'conflit' && base !== revision.current) { revisionsConnues.delete(k); base = revision.current; r = await envoyer(analyseId, num, data, base) }
    if (r === 'conflit') { ecrireBrouillon(analyseId, num, data, base); throw erreur(messages.conflit, false) }
    if (r === 'echec') { ecrireBrouillon(analyseId, num, data, base); throw erreur(messages.echec, true) }
    revision.current = typeof r === 'number' ? r : base
    if (typeof r === 'number') revisionsConnues.set(k, r)
    effacerBrouillon(analyseId, num)
  })
}

/**
 * Départ de la page : tout ce qui précède le premier `await` s'exécute dans le gestionnaire pagehide — brouillon écrit,
 * puis envoi lancé HORS file d'attente (la page n'attendra pas l'envoi précédent), en keepalive sous la limite de 64 Kio.
 * Au-delà, l'envoi part sans keepalive (il peut être coupé) : le brouillon reste et le bandeau le proposera au retour.
 */
async function enregistrerAuDepart(analyseId: string, num: number, data: unknown, revision: { current: number }, messages: { conflit: string; echec: string }): Promise<void> {
  const k = cle(analyseId, num)
  const base = Math.max(revision.current, revisionsConnues.get(k) ?? -1)
  garderBrouillon(analyseId, num, { data, revision: base, date: new Date().toISOString(), depart: true })
  let taille = Infinity
  try { taille = new TextEncoder().encode(JSON.stringify(data)).length } catch { /* non sérialisable : pas de keepalive */ }
  const r = await envoyer(analyseId, num, data, base, taille <= LIMITE_KEEPALIVE_OCTETS)
  // La page est restée ouverte (navigation annulée, démontage) : même issue qu'un envoi normal.
  if (r === 'conflit') { ecrireBrouillon(analyseId, num, data, base); throw erreur(messages.conflit, false) }
  if (r === 'echec') { ecrireBrouillon(analyseId, num, data, base); throw erreur(messages.echec, true) }
  revision.current = typeof r === 'number' ? r : base
  if (typeof r === 'number') revisionsConnues.set(k, r)
  // BAL-KO-1 : le brouillon reste (la page suivante a pu être rendue avant l'écriture) ; il porte la révision confirmée.
  if (typeof r === 'number') garderBrouillon(analyseId, num, { data, revision: base, date: new Date().toISOString(), depart: true, enregistree: r })
}

/**
 * Renvoie le brouillon gardé (après rechargement), avec SA révision d'origine : un conflit est signalé, jamais
 * écrasé. `forcer` (choix explicite et confirmé de l'utilisateur après un conflit) : remplace la version enregistrée.
 */
export async function renvoyerBrouillon(analyseId: string, num: number, options: { forcer?: boolean } = {}): Promise<'ok' | 'conflit' | 'echec' | 'absent'> {
  const k = cle(analyseId, num)
  return enSerie(k, async () => {
    const b = lireBrouillon(analyseId, num)
    if (!b) return 'absent' as const
    const r = await envoyer(analyseId, num, b.data, options.forcer ? null : b.revision)
    if (r === 'conflit' || r === 'echec') return r
    if (typeof r === 'number') revisionsConnues.set(k, r)
    effacerBrouillon(analyseId, num)
    return 'ok' as const
  })
}

// ─── Fichier de saisie téléchargé depuis le bandeau, réimportable depuis la liste des analyses (#298) ──
export const FORMAT_FICHIER_SAISIE = 'acra-saisie-atelier'
/** Contenu du fichier téléchargé : le brouillon, avec l'analyse et l'atelier auxquels il appartient. */
export function fichierBrouillon(analyseId: string, num: number, b: BrouillonAtelier) {
  return { format: FORMAT_FICHIER_SAISIE, analyseId, atelier: num, data: b.data, revision: b.revision, date: b.date }
}
/** Atelier d'une saisie d'après ses clés (anciens fichiers sans en-tête) ; null si non reconnu. */
export function deduireAtelier(data: unknown): number | null {
  if (!data || typeof data !== 'object') return null
  const d = data as Record<string, unknown>
  if ('valeursMetier' in d || 'perimetre' in d || 'socleSecurite' in d || 'evenementsRedoutes' in d) return 1
  if ('sourcesRisque' in d) return 2
  if ('partiesPrenantes' in d || 'scenariosStrategiques' in d) return 3
  if ('scenariosOperationnels' in d) return 4
  if ('risques' in d || 'mesures' in d) return 5
  return null
}
/**
 * Reconnaît un fichier de saisie d'atelier (récent, ou ancien `{data, revision, date}`) ; null sinon.
 * L'analyse n'est connue que pour les fichiers récents ; l'atelier vient de l'en-tête, du nom du fichier ou du contenu.
 */
export function lireFichierBrouillon(texte: string, nomFichier = ''): { analyseId: string | null; atelier: number | null; brouillon: BrouillonAtelier } | null {
  let v: unknown
  try { v = JSON.parse(texte.replace(/^\uFEFF/, '')) } catch { return null }
  if (!v || typeof v !== 'object' || Array.isArray(v)) return null
  const o = v as Record<string, unknown>
  if (!o.data || typeof o.data !== 'object' || Array.isArray(o.data) || typeof o.revision !== 'number' || typeof o.date !== 'string') return null
  if (o.format !== undefined && o.format !== FORMAT_FICHIER_SAISIE) return null
  const brouillon: BrouillonAtelier = { data: o.data, revision: o.revision, date: o.date }
  const enTete = typeof o.atelier === 'number' && o.atelier >= 1 && o.atelier <= 5 ? o.atelier : null
  const duNom = /acra-atelier-([1-5])-/.exec(nomFichier)
  const atelier = enTete ?? (duNom ? Number(duNom[1]) : deduireAtelier(o.data))
  const analyseId = typeof o.analyseId === 'string' && /^[A-Za-z0-9_-]{1,64}$/.test(o.analyseId) ? o.analyseId : null
  return { analyseId, atelier, brouillon }
}
