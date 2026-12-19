import Link from 'next/link'

export interface HeatmapCell { taux: number; orgCount: number; evalues: number; total: number }
export interface HeatmapRow { orgId: string; nom: string; depth: number; cells: Record<string, HeatmapCell | undefined> }
export interface HeatmapRef { id: string; nom: string }

/** Couleur de fond d'une cellule selon le taux de conformité. */
function cellStyle(taux: number): string {
  if (taux >= 80) return 'bg-green-100 text-green-800'
  if (taux >= 60) return 'bg-lime-100 text-lime-800'
  if (taux >= 40) return 'bg-amber-100 text-amber-800'
  if (taux >= 20) return 'bg-orange-100 text-orange-800'
  return 'bg-red-100 text-red-800'
}

/**
 * Heatmap de conformité : lignes = organisations (indentées selon l'arbre),
 * colonnes = référentiels, cellules = taux agrégé (roll-up sous-arbre).
 * Présentational — libellés fournis par l'appelant.
 */
export default function ConformiteHeatmap({ rows, refs, orgCol, emptyLabel, emptyHref, emptyCta, hrefFor, pdfHrefFor, pptxHrefFor, viewHrefFor, cellTitleFor, soaRefusFor, soaRefusLabel }: {
  rows: HeatmapRow[]
  refs: HeatmapRef[]
  orgCol: string
  emptyLabel: string
  /** Lien actionnable affiché sous le message vide (ex. /configuration). */
  emptyHref?: string
  /** Libellé du bouton d'action de l'état vide. */
  emptyCta?: string
  /** Lien d'export CSV (SoA). Utilisé par le petit lien « CSV ». */
  hrefFor?: (orgId: string, refId: string) => string
  /** Lien secondaire d'export PDF (SoA formelle). Optionnel. */
  pdfHrefFor?: (orgId: string, refId: string) => string
  /** Lien d'export PPTX (support de présentation). Optionnel. */
  pptxHrefFor?: (orgId: string, refId: string) => string
  /** Lien principal du taux (clic sur la case) — ex. ouvrir le socle. */
  viewHrefFor?: (orgId: string, refId: string) => string
  /** Infobulle d'une case (traduite par l'appelant). Défaut : « évalués/total ». */
  cellTitleFor?: (c: HeatmapCell) => string
  /**
   * Arbitrage 1.0.6 : motif (traduit) du refus de télécharger la SoA de l'organisation, null = permis. Même règle que
   * l'API (`motifRefusSoa`) : les liens sont alors masqués et le motif s'affiche au survol.
   */
  soaRefusFor?: (orgId: string) => string | null
  /** Libellé discret affiché à la place des liens refusés (ex. « SoA »). */
  soaRefusLabel?: string
}) {
  if (rows.length === 0 || refs.length === 0) {
    return (
      <div className="text-sm text-gray-500">
        <p className="italic">{emptyLabel}</p>
        {emptyHref && emptyCta && (
          <Link href={emptyHref} className="inline-block mt-2 text-ebios-600 dark:text-ebios-300 font-medium hover:underline">{emptyCta} →</Link>
        )}
      </div>
    )
  }
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-sm border-separate border-spacing-1">
        <thead>
          <tr>
            <th className="text-left px-2 py-1 text-xs font-semibold text-gray-500 uppercase tracking-wide">{orgCol}</th>
            {refs.map(r => (
              <th key={r.id} style={{ width: 108 }} className="px-2 py-1 text-xs font-semibold text-gray-500 text-center align-bottom whitespace-normal leading-tight">{r.nom}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map(row => (
            <tr key={row.orgId}>
              <td className="px-2 py-1 font-medium text-gray-800 whitespace-nowrap" style={{ paddingLeft: `${8 + row.depth * 16}px` }}>
                {row.depth > 0 && <span className="text-gray-300 mr-1" aria-hidden="true">└</span>}
                {row.nom}
              </td>
              {refs.map(r => {
                const c = row.cells[r.id]
                return (
                  <td key={r.id} style={{ width: 108 }} className="text-center align-top px-1 py-1">
                    {c ? (
                      <div className="inline-flex flex-col items-center gap-1">
                        {/* Toute la pastille est cliquable (ouvre le socle) */}
                        <Link
                          href={viewHrefFor ? viewHrefFor(row.orgId, r.id) : hrefFor ? hrefFor(row.orgId, r.id) : '/analyses'}
                          title={cellTitleFor ? cellTitleFor(c) : `${c.evalues}/${c.total}`}
                          className={`flex flex-col items-center justify-center rounded-md px-3 py-2 min-w-[72px] leading-tight cursor-pointer transition hover:ring-2 hover:ring-gray-400/50 hover:shadow-xs focus:outline-hidden focus-visible:ring-2 focus-visible:ring-gray-500 ${cellStyle(c.taux)}`}
                        >
                          <span className="text-base font-bold">{c.taux}%</span>
                          <span className="text-[10px] mt-0.5">{c.evalues}/{c.total}</span>
                        </Link>
                        {pdfHrefFor && soaRefusFor?.(row.orgId) && (
                          <span className="text-[9px] text-gray-600 cursor-help" title={soaRefusFor(row.orgId) ?? undefined}>{soaRefusLabel ?? 'SoA'}</span>
                        )}
                        {pdfHrefFor && !soaRefusFor?.(row.orgId) && (
                          <span className="text-[9px] flex gap-2 text-gray-600">
                            <Link prefetch={false} href={hrefFor ? hrefFor(row.orgId, r.id) : '/analyses'} className="underline hover:text-gray-900 dark:hover:text-gray-100">CSV</Link>
                            <Link prefetch={false} href={pdfHrefFor(row.orgId, r.id)} className="underline hover:text-gray-900 dark:hover:text-gray-100">PDF</Link>
                            {pptxHrefFor && <Link prefetch={false} href={pptxHrefFor(row.orgId, r.id)} className="underline hover:text-gray-900 dark:hover:text-gray-100">PPTX</Link>}
                          </span>
                        )}
                      </div>
                    ) : (
                      <span className="text-gray-500">—</span>
                    )}
                  </td>
                )
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}
