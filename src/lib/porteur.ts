// ─── Saisie du responsable d'une action — PUR ────────────────────────────────
// docs/specs/plan-action-unique.md, R4. Texte libre, « Nom <email> » ou adresse seule : seule l'adresse désigne un compte
// (résolution : plan-action-porteur.server). Testé : porteur.test.ts.
/** Longueur du responsable enregistré, et de sa saisie (« Nom <email> » est plus long que le nom gardé). */
export const PORTEUR_MAX = 120
const PORTEUR_SAISIE_MAX = 400
const NOM_ET_EMAIL = /^([^<>;|\n]*)<\s*([^<>\s;,|]+@[^<>\s;,|]+)\s*>$/

/** Saisie du responsable, bornée ; « Nom <email> » est gardé entier jusqu'à la résolution du compte. */
export function saisiePorteur(v: unknown): string | null {
  const s = typeof v === 'string' ? v.trim().slice(0, PORTEUR_SAISIE_MAX) : ''
  return (NOM_ET_EMAIL.test(s) ? s : s.slice(0, PORTEUR_MAX).trim()) || null
}

/** Adresse donnée par la saisie : « Nom <email> » ou l'adresse seule. `email` null : le texte ne désigne aucun compte. */
export function lirePorteur(saisie: string | null | undefined): { nom: string | null; email: string | null } {
  const s = (saisie ?? '').trim()
  const m = NOM_ET_EMAIL.exec(s)
  if (m) return { nom: m[1].trim().slice(0, PORTEUR_MAX) || m[2], email: m[2].toLowerCase() }
  return { nom: s || null, email: /^[^\s<>;,|]+@[^\s<>;,|]+$/.test(s) ? s.toLowerCase() : null }
}
