// ─── Destination après connexion (callbackUrl) ───────────────────────────────
// callbackUrl vient de l'URL, donc de n'importe qui : seul un chemin de la MÊME origine est suivi
// (CWE-601, redirection ouverte après saisie des identifiants). Fonction pure.

/** Chemin interne (chemin + paramètres + ancre) extrait de `brut`, ou `defaut` si la cible est absente, externe ou ambiguë. */
export function cheminRetourSur(brut: string | null | undefined, origine: string, defaut = '/dashboard'): string {
  const v = brut?.trim()
  // Les navigateurs assimilent « \ » à « / » et ignorent tabulations et retours à la ligne.
  if (!v || /[\\\u0000-\u001f\u007f]/.test(brut as string)) return defaut
  try {
    const url = new URL(v, origine)
    // « /.//hote » se normalise en « //hote », que le navigateur prendrait pour un autre site.
    if (url.origin !== new URL(origine).origin || url.pathname.startsWith('//')) return defaut
    return `${url.pathname}${url.search}${url.hash}`
  } catch {
    return defaut
  }
}
