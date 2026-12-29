import Link from 'next/link'
import Illustration from '@/components/ui/Illustration'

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
export default function ConformiteHeatmap({ rows, refs, orgCol, emptyLabel, emptyHref, emptyCta, hrefFor, pdfHrefFor, pptxHrefFor, viewHrefFor, cellTitleFor, soaRefusFor, soaRefusLabel, exportAria }: {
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
  /** Nom accessible d'un export, avec {format}, {ref} et {org}. */
  exportAria?: string
}) {
  const nomExport = (format: string, ref: string, org: string) => exportAria?.replace('{format}', format).replace('{ref}', ref).replace('{org}', org)
  const lien = 'inline-flex min-h-6 items-center px-1 underline underline-offset-2 hover:text-gray-900 pointer-coarse:min-h-11 dark:hover:text-gray-100'
  if (rows.length === 0 || refs.length === 0) {
    return (
      <div className="py-6 text-center text-base text-gray-600">
        <Illustration id="V20" />
        <p>{emptyLabel}</p>
        {emptyHref && emptyCta && (
          <Link href={emptyHref} className="inline-block mt-3 text-ebios-700 font-medium hover:underline">{emptyCta} →</Link>
        )}
      </div>
    )
  }
  // Téléphone : une carte par organisation, chaque référentiel nommé sur sa ligne. Au-delà : tableau pleine largeur.
  return (
    <div className="sm:overflow-x-auto">
      <table className="w-full text-base max-sm:block">
        <thead className="max-sm:hidden">
          <tr>
            <th scope="col" className="px-3 py-2 text-left align-bottom text-sm font-semibold text-gray-600">{orgCol}</th>
            {refs.map(r => (
              <th key={r.id} scope="col" className="min-w-28 px-2 py-2 text-center align-bottom text-sm font-semibold leading-tight text-gray-600">{r.nom}</th>
            ))}
          </tr>
        </thead>
        <tbody className="max-sm:block">
          {rows.map(row => (
            <tr key={row.orgId} className="border-t border-gray-200 max-sm:block max-sm:py-3 max-sm:first:border-t-0">
              <th scope="row" className="py-3 pr-3 text-left font-semibold text-gray-900 wrap-break-word max-sm:block" style={{ paddingLeft: `${12 + row.depth * 16}px` }}>
                {row.depth > 0 && <span className="mr-1 text-gray-500" aria-hidden="true">└</span>}
                {row.nom}
              </th>
              {refs.map(r => {
                const c = row.cells[r.id]
                return (
                  <td key={r.id} className="px-2 py-3 text-center align-top max-sm:flex max-sm:items-center max-sm:justify-between max-sm:gap-3 max-sm:text-left">
                    <span className="min-w-0 text-sm text-gray-700 wrap-break-word sm:hidden">{r.nom}</span>
                    {c ? (
                      <div className="inline-flex shrink-0 flex-col items-center gap-1">
                        {/* Toute la pastille est cliquable (ouvre le socle) */}
                        <Link
                          href={viewHrefFor ? viewHrefFor(row.orgId, r.id) : hrefFor ? hrefFor(row.orgId, r.id) : '/analyses'}
                          title={cellTitleFor ? cellTitleFor(c) : `${c.evalues}/${c.total}`}
                          className={`flex flex-col items-center justify-center rounded-md px-3 py-2 min-w-24 leading-tight cursor-pointer transition hover:ring-2 hover:ring-gray-400/50 hover:shadow-xs focus:outline-hidden focus-visible:ring-2 focus-visible:ring-gray-500 ${cellStyle(c.taux)}`}
                        >
                          <span className="text-lg font-bold">{c.taux}%</span>
                          <span className="mt-0.5 text-sm">{c.evalues}/{c.total}</span>
                        </Link>
                        {pdfHrefFor && soaRefusFor?.(row.orgId) && (
                          <span className="cursor-help text-sm text-gray-600" title={soaRefusFor(row.orgId) ?? undefined}>{soaRefusLabel ?? 'SoA'}</span>
                        )}
                        {pdfHrefFor && !soaRefusFor?.(row.orgId) && (
                          <span className="flex gap-2 text-sm text-gray-600">
                            <Link prefetch={false} href={hrefFor ? hrefFor(row.orgId, r.id) : '/analyses'} aria-label={nomExport('CSV', r.nom, row.nom)} className={lien}>CSV</Link>
                            <Link prefetch={false} href={pdfHrefFor(row.orgId, r.id)} aria-label={nomExport('PDF', r.nom, row.nom)} className={lien}>PDF</Link>
                            {pptxHrefFor && <Link prefetch={false} href={pptxHrefFor(row.orgId, r.id)} aria-label={nomExport('PPTX', r.nom, row.nom)} className={lien}>PPTX</Link>}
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
