'use client'

import { useEffect, useMemo, useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { AlertTriangle, Building2, Handshake, Search, Shuffle, ScrollText } from 'lucide-react'
import { useTranslation } from '@/lib/i18n/context'
import type { EcosystemZone } from '@/lib/ecosystem-radar'
import { suggestTierDuplicates, tierGroupSignature, type ConsolidatedTier } from '@/lib/tiers'

// Clé de persistance (par navigateur) des groupes de doublons « ignorés ».
const IGNORED_DUPS_LS_KEY = 'acra:tiers:ignoredDups'
import ConfirmDialog from '@/components/ConfirmDialog'
import ColumnMenu from '@/components/ColumnMenu'
import { nextSort, sortRows, type SortState, type SortDir } from '@/lib/table-sort'
import { distinctValues, applyColumnFilters, toggleColumnValue, onlyColumnValue, clearColumnFilter, type ColumnFilters } from '@/lib/table-filter'

export interface TiersRow {
  id:          string
  analyseId:   string
  analyseNom:  string
  analyseOrg:  string | null
  entite?:     string | null  // organisation (multi-org), en vue consolidée uniquement
  nom:         string
  type:        string
  description: string | null
  exposition:  number
  fiabilite:   number
  dependance?:  number
  penetration?: number
  maturite?:    number
  confiance?:   number
  menace:      number
  zone:        EcosystemZone
  critique?:   boolean
}

// Couleurs de zone (alignées sur le radar d'écosystème — 3 zones : danger=orange, contrôle=jaune, veille=vert)
const ZONE_STYLE: Record<EcosystemZone, { badge: string; dot: string }> = {
  danger:   { badge: 'bg-orange-100 text-orange-700 border-orange-200', dot: 'bg-orange-500' },
  controle: { badge: 'bg-yellow-100 text-yellow-700 border-yellow-200', dot: 'bg-yellow-500' },
  veille:   { badge: 'bg-green-100 text-green-700 border-green-200',     dot: 'bg-green-500' },
}

type TierRow = ConsolidatedTier & { estTic?: boolean; ticCriticite?: string | null }

export default function TiersClient({ tiers, canMerge = false }: { tiers: TierRow[]; canMerge?: boolean }) {
  const { t, locale } = useTranslation()
  const router = useRouter()
  const [search, setSearch] = useState('')
  const [zone, setZone] = useState<EcosystemZone | 'all'>('all')
  const [onlyCritique, setOnlyCritique] = useState(false)
  const [sort, setSort] = useState<SortState | null>(null)
  const onSort = (key: string) => setSort((s) => nextSort(s, key))
  const onSortDir = (key: string, dir: SortDir) => setSort({ key, dir })
  const [colFilters, setColFilters] = useState<ColumnFilters>({})
  const critiqueCount = useMemo(() => tiers.filter(x => x.critique).length, [tiers])
  // Doublons potentiels (lecture seule) : tiers au nom proche à harmoniser.
  const dupGroups = useMemo(() => suggestTierDuplicates(tiers), [tiers])

  // Groupes « ignorés » par l'utilisateur (persistés en localStorage, par signature
  // stable). Un groupe ignoré ne réapparaît que si sa composition change.
  const [ignoredSigs, setIgnoredSigs] = useState<string[]>([])
  const [showIgnored, setShowIgnored] = useState(false)
  useEffect(() => {
    try {
      const raw = localStorage.getItem(IGNORED_DUPS_LS_KEY)
      if (raw) setIgnoredSigs(JSON.parse(raw))
    } catch { /* localStorage indisponible → pas de persistance */ }
  }, [])
  function persistIgnored(next: string[]) {
    setIgnoredSigs(next)
    try { localStorage.setItem(IGNORED_DUPS_LS_KEY, JSON.stringify(next)) } catch { /* noop */ }
  }
  const ignoredSet = useMemo(() => new Set(ignoredSigs), [ignoredSigs])
  const visibleDups = useMemo(() => dupGroups.filter(g => !ignoredSet.has(tierGroupSignature(g))), [dupGroups, ignoredSet])
  const ignoredDups = useMemo(() => dupGroups.filter(g => ignoredSet.has(tierGroupSignature(g))), [dupGroups, ignoredSet])

  // Fusion (étape 2b) : nom cible choisi par groupe (clé = signature) + confirmation.
  const defaultTarget = (g: ConsolidatedTier[]) => g.map(x => x.nom).reduce((a, b) => (b.length < a.length ? b : a))
  const [mergeTarget, setMergeTarget] = useState<Record<string, string>>({})
  const [confirmSig, setConfirmSig] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [mergeMsg, setMergeMsg] = useState<string | null>(null)

  async function runMerge(sig: string) {
    const g = dupGroups.find(x => tierGroupSignature(x) === sig)
    if (!g) return
    const cible = mergeTarget[sig] ?? defaultTarget(g)
    setBusy(true)
    setMergeMsg(null)
    try {
      const res = await fetch('/api/tiers/merge', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ noms: g.map(x => x.nom), cible }),
      })
      if (res.ok) {
        const d = await res.json() as { renamed: number; blocked: number }
        // Aucun renommage possible : les doublons sont dans des analyses finalisées
        // (soumises/approuvées/terminées), non modifiables → message explicite.
        setMergeMsg(
          d.renamed === 0 && d.blocked > 0
            ? t.tiers.mergeBlocked.replace('{b}', String(d.blocked))
            : t.tiers.mergeDone.replace('{n}', String(d.renamed)).replace('{b}', String(d.blocked))
        )
        router.refresh()
      } else {
        setMergeMsg(t.tiers.mergeError)
      }
    } catch {
      setMergeMsg(t.tiers.mergeError)
    } finally {
      setBusy(false)
      setConfirmSig(null)
    }
  }

  const ppTypes = t.workshop.a3.ppTypes as Record<string, string>
  const radar = t.workshop.a3.radar
  const zoneLabel: Record<EcosystemZone, string> = {
    danger: radar.zoneDanger, controle: radar.zoneControle, veille: radar.zoneVeille,
  }

  const counts = useMemo(() => ({
    all:      tiers.length,
    danger:   tiers.filter(x => x.zone === 'danger').length,
    controle: tiers.filter(x => x.zone === 'controle').length,
    veille:   tiers.filter(x => x.zone === 'veille').length,
  }), [tiers])

  const filtered = useMemo(() => {
    const q = search.toLowerCase().trim()
    return tiers.filter(x => {
      if (onlyCritique && !x.critique) return false
      if (zone !== 'all' && x.zone !== zone) return false
      if (!q) return true
      return x.nom.toLowerCase().includes(q)
        || x.analyses.some(a => a.analyseNom.toLowerCase().includes(q))
        || (ppTypes[x.type] ?? x.type).toLowerCase().includes(q)
    })
  }, [tiers, search, zone, onlyCritique, ppTypes])

  // Tri de colonnes (menace par valeur, zone par sévérité, type par libellé).
  const ZONE_RANK: Record<string, number> = { danger: 0, controle: 1, veille: 2 }
  const tierAccessor = (x: TierRow, key: string): unknown => {
    switch (key) {
      case 'nom': return x.nom
      case 'type': return ppTypes[x.type] ?? x.type
      case 'analyse': return x.analyses?.[0]?.analyseNom
      case 'menace': return x.menace
      case 'zone': return ZONE_RANK[x.zone] ?? 9
      default: return ''
    }
  }
  // Libellé affiché d'une colonne (base des filtres auto « façon tableur »).
  const tierDisplay = (x: TierRow, key: string): unknown => {
    switch (key) {
      case 'type': return ppTypes[x.type] ?? x.type
      case 'analyse': return x.analyses?.[0]?.analyseNom ?? ''
      case 'zone': return zoneLabel[x.zone]
      default: return ''
    }
  }
  const distinctTier = (key: string) => distinctValues(filtered, (x) => tierDisplay(x, key))
  const colFiltered = applyColumnFilters(filtered, colFilters, tierDisplay)
  const shown = sort ? sortRows(colFiltered, sort, tierAccessor) : colFiltered
  const onColToggle = (key: string, value: string) => setColFilters((f) => toggleColumnValue(f, key, value, distinctTier(key)))
  const onColOnly = (key: string, value: string) => setColFilters((f) => onlyColumnValue(f, key, value))
  const onColClear = (key: string) => setColFilters((f) => clearColumnFilter(f, key))

  const filters: { key: EcosystemZone | 'all'; label: string; count: number; active: string }[] = [
    { key: 'all',      label: t.tiers.filterAll, count: counts.all,      active: 'bg-gray-100 text-gray-800' },
    { key: 'danger',   label: radar.zoneDanger,  count: counts.danger,   active: 'bg-orange-100 text-orange-800' },
    { key: 'controle', label: radar.zoneControle, count: counts.controle, active: 'bg-yellow-100 text-yellow-800' },
    { key: 'veille',   label: radar.zoneVeille,  count: counts.veille,   active: 'bg-green-100 text-green-800' },
  ]

  // Ordre des colonnes : les analyses liées juste après leur tiers. Dernière colonne : menu ouvert vers la gauche.
  const colonnes: { key: string; label: string; filtre?: boolean; className: string }[] = [
    { key: 'nom', label: t.tiers.colTiers, className: 'text-left' },
    { key: 'analyse', label: t.tiers.colAnalyse, filtre: true, className: 'text-left' },
    { key: 'type', label: t.tiers.colType, filtre: true, className: 'text-left' },
    { key: 'menace', label: radar.menaceLabel, className: 'hidden text-right md:table-cell' },
    { key: 'zone', label: t.tiers.colZone, filtre: true, className: 'text-left [&>.absolute]:right-0 [&>.absolute]:left-auto' },
  ]
  const nombre = (n: number) => n.toLocaleString(locale, { minimumFractionDigits: 2, maximumFractionDigits: 2 })

  // Contenus communs aux cartes (petit écran) et au tableau.
  const pastilleZone = (z: EcosystemZone) => (
    <span className={`inline-flex shrink-0 items-center gap-1.5 rounded-full border px-2.5 py-1 text-sm font-medium ${ZONE_STYLE[z].badge}`}>
      <span className={`h-1.5 w-1.5 rounded-full ${ZONE_STYLE[z].dot}`} aria-hidden="true" />{zoneLabel[z]}
    </span>
  )
  const nomTier = (x: TierRow) => (
    <>
      <div className="text-base font-medium text-gray-900 wrap-break-word">
        {x.critique && <span className="mr-1 text-amber-500" role="img" aria-label={t.workshop.a3.ppCritiqueLabel} title={t.workshop.a3.ppCritiqueLabel}>★</span>}{x.nom}
      </div>
      {x.occurrences > 1 && <div className="mt-0.5 text-sm text-gray-600">{x.occurrences} {t.tiers.occurrences}</div>}
      {x.estTic && (
        <span className="mt-1 inline-flex items-center gap-1 rounded-full border border-sky-200 bg-sky-100 px-2 py-0.5 text-sm font-medium text-sky-800" title={t.tiers.ticBadgeHint}>
          <ScrollText size={14} aria-hidden="true" /> {t.tiers.ticBadge}
        </span>
      )}
    </>
  )
  const analysesLiees = (x: TierRow) => (
    <ul className="flex flex-wrap gap-x-4 gap-y-1">
      {x.analyses.map(a => (
        <li key={a.analyseId} className="text-sm text-gray-600">
          <Link href={`/analyses/${a.analyseId}/atelier/3`} className="inline-flex min-h-6 items-center text-ebios-700 hover:underline pointer-coarse:min-h-11"
            title={`${zoneLabel[a.zone]} · ${radar.menaceLabel} ${nombre(a.menace)}`}>{a.analyseNom}</Link>
          {/* Zone de l'analyse en toutes lettres seulement si elle diffère de celle du tiers. */}
          {a.zone !== x.zone && <span className="ml-1">({zoneLabel[a.zone]})</span>}
          {a.entite && <span className="ml-1 inline-flex items-center gap-1 rounded-sm bg-slate-100 px-1.5 text-slate-700"><Building2 size={12} aria-hidden="true" /> {a.entite}</span>}
        </li>
      ))}
    </ul>
  )

  return (
    <div>
      {/* Filtres par zone */}
      <div className="flex flex-wrap gap-2 mb-4">
        <span className="w-full self-center text-sm font-medium text-gray-600 sm:w-auto">{t.tiers.zoneLabel}</span>
        {filters.map(f => (
          <button
            key={f.key}
            type="button"
            onClick={() => setZone(f.key)}
            aria-pressed={zone === f.key}
            className={`rounded-lg border px-3 py-1.5 text-sm font-medium transition-colors pointer-coarse:min-h-11 ${zone === f.key ? `${f.active} border-gray-400` : 'border-gray-200 bg-white text-gray-700 hover:border-gray-400'}`}
          >
            {f.label} <span className="text-gray-600">({f.count})</span>
          </button>
        ))}
        {/* Filtre indépendant : uniquement les tiers critiques */}
        <button
          type="button"
          onClick={() => setOnlyCritique(v => !v)}
          aria-pressed={onlyCritique}
          className={`rounded-lg border px-3 py-1.5 text-sm font-medium transition-colors pointer-coarse:min-h-11 ${onlyCritique ? 'border-gray-400 bg-amber-100 text-amber-800' : 'border-gray-200 bg-white text-gray-700 hover:border-gray-400'}`}
        >
          <span className="text-amber-500" aria-hidden="true">★</span> {t.tiers.filterCritique} <span className="text-gray-600">({critiqueCount})</span>
        </button>
      </div>

      {/* Recherche */}
      <input
        type="text"
        value={search}
        onChange={e => setSearch(e.target.value)}
        placeholder={t.tiers.searchPh}
        aria-label={t.tiers.searchPh}
        className="input mb-4 w-full text-base"
      />

      {/* Résultat de la fusion : hors du panneau, qui disparaît quand il ne reste plus de doublon. */}
      {mergeMsg && <p className="mb-4 rounded-lg border border-gray-200 bg-white px-3 py-2 text-sm text-gray-800" role="status">{mergeMsg}</p>}

      {/* Doublons potentiels : suggestion + fusion optionnelle (étape 2b) + ignorer */}
      {visibleDups.length > 0 && (
        <div className="mb-4 rounded-lg border border-amber-200 bg-amber-50 p-4">
          <p className="text-base font-semibold text-amber-900"><AlertTriangle size={15} className="inline align-[-0.15em] mr-1 text-amber-600" aria-hidden="true" /> {t.tiers.dupHintTitle} ({visibleDups.length})</p>
          <p className="mt-1 text-sm text-amber-800">{t.tiers.dupHintText}</p>
          <ul className="mt-2 space-y-2">
            {visibleDups.map(g => {
              const sig = tierGroupSignature(g)
              return (
              <li key={sig} className="flex flex-wrap items-center gap-x-3 gap-y-2 text-sm text-amber-900">
                <span className="font-medium">{g.map(x => x.nom).join('  ·  ')}</span>
                <span className="inline-flex max-w-full flex-wrap items-center gap-2">
                  {canMerge && (
                    <>
                      <label className="sr-only" htmlFor={`merge-target-${sig}`}>{t.tiers.mergeTo}</label>
                      <select
                        id={`merge-target-${sig}`}
                        value={mergeTarget[sig] ?? defaultTarget(g)}
                        onChange={e => setMergeTarget(m => ({ ...m, [sig]: e.target.value }))}
                        disabled={busy}
                        className="min-h-8 max-w-full rounded-sm border border-amber-300 bg-white px-2 py-1 text-sm text-amber-900 pointer-coarse:min-h-11"
                      >
                        {g.map(x => <option key={x.key} value={x.nom}>{x.nom}</option>)}
                      </select>
                      <button
                        type="button"
                        onClick={() => setConfirmSig(sig)}
                        disabled={busy}
                        className="min-h-8 rounded-sm bg-amber-700 px-3 py-1 text-sm font-medium text-white hover:bg-amber-800 disabled:opacity-50 pointer-coarse:min-h-11"
                      >
                        {t.tiers.mergeBtn}
                      </button>
                    </>
                  )}
                  <button
                    type="button"
                    onClick={() => persistIgnored([...ignoredSigs, sig])}
                    className="min-h-8 rounded-sm border border-amber-300 bg-white px-3 py-1 text-sm font-medium text-amber-800 hover:bg-amber-100 pointer-coarse:min-h-11"
                  >
                    {t.tiers.dupIgnore}
                  </button>
                </span>
              </li>
              )
            })}
          </ul>
          {ignoredDups.length > 0 && (
            <div className="mt-2 border-t border-amber-200 pt-2">
              <button
                type="button"
                onClick={() => setShowIgnored(v => !v)}
                aria-expanded={showIgnored}
                className="min-h-6 text-sm text-amber-800 underline hover:text-amber-900 pointer-coarse:min-h-11"
              >
                {ignoredDups.length} {t.tiers.dupIgnoredCount} — {showIgnored ? t.tiers.dupHideIgnored : t.tiers.dupShowIgnored}
              </button>
              {showIgnored && (
                <ul className="mt-1.5 space-y-1">
                  {ignoredDups.map(g => {
                    const sig = tierGroupSignature(g)
                    return (
                      <li key={sig} className="flex flex-wrap items-center gap-2 text-sm text-amber-800">
                        <span className="line-through">{g.map(x => x.nom).join('  ·  ')}</span>
                        <button
                          type="button"
                          onClick={() => persistIgnored(ignoredSigs.filter(s => s !== sig))}
                          className="min-h-6 underline hover:text-amber-900 pointer-coarse:min-h-11"
                        >
                          {t.tiers.dupRestore}
                        </button>
                      </li>
                    )
                  })}
                </ul>
              )}
            </div>
          )}
        </div>
      )}

      {/* Aucun doublon visible mais des groupes ignorés : accès à la restauration */}
      {visibleDups.length === 0 && ignoredDups.length > 0 && (
        <div className="mb-4 text-sm text-gray-600">
          <button type="button" aria-expanded={showIgnored} onClick={() => setShowIgnored(v => !v)} className="min-h-6 underline hover:text-gray-900 pointer-coarse:min-h-11">
            {ignoredDups.length} {t.tiers.dupIgnoredCount} — {showIgnored ? t.tiers.dupHideIgnored : t.tiers.dupShowIgnored}
          </button>
          {showIgnored && (
            <ul className="mt-1.5 space-y-1">
              {ignoredDups.map(g => {
                const sig = tierGroupSignature(g)
                return (
                  <li key={sig} className="flex flex-wrap items-center gap-2">
                    <span className="line-through">{g.map(x => x.nom).join('  ·  ')}</span>
                    <button type="button" onClick={() => persistIgnored(ignoredSigs.filter(s => s !== sig))} className="min-h-6 underline hover:text-gray-900 pointer-coarse:min-h-11">
                      {t.tiers.dupRestore}
                    </button>
                  </li>
                )
              })}
            </ul>
          )}
        </div>
      )}

      {confirmSig !== null && dupGroups.find(x => tierGroupSignature(x) === confirmSig) && (
        <ConfirmDialog
          variant="warning"
          icon={<Shuffle size={22} aria-hidden="true" />}
          title={t.tiers.mergeConfirmTitle}
          message={t.tiers.mergeConfirmMsg.replace('{cible}', mergeTarget[confirmSig] ?? defaultTarget(dupGroups.find(x => tierGroupSignature(x) === confirmSig)!))}
          confirmLabel={t.tiers.mergeBtn}
          onConfirm={() => runMerge(confirmSig)}
          onCancel={() => setConfirmSig(null)}
        />
      )}

      {filtered.length === 0 ? (
        <div className="card p-10 text-center">
          <div className="mb-3 flex justify-center">{search || zone !== 'all' || onlyCritique ? <Search size={40} className="text-gray-300" aria-hidden="true" /> : <Handshake size={40} className="text-gray-300" aria-hidden="true" />}</div>
          <p className="text-gray-600">{search || zone !== 'all' || onlyCritique ? t.tiers.noMatch : t.tiers.noTiers}</p>
        </div>
      ) : (
        <>
          <p className="text-sm text-gray-600">{filtered.length} / {tiers.length} {t.tiers.countLabel}</p>
          <p className="mb-3 text-sm text-gray-600">{t.workshop.a3.radar.multiLegend}</p>
          {/* Petit écran : les tris des en-têtes de colonnes, sans le tableau. */}
          <label className="mb-3 block text-sm text-gray-700 sm:hidden">{t.tiers.trierPar}
            <select aria-label={t.tiers.trierPar} className="input mt-1 block w-full text-base" value={sort ? `${sort.key}:${sort.dir}` : ''}
              onChange={e => { const [key, dir] = e.target.value.split(':'); setSort(key ? { key, dir: dir as SortDir } : null) }}>
              <option value="">{t.table.sortNone}</option>
              {colonnes.flatMap(c => [<option key={`${c.key}:asc`} value={`${c.key}:asc`}>{c.label} — {t.table.sortAsc}</option>, <option key={`${c.key}:desc`} value={`${c.key}:desc`}>{c.label} — {t.table.sortDesc}</option>])}
            </select>
          </label>
          <div data-testid="tiers-mobile-list" className="space-y-3 sm:hidden">
            {shown.map(x => (
              <div key={x.key} className="card p-4">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">{nomTier(x)}<div className="mt-0.5 text-sm text-gray-600">{ppTypes[x.type] ?? x.type}</div></div>
                  {pastilleZone(x.zone)}
                </div>
                <div className="mt-2 text-sm text-gray-600">{radar.menaceLabel} <strong className="text-gray-900">{nombre(x.menace)}</strong> · {t.workshop.a3.ppExpLabel} {x.exposition} · {t.workshop.a3.ppFiabLabel} {x.fiabilite}</div>
                <div className="mt-2">{analysesLiees(x)}</div>
              </div>
            ))}
          </div>
          {/* Pas d'« overflow-hidden » : il rognait le menu de tri et de filtre des colonnes quand la liste est courte. */}
          <div data-testid="tiers-desktop-table" className="hidden card sm:block">
            <table className="w-full text-sm">
              <thead className="border-b border-gray-200">
                <tr>
                  {colonnes.map(c => (
                    <ColumnMenu key={c.key} label={c.label} sortKey={c.key} sort={sort} onSortCycle={onSort} onSortDir={onSortDir} onSortClear={() => setSort(null)} className={`text-sm text-gray-600 ${c.className}`}
                      {...(c.filtre ? { values: distinctTier(c.key), allowed: colFilters[c.key], onToggle: onColToggle, onOnly: onColOnly, onClearFilter: onColClear } : {})} />
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-200">
                {shown.map(x => (
                  <tr key={x.key} className="align-top transition-colors hover:bg-gray-50">
                    <td className="px-3 py-3">{nomTier(x)}</td>
                    <td className="px-3 py-3">{analysesLiees(x)}</td>
                    <td className="px-3 py-3 text-gray-700">{ppTypes[x.type] ?? x.type}</td>
                    <td className="hidden px-3 py-3 text-right md:table-cell">
                      <span className="text-base font-bold tabular-nums text-gray-900">{nombre(x.menace)}</span>
                      <div className="text-sm text-gray-600">{t.workshop.a3.ppExpLabel} {x.exposition} · {t.workshop.a3.ppFiabLabel} {x.fiabilite}</div>
                    </td>
                    <td className="px-3 py-3">{pastilleZone(x.zone)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
    </div>
  )
}
