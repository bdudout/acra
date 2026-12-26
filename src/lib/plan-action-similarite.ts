// ─── Actions proches par intitulé (« compléter avant de créer ») — PUR ───────
// docs/specs/plan-action-unique.md, R1. Même mesure que les doublons d'incidents (Jaccard sur les mots significatifs,
// lib/incident-dedup), mais sur des RADICAUX : un verbe et le nom qui en dérive désignent la même action
// (« Déployer le MFA » ≈ « Déploiement du MFA »). Accents et casse ignorés. ACRA propose, il ne fusionne jamais seul.
// Testé : plan-action-similarite.test.ts.

/** Score minimal d'une suggestion. */
export const SEUIL_ACTIONS_PROCHES = 0.5
/** Nombre maximal de suggestions. */
export const ACTIONS_PROCHES_MAX = 5

// Mots vides fr / en / de / es / it (formes sans accent).
const MOTS_VIDES = new Set((
  'le la les un une de du des et ou a au aux en sur pour par dans avec sans ce ces cette son sa ses leur leurs ' +
  'the an of to in on for and or by with from der die das den dem ein eine und oder von zu im am mit fur ' +
  'el los las unos unas y del al con para por il lo gli i e di da della dello delle dei degli per nel nella'
).split(' '))

// Terminaisons retirées, de la plus longue à la plus courte (verbe à l'infinitif, nom d'action, pluriel).
const SUFFIXES = [
  'issements', 'issement', 'amientos', 'amiento', 'amenti', 'amento', 'ements', 'ement', 'aciones', 'acion', 'azioni', 'azione',
  'ations', 'ation', 'ments', 'ment', 'ungen', 'ung', 'ing', 'er', 'ir', 'ar', 'are', 'ere', 'ire', 'en', 'es', 'e', 's',
].sort((a, b) => b.length - a.length)
const RADICAL_MIN = 4

/** Radical approché d'un mot déjà normalisé. Un mot court (MFA, VPN) reste tel quel. */
function radical(mot: string): string {
  let r = mot
  for (let encore = true; encore;) {
    const s = SUFFIXES.find(x => r.endsWith(x) && r.length - x.length >= RADICAL_MIN)
    encore = !!s
    if (s) r = r.slice(0, r.length - s.length)
  }
  return r.length >= RADICAL_MIN ? r.replace(/y$/, 'i') : r
}

function radicaux(titre: string): Set<string> {
  const norme = String(titre ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
  return new Set(norme.split(/[^a-z0-9]+/).filter(m => (m.length >= 2 || /\d/.test(m)) && !MOTS_VIDES.has(m)).map(radical))
}

function score(a: Set<string>, b: Set<string>): number {
  if (!a.size || !b.size) return 0
  let communs = 0
  for (const m of a) if (b.has(m)) communs++
  const jaccard = communs / (a.size + b.size - communs)
  // Un intitulé entièrement repris dans un plus long reste proche, s'il porte au moins deux mots.
  const petit = Math.min(a.size, b.size)
  const inclusion = petit >= 2 && communs === petit ? 0.6 : 0
  return Math.max(jaccard, inclusion)
}

/** Proximité de deux intitulés, de 0 à 1. */
export function similariteTitres(a: string, b: string): number {
  return score(radicaux(a), radicaux(b))
}

/** Actions les plus proches d'un intitulé, score décroissant (ordre d'origine à égalité). */
export function actionsProches<T extends { titre: string }>(titre: string, candidats: readonly T[], max = ACTIONS_PROCHES_MAX): (T & { score: number })[] {
  const ref = radicaux(titre)
  return candidats
    .map(c => ({ ...c, score: Math.round(score(ref, radicaux(c.titre)) * 100) / 100 }))
    .filter(c => c.score >= SEUIL_ACTIONS_PROCHES)
    .sort((x, y) => y.score - x.score)
    .slice(0, max)
}
