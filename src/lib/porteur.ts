// ─── Saisie du responsable d'une action — PUR ────────────────────────────────
// docs/specs/plan-action-unique.md, R4. Texte libre, « Nom <email> » ou adresse seule : seule l'adresse désigne un compte
// (résolution : plan-action-porteur.server). Testé : porteur.test.ts.
/** Longueur du responsable enregistré, et de sa saisie (« Nom <email> » est plus long que le nom gardé). */
export const PORTEUR_MAX = 120
const PORTEUR_SAISIE_MAX = 400
/** Adresse seule, sans séparateur, avec un « @ » entouré (coût linéaire : pas d'expression à répétitions imbriquées). */
const estAdresse = (s: string) => !/[\s<>;,|]/.test(s) && s.slice(1, -1).includes('@')
/** « Nom <email> » découpé, ou null. */
function nomEtEmail(s: string): { nom: string; email: string } | null {
  const i = s.indexOf('<')
  if (i < 0 || !s.endsWith('>')) return null
  const nom = s.slice(0, i), email = s.slice(i + 1, -1).trim()
  return !/[>;|\n]/.test(nom) && estAdresse(email) ? { nom: nom.trim(), email } : null
}

/** Saisie du responsable, bornée ; « Nom <email> » est gardé entier jusqu'à la résolution du compte. */
export function saisiePorteur(v: unknown): string | null {
  const s = typeof v === 'string' ? v.trim().slice(0, PORTEUR_SAISIE_MAX) : ''
  return (nomEtEmail(s) ? s : s.slice(0, PORTEUR_MAX).trim()) || null
}

/** Adresse donnée par la saisie : « Nom <email> » ou l'adresse seule. `email` null : le texte ne désigne aucun compte. */
export function lirePorteur(saisie: string | null | undefined): { nom: string | null; email: string | null } {
  const s = (saisie ?? '').trim()
  const m = nomEtEmail(s)
  if (m) return { nom: m.nom.slice(0, PORTEUR_MAX) || m.email, email: m.email.toLowerCase() }
  return { nom: s || null, email: estAdresse(s) ? s.toLowerCase() : null }
}
