// ─── Quota de stockage des fichiers par organisation (PUR) ───────────────────
// Sans plafond, un compte autorisé à déposer pouvait remplir le disque du serveur (audit 2026-12-23).
// Réglage d'instance : DOCUMENT_QUOTA_MO (Mo par organisation) ; défaut plus bas sur le site de démonstration.

export const QUOTA_DEFAUT_MO = 5 * 1024
export const QUOTA_DEMO_MO = 100

/** Quota applicable, en octets (valeur absente, nulle ou invalide → défaut). */
export function quotaStockageOctets(env: Record<string, string | undefined>): number {
  const choisi = Number(env.DOCUMENT_QUOTA_MO)
  const defaut = env.ACRA_DEMO_MODE === 'true' ? QUOTA_DEMO_MO : QUOTA_DEFAUT_MO
  return Math.floor((Number.isFinite(choisi) && choisi > 0 ? choisi : defaut) * 1024 * 1024)
}

/** Octets des rapports décrits dans un champ JSON `rapports` (mission d'audit, campagne de contrôle). */
export function tailleRapports(rapports: unknown): number {
  if (!Array.isArray(rapports)) return 0
  return rapports.reduce<number>((n, r) => {
    const t = (r as { taille?: unknown } | null)?.taille
    return n + (typeof t === 'number' && t > 0 ? t : 0)
  }, 0)
}
