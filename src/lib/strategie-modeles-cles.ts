/** Clés des stratégies types livrées (textes : lib/strategie-modeles). */
export const CLES_MODELES = ['ESSENTIEL', 'CYBER', 'RESILIENCE'] as const
export type CleModele = (typeof CLES_MODELES)[number]
