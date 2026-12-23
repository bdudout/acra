// ─── Secret stocké et destination (audit 2026-12-23) ─────────────────────────
// Changer l'hôte d'un connecteur en conservant le secret stocké (jamais réaffiché) l'enverrait au nouveau
// serveur : une session d'administration détournée suffisait à l'exfiltrer. Tout changement d'hôte impose
// donc de ressaisir le secret. Pur → testé.
import { SECRET_PLACEHOLDER } from './secret-crypto'

/** Destination comparable : protocole + hôte + port d'une URL, sinon le nom d'hôte brut (SMTP). */
function cle(destination: string | null | undefined): string {
  const v = destination?.trim().toLowerCase() ?? ''
  if (!v.includes('://')) return v
  try { const u = new URL(v); return `${u.protocol}//${u.host}` } catch { return v }
}

/** Vrai si un secret conservé partirait vers un autre serveur. Hôte vidé : faux (rien n'est envoyé). */
export function destinationModifiee(avant: string | null | undefined, apres: string | null | undefined): boolean {
  const cible = cle(apres)
  return cible !== '' && cible !== cle(avant)
}

/** Vrai si la saisie conserve un secret stocké (champ absent ou marqueur) alors que l'hôte change. */
export function secretARessaisir(p: {
  saisi: string | null | undefined; stocke: string | null | undefined
  avant: string | null | undefined; apres: string | null | undefined
}): boolean {
  const conserve = p.saisi === undefined || p.saisi === SECRET_PLACEHOLDER
  return conserve && !!p.stocke && destinationModifiee(p.avant, p.apres)
}

/** Réponse 400 commune : `code` stable pour l'interface, `error` lisible. */
export const ERREUR_SECRET_A_RESSAISIR = {
  error: 'Serveur modifié : ressaisissez le mot de passe ou le jeton.', code: 'SECRET_A_RESSAISIR',
} as const
