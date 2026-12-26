'use client'

import { useId, useState } from 'react'
import { ListFilter } from 'lucide-react'
import { useTranslation } from '@/lib/i18n/context'
import { taxonomieLabel, type TaxonomieNode } from '@/lib/taxonomie'
import { RISK_STATUTS, RISK_PROVENANCES } from '@/lib/risk-item'
import { FAMILLES_RISQUE_TIC } from '@/lib/famille-risque-tic'
import { activeFilterCount, FAMILLE_TIC_NON_RENSEIGNEE, type RiskFilters } from '@/lib/risk-filters'
import FiltreEntite from '@/components/FiltreEntite'
import type { EntiteRef } from '@/lib/entites'
import { libelleFiltreNiveau, niveauxDeRisque, traduirePalier, type NiveauDeRisque } from '@/lib/risk-scale'

// Barre de filtres partagée (cartographie / pilotage) — pilotée par le parent.
export default function RiskFiltersBar({
  filters, onChange, taxo, tr, processus, entites, referentiel = [], niveaux = niveauxDeRisque(null), onExport,
}: {
  filters: RiskFilters
  onChange: (f: RiskFilters) => void
  taxo: TaxonomieNode[]
  tr: (key: string) => string
  processus: { id: string; nom: string }[]
  entites: string[]
  /** Référentiel des entités : s'il n'est pas vide, le filtre porte sur l'entité liée (sous-entités incluses). */
  referentiel?: EntiteRef[]
  /** Paliers de l'échelle de risque affichée, du plus bas au plus haut (défaut : échelle livrée). */
  niveaux?: NiveauDeRisque[]
  /** Déclenche le téléchargement dans le format demandé. */
  onExport?: (format: 'csv' | 'xlsx' | 'pdf') => void
}) {
  const { t } = useTranslation()
  const f = t.filtres
  const r = t.registre
  const n = activeFilterCount(filters)
  const set = (patch: Partial<RiskFilters>) => onChange({ ...filters, ...patch })
  // Téléphone : les listes se déplient à la demande (toujours visibles à partir de 640 px).
  const [ouvert, setOuvert] = useState(false)
  const id = useId()
  const sel = 'w-full max-w-full min-w-0 truncate px-2 py-1.5 min-h-10 rounded-lg bg-white border border-gray-300 dark:bg-gray-900 dark:border-gray-600 text-sm'

  return (
    <div className="card p-3 mb-5">
      <div className="flex flex-wrap items-center gap-2">
        <button type="button" aria-expanded={ouvert} aria-controls={id} onClick={() => setOuvert(o => !o)}
          className="btn-secondary inline-flex min-h-11 items-center gap-2 text-sm sm:hidden">
          <ListFilter size={16} aria-hidden="true" /> {f.title}{n > 0 && ` (${n})`}
        </button>
        <span className="hidden text-sm font-semibold text-gray-700 sm:inline dark:text-gray-200">{f.title}{n > 0 && ` (${n})`}</span>
        {n > 0 && <button type="button" onClick={() => onChange({ mode: filters.mode })} className="min-h-6 text-sm text-gray-600 hover:text-gray-800 underline pointer-coarse:min-h-11">{f.reset}</button>}
        {onExport && (
          <div className="ml-auto flex flex-wrap items-center gap-1.5">
            <span className="text-sm text-gray-600 dark:text-gray-300">{f.exportLabel}</span>
            <button type="button" onClick={() => onExport('csv')} className="btn-secondary px-3 py-1 text-sm pointer-coarse:min-h-11">{f.csv}</button>
            <button type="button" onClick={() => onExport('xlsx')} className="btn-secondary px-3 py-1 text-sm pointer-coarse:min-h-11">{f.xlsx}</button>
            <button type="button" onClick={() => onExport('pdf')} className="btn-secondary px-3 py-1 text-sm pointer-coarse:min-h-11">{f.pdf}</button>
          </div>
        )}
      </div>
      <div id={id} className={`mt-2 grid gap-2 sm:grid-cols-2 lg:grid-cols-4 ${ouvert ? '' : 'max-sm:hidden'}`}>
        <select value={filters.taxonomieCode ?? ''} onChange={e => set({ taxonomieCode: e.target.value || null })} className={sel} aria-label={r.colCategory}>
          <option value="">{f.allCategories}</option>
          {taxo.filter(x => x.actif !== false).map(x => <option key={x.code} value={x.code}>{taxonomieLabel(x, tr)}</option>)}
        </select>

        <select value={filters.processusId ?? ''} onChange={e => set({ processusId: e.target.value || null })} className={sel} aria-label={r.colProcess}>
          <option value="">{f.allProcesses}</option>
          {processus.map(p => <option key={p.id} value={p.id}>{p.nom}</option>)}
        </select>

        {referentiel.length > 0
          ? <div className="min-w-0 [&>span]:w-full [&_select]:min-h-10 [&_select]:w-full [&_select]:rounded-lg"><FiltreEntite entites={referentiel} valeur={filters.entiteId ?? ''} sousEntites={filters.sousEntites !== false}
              onChange={(entiteId, sous) => set({ entite: null, entiteId: entiteId || null, sousEntites: sous })} /></div>
          : <select value={filters.entite ?? ''} onChange={e => set({ entite: e.target.value || null })} className={sel} aria-label={f.allEntities}>
              <option value="">{f.allEntities}</option>
              {entites.map(e => <option key={e} value={e}>{e}</option>)}
            </select>}

        <select value={filters.statut ?? ''} onChange={e => set({ statut: e.target.value || null })} className={sel} aria-label={r.colStatut}>
          <option value="">{f.allStatuses}</option>
          {RISK_STATUTS.map(s => <option key={s} value={s}>{(r.statuts as Record<string, string>)[s] ?? s}</option>)}
        </select>

        <select value={filters.niveau ?? ''} onChange={e => set({ niveau: e.target.value || null })} className={sel} aria-label={f.allLevels}>
          <option value="">{f.allLevels}</option>
          {[...niveaux].reverse().map(x => <option key={x.rang} value={String(x.rang)}>{traduirePalier(x.label, t.niveauxRisque)}</option>)}
          {/* Ancien lien (?niveau=eleve…) : le filtre reçu reste visible. */}
          {filters.niveau && !/^(\d+|nonCote)$/.test(filters.niveau) && <option value={filters.niveau}>{libelleFiltreNiveau(filters.niveau, niveaux, t.niveauxRisque)}</option>}
          <option value="nonCote">{f.levels.nonCote}</option>
        </select>

        <select value={filters.familleTic ?? ''} onChange={e => set({ familleTic: e.target.value || null })} className={sel} aria-label={f.familleTic}>
          <option value="">{f.allFamilies}</option>
          {FAMILLES_RISQUE_TIC.map(c => <option key={c} value={c}>{(r.familleTic.codes as Record<string, string>)[c] ?? c}</option>)}
          <option value={FAMILLE_TIC_NON_RENSEIGNEE}>{f.familyNone}</option>
        </select>

        <select value={filters.provenance ?? ''} onChange={e => set({ provenance: e.target.value || null })} className={sel} aria-label={f.origin}>
          <option value="">{f.allOrigins}</option>
          {RISK_PROVENANCES.map(p => <option key={p} value={p}>{(f.origins as Record<string, string>)[p] ?? p}</option>)}
        </select>
      </div>
    </div>
  )
}
