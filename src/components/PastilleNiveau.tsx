// ─── Pastille de niveau de risque ────────────────────────────────────────────
// Score et palier écrits ensemble (la couleur n'est jamais seule à porter l'information), sur la couleur configurée du
// palier avec une encre lisible en clair comme en sombre. Un libellé livré est traduit, un libellé personnalisé reste tel quel.
import type { ReactNode } from 'react'
import { readableTextColor } from '@/lib/contrast-color'
import { traduirePalier, type NiveauDeRisque } from '@/lib/risk-scale'

/** Couleur du palier (#rrggbb), ou gris si la configuration en porte une invalide. */
export const couleurPalier = (n: Pick<NiveauDeRisque, 'couleur'>): string => (/^#[0-9a-f]{6}$/i.test(n.couleur) ? n.couleur : '#9ca3af')

/** Point de couleur décoratif, toujours à côté du libellé du palier. */
export function PointNiveau({ niveau }: { niveau: Pick<NiveauDeRisque, 'couleur'> }) {
  return <span aria-hidden="true" className="inline-block size-2.5 shrink-0 rounded-full" style={{ backgroundColor: couleurPalier(niveau) }} />
}

/** « 9 · Majeur » par défaut ; `children` : autre formulation, qui doit nommer le palier. */
export default function PastilleNiveau({ niveau, score, trad, title, children }: { niveau: NiveauDeRisque; score?: number | string | null; trad: Record<string, string>; title?: string; children?: ReactNode }) {
  const couleur = couleurPalier(niveau)
  const label = traduirePalier(niveau.label, trad)
  return (
    <span title={title} className="inline-block whitespace-nowrap rounded-full px-2 py-0.5 text-sm font-medium tabular-nums" style={{ backgroundColor: couleur, color: readableTextColor(couleur) }}>
      {children ?? (score != null ? `${score} · ${label}` : label)}
    </span>
  )
}
