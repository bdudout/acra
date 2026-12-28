// ─── Adresse publique de l'instance ───
// Lue à l'exécution : l'image publiée est la même pour toutes les installations.
export function urlPublique(): string {
  for (const v of [process.env.NEXT_PUBLIC_BASE_URL, process.env.NEXTAUTH_URL]) {
    if (!v) continue
    try { return new URL(v).origin } catch { /* valeur invalide : suivante */ }
  }
  return 'http://localhost:3000'
}
