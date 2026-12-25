'use client'

import { useId, useState } from 'react'
import Link from 'next/link'
import { Building2, CheckCircle2, Search } from 'lucide-react'
import { useTranslation } from '@/lib/i18n/context'
import ColumnMenu from '@/components/ColumnMenu'
import { BoutonTris, CARTES } from '@/components/tableau-cartes'
import { nextSort, sortRows, type SortState, type SortDir } from '@/lib/table-sort'
import { riskTreatmentHref } from '@/lib/methodes'
import { distinctValues, applyColumnFilters, toggleColumnValue, onlyColumnValue, clearColumnFilter, type ColumnFilters } from '@/lib/table-filter'

// Couleur badge selon score de risque
function niveauColor(score: number) {
  if (score >= 12) return { bg: 'bg-red-100', text: 'text-red-800', border: 'border-red-200', label: 'Critique' }
  if (score >= 8)  return { bg: 'bg-orange-100', text: 'text-orange-800', border: 'border-orange-200', label: 'Élevé' }
  if (score >= 4)  return { bg: 'bg-yellow-100', text: 'text-yellow-800', border: 'border-yellow-200', label: 'Modéré' }
  return { bg: 'bg-green-100', text: 'text-green-800', border: 'border-green-200', label: 'Faible' }
}

export interface RisqueRow {
  analyseId:    string
  analyseNom:   string
  analyseOrg:   string | null
  methode?:     string
  entite?:      string | null  // organisation (multi-org), en vue consolidée uniquement
  risqueId:     string
  nom:          string
  description:  string | null
  gravite:      number
  vraisemblance:number
  niveauRisque: number
  strategie:    string
  niveauResiduel: number | null
  mesuresCount: number
}

interface Props {
  risques:    RisqueRow[]
  total:      number
  colAnalyse: string
  colRisque:  string
  colScore:   string
  colStrategie: string
  colResiduel:  string
  colMesures:   string
  goToAtelier:  string
  noRisks:      string
  searchPh:      string
  countShown:    string
  countShownFor: string
}

export default function RisquesClient({
  risques, total,
  colAnalyse, colRisque, colScore, colStrategie, colResiduel, colMesures,
  goToAtelier, noRisks, searchPh, countShown, countShownFor,
}: Props) {
  const { t } = useTranslation()
  const trL = (l: string) => (t.scaleDefaults as Record<string, string>)[l] ?? l
  const stratLabel = (s: string) => (t.strategyLabels as Record<string, string>)[s] ?? s
  const [search, setSearch] = useState('')
  const [sort, setSort] = useState<SortState | null>(null)
  const onSort = (key: string) => setSort((s) => nextSort(s, key))
  const onSortDir = (key: string, dir: SortDir) => setSort({ key, dir })
  const [colFilters, setColFilters] = useState<ColumnFilters>({})
  const [trisOuverts, setTrisOuverts] = useState(false)
  const enTeteId = useId()
  // Note et palier écrits ensemble : la couleur n'est jamais seule à porter le niveau.
  const niveau = (score: number) => {
    const n = niveauColor(score)
    return <span className="inline-flex flex-wrap items-center gap-x-2 gap-y-0.5"><span className={`rounded-full border px-2 py-0.5 text-sm font-semibold tabular-nums ${n.bg} ${n.text} ${n.border}`}>{score}/16</span><span className="text-sm text-gray-700">{trL(n.label)}</span></span>
  }

  const searched = search.trim()
    ? risques.filter(r =>
        r.nom.toLowerCase().includes(search.toLowerCase()) ||
        r.analyseNom.toLowerCase().includes(search.toLowerCase())
      )
    : risques

  // Tri par rang (score/résiduel numériques) et filtres auto par libellé.
  const accessor = (r: RisqueRow, key: string): unknown => {
    switch (key) {
      case 'analyse': return r.analyseNom
      case 'risque': return r.nom
      case 'score': return r.niveauRisque
      case 'strategie': return stratLabel(r.strategie)
      case 'residuel': return r.niveauResiduel
      case 'mesures': return r.mesuresCount
      default: return ''
    }
  }
  const display = (r: RisqueRow, key: string): unknown => {
    switch (key) {
      case 'analyse': return r.analyseNom
      case 'entite': return r.entite ?? ''
      case 'strategie': return stratLabel(r.strategie)
      default: return ''
    }
  }
  const distinctFor = (key: string) => distinctValues(searched, (r) => display(r, key))
  const colFiltered = applyColumnFilters(searched, colFilters, display)
  const filtered = sort ? sortRows(colFiltered, sort, accessor) : colFiltered
  const onColToggle = (key: string, value: string) => setColFilters((f) => toggleColumnValue(f, key, value, distinctFor(key)))
  const onColOnly = (key: string, value: string) => setColFilters((f) => onlyColumnValue(f, key, value))
  const onColClear = (key: string) => setColFilters((f) => clearColumnFilter(f, key))

  return (
    <>
      {/* Barre de recherche */}
      <div className="mb-4 flex flex-wrap items-center gap-3">
        <div className="relative w-full sm:w-96">
          <span className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-600 pointer-events-none"><Search size={18} aria-hidden="true" /></span>
          <input
            type="search"
            value={search}
            onChange={e => setSearch(e.target.value)}
            placeholder={searchPh}
            aria-label={searchPh}
            className="input pl-9 pr-10 py-2 [&::-webkit-search-cancel-button]:hidden"
          />
          {search && (
            <button
              type="button"
              onClick={() => setSearch('')}
              className="absolute right-1 top-1/2 inline-flex size-8 -translate-y-1/2 items-center justify-center text-gray-600 hover:text-gray-900"
              aria-label={t.a11y.clearSearch}
            >
              <span aria-hidden="true">✕</span>
            </button>
          )}
        </div>
        <BoutonTris ouvert={trisOuverts} onBascule={() => setTrisOuverts(o => !o)} controle={enTeteId} />
      </div>

      {/* Tableau */}
      {filtered.length === 0 ? (
        <div className="card p-12 text-center">
          <div className="mb-3 flex justify-center">{search ? <Search size={40} className="text-gray-500" aria-hidden="true" /> : <CheckCircle2 size={40} className="text-gray-500" aria-hidden="true" />}</div>
          <p className="text-gray-700">
            {search ? t.risques.noMatch.replace('{q}', search) : noRisks}
          </p>
        </div>
      ) : (
        <div className="card">
          <table className={CARTES.table}>
            <thead id={enTeteId} className={CARTES.thead(trisOuverts)}>
              <tr className={CARTES.trEntete}>
                <ColumnMenu label={colAnalyse} sortKey="analyse" sort={sort} onSortCycle={onSort} onSortDir={onSortDir} onSortClear={() => setSort(null)} className={CARTES.th}
                  values={distinctFor('analyse')} allowed={colFilters.analyse} onToggle={onColToggle} onOnly={onColOnly} onClearFilter={onColClear} />
                <ColumnMenu label={colRisque} sortKey="risque" sort={sort} onSortCycle={onSort} onSortDir={onSortDir} onSortClear={() => setSort(null)} className={CARTES.th} />
                <ColumnMenu label={colScore} sortKey="score" sort={sort} onSortCycle={onSort} onSortDir={onSortDir} onSortClear={() => setSort(null)} className={CARTES.th} />
                <ColumnMenu label={colStrategie} sortKey="strategie" sort={sort} onSortCycle={onSort} onSortDir={onSortDir} onSortClear={() => setSort(null)} className={CARTES.th}
                  values={distinctFor('strategie')} allowed={colFilters.strategie} onToggle={onColToggle} onOnly={onColOnly} onClearFilter={onColClear} />
                <ColumnMenu label={colResiduel} sortKey="residuel" sort={sort} onSortCycle={onSort} onSortDir={onSortDir} onSortClear={() => setSort(null)} className={CARTES.th} />
                <ColumnMenu label={colMesures} sortKey="mesures" sort={sort} onSortCycle={onSort} onSortDir={onSortDir} onSortClear={() => setSort(null)} className={CARTES.th} />
                <th className="px-3 py-2 max-lg:hidden" />
              </tr>
            </thead>
            <tbody className={CARTES.tbody}>
              {filtered.map(r => (
                <tr key={r.risqueId} className={`${CARTES.tr} hover:bg-gray-50`}>
                  <td data-libelle={colAnalyse} className={`${CARTES.td} ${CARTES.libelle} ${CARTES.large} max-lg:order-2`}>
                    <span className="block font-medium text-gray-800 wrap-break-word">{r.analyseNom}</span>
                    {r.entite && (
                      <span className="mt-0.5 inline-flex items-center gap-1 rounded-sm bg-gray-100 px-1.5 text-sm text-gray-700">
                        <Building2 size={14} aria-hidden="true" /> {r.entite}
                      </span>
                    )}
                    {r.analyseOrg && <span className="block text-gray-600">{r.analyseOrg}</span>}
                  </td>
                  <td className={`${CARTES.td} ${CARTES.large} max-lg:order-1 lg:max-w-sm`}>
                    <span className="block text-base font-medium text-gray-900 wrap-break-word">{r.nom}</span>
                    {r.description && <span className="mt-0.5 line-clamp-2 text-gray-600" title={r.description}>{r.description}</span>}
                  </td>
                  <td data-libelle={colScore} className={`${CARTES.td} ${CARTES.libelle} max-lg:order-1`}>{niveau(r.niveauRisque)}</td>
                  <td data-libelle={colStrategie} className={`${CARTES.td} ${CARTES.libelle} text-gray-700 max-lg:order-2`}>{stratLabel(r.strategie)}</td>
                  <td data-libelle={colResiduel} className={`${CARTES.td} ${CARTES.libelle} max-lg:order-1`}>{r.niveauResiduel !== null ? niveau(r.niveauResiduel) : <span className="text-gray-600">—</span>}</td>
                  <td data-libelle={colMesures} className={`${CARTES.td} ${CARTES.libelle} text-gray-700 tabular-nums max-lg:order-2`}>{r.mesuresCount}</td>
                  <td className={`${CARTES.td} ${CARTES.large} max-lg:order-3 lg:text-right`}>
                    <Link href={riskTreatmentHref(r.analyseId, r.methode ?? 'EBIOS_RM')} className="inline-flex min-h-6 items-center whitespace-nowrap text-sm font-medium text-ebios-700 hover:underline pointer-coarse:min-h-11">{goToAtelier}</Link>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          <div className="rounded-b-xl border-t border-gray-200 px-4 py-3 text-sm text-gray-600">
            {countShown
              .replace('{shown}', String(filtered.length))
              .replace('{ctx}', search ? countShownFor.replace('{q}', search) : '')
              .replace('{total}', String(total))}
          </div>
        </div>
      )}
    </>
  )
}
