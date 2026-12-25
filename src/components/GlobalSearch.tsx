'use client'

// ─── Recherche globale (navbar) ───────────────────────────────────────────────
//
// Champ de recherche transverse (analyses, risques, actions) monté dans la
// Navbar : debounce, appel /api/search, résultats groupés et navigables au
// clavier. Niveaux de risque colorés par seuils. Le panneau de résultats se place par rapport au parent positionné de la
// Navbar (plus large que le champ) ; `enLigne` (menu mobile) : champ pleine largeur, résultats dans le flux, sans raccourci.

import { useState, useRef, useEffect, useCallback, useId } from 'react'
import { useRouter } from 'next/navigation'
import { useTranslation } from '@/lib/i18n/context'
import { Search, FolderKanban, AlertTriangle, Shield, X, type LucideIcon } from 'lucide-react'
import { cleLibelleStatut, estCloturee } from '@/lib/analyse-statut-affichage'

interface SearchResult {
  analyses: { id: string; nom: string; statut: string; approuveLe?: string | null; organisation: string | null }[]
  risques:  { id: string; nom: string; niveauRisque: number; analyseId: string; analyse: { nom: string } }[]
  actions:  { id: string; nom: string; priorite: number; statut: string; analyseId: string; analyse: { nom: string } }[]
}

// Couleur du badge de score (le libellé du palier n'est pas affiché ici : seul le score n/16 l'est).
function niveauLabel(n: number) {
  if (n >= 12) return { cls: 'bg-red-100 text-red-700' }
  if (n >= 8)  return { cls: 'bg-orange-100 text-orange-700' }
  if (n >= 4)  return { cls: 'bg-yellow-100 text-yellow-700' }
  return              { cls: 'bg-green-100 text-green-700' }
}

function prioriteLabel(p: number) {
  if (p === 1) return { label: 'P1', cls: 'bg-red-100 text-red-700' }
  if (p === 2) return { label: 'P2', cls: 'bg-orange-100 text-orange-700' }
  if (p === 3) return { label: 'P3', cls: 'bg-yellow-100 text-yellow-700' }
  return              { label: 'P4', cls: 'bg-gray-100 text-gray-600' }
}

/** Ligne de résultat, commune aux trois groupes. */
interface Ligne { cle: string; href: string; titre: string; detail: string | null; etiquette: string; cls: string }

export default function GlobalSearch({ enLigne = false, onNavigue }: { enLigne?: boolean; onNavigue?: () => void }) {
  const { t } = useTranslation()
  const router = useRouter()
  const [query, setQuery]     = useState('')
  const [results, setResults] = useState<SearchResult | null>(null)
  const [open, setOpen]       = useState(false)
  const [loading, setLoading] = useState(false)
  const [cursor, setCursor]   = useState(-1)

  const [focused, setFocused] = useState(false)

  const inputRef    = useRef<HTMLInputElement>(null)
  const dropdownRef = useRef<HTMLDivElement>(null)
  const timerRef    = useRef<ReturnType<typeof setTimeout> | null>(null)

  // Fermer sur clic extérieur
  useEffect(() => {
    function handleClick(e: MouseEvent) {
      if (
        dropdownRef.current && !dropdownRef.current.contains(e.target as Node) &&
        inputRef.current && !inputRef.current.contains(e.target as Node)
      ) {
        setOpen(false)
      }
    }
    document.addEventListener('mousedown', handleClick)
    return () => document.removeEventListener('mousedown', handleClick)
  }, [])

  // Ouvrir avec Ctrl+K / Cmd+K
  useEffect(() => {
    if (enLigne) return
    function onKey(e: KeyboardEvent) {
      if ((e.ctrlKey || e.metaKey) && e.key === 'k') {
        e.preventDefault()
        inputRef.current?.focus()
        inputRef.current?.select()
      }
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [enLigne])

  const fetchResults = useCallback(async (q: string) => {
    if (q.length < 2) { setResults(null); setOpen(false); return }
    setLoading(true)
    try {
      const res = await fetch(`/api/search?q=${encodeURIComponent(q)}`)
      const data: SearchResult = await res.json()
      setResults(data)
      setOpen(true)
      setCursor(-1)
    } catch {
      // silently fail
    } finally {
      setLoading(false)
    }
  }, [])

  function handleChange(e: React.ChangeEvent<HTMLInputElement>) {
    const q = e.target.value
    setQuery(q)
    if (timerRef.current) clearTimeout(timerRef.current)
    timerRef.current = setTimeout(() => fetchResults(q), 150)
  }

  const statuts = t.statut as Record<string, string>
  const groupes: { cle: string; titre: string; Icone: LucideIcon; lignes: Ligne[] }[] = !results ? [] : [
    { cle: 'analyses', titre: t.a11y.globalSearchGroupAnalyses, Icone: FolderKanban, lignes: results.analyses.map(a => ({
      cle: a.id, href: `/analyses/${a.id}`, titre: a.nom, detail: a.organisation,
      // Fusion visuelle (2026-12-18) : APPROUVE / TERMINE approuvée → « Approuvée » ; sinon statut réel.
      etiquette: statuts[cleLibelleStatut(a.statut, !!a.approuveLe)] ?? t.statut.EN_COURS,
      cls: estCloturee(a.statut) ? 'bg-green-100 text-green-800' : 'bg-gray-100 text-gray-700',
    })) },
    { cle: 'risques', titre: t.a11y.globalSearchGroupRisks, Icone: AlertTriangle, lignes: results.risques.map(r => ({
      cle: r.id, href: `/analyses/${r.analyseId}/atelier/5`, titre: r.nom, detail: r.analyse.nom, etiquette: `${r.niveauRisque}/16`, cls: niveauLabel(r.niveauRisque).cls,
    })) },
    { cle: 'actions', titre: t.a11y.globalSearchGroupActions, Icone: Shield, lignes: results.actions.map(m => ({
      cle: m.id, href: `/actions#${m.id}`, titre: m.nom, detail: m.analyse.nom, etiquette: prioriteLabel(m.priorite).label, cls: prioriteLabel(m.priorite).cls,
    })) },
  ].filter(g => g.lignes.length > 0)
  // Liste plate des résultats navigables au clavier, dans l'ordre affiché.
  const flatItems = groupes.flatMap(g => g.lignes)

  function aller(href: string) {
    router.push(href)
    setOpen(false)
    setQuery('')
    onNavigue?.()
  }

  function effacer() {
    if (timerRef.current) clearTimeout(timerRef.current)
    setQuery(''); setResults(null); setOpen(false); setCursor(-1)
    inputRef.current?.focus()
  }

  function handleKeyDown(e: React.KeyboardEvent<HTMLInputElement>) {
    if (!open) return
    if (e.key === 'ArrowDown') {
      e.preventDefault()
      setCursor(c => Math.min(c + 1, flatItems.length - 1))
    } else if (e.key === 'ArrowUp') {
      e.preventDefault()
      setCursor(c => Math.max(c - 1, -1))
    } else if (e.key === 'Enter' && cursor >= 0) {
      e.preventDefault()
      aller(flatItems[cursor].href)
    } else if (e.key === 'Escape') {
      e.preventDefault() // la liste seulement : le menu mobile qui la contient reste ouvert
      setOpen(false)
    }
  }

  const totalCount = flatItems.length

  const expanded = focused || query.length > 0
  // Modèle ARIA combobox + listbox : aria-controls seulement quand la liste existe,
  // aria-activedescendant sur l'option active (le focus reste dans le champ).
  const uid = useId()
  const inputId = `${uid}-champ`
  const listboxId = `${uid}-resultats`
  const optionId = (idx: number) => `${uid}-option-${idx}`
  const listeOuverte = open && !!results
  const optionActive = listeOuverte && cursor >= 0 && cursor < flatItems.length ? optionId(cursor) : undefined

  // Au clavier, l'option active reste visible dans la liste défilante.
  useEffect(() => {
    if (optionActive) document.getElementById(optionActive)?.scrollIntoView?.({ block: 'nearest' })
  }, [optionActive])

  return (
    <div className={enLigne ? 'w-full' : `w-full transition-[max-width] duration-200 motion-reduce:transition-none ${expanded ? 'max-w-md' : 'max-w-72'}`}>
      {/* Le libellé reste affiché à côté de la saisie, champ vide ou rempli ; réservé aux lecteurs d'écran si le champ est trop étroit. */}
      <div className="@container rounded-lg border border-gray-300 bg-gray-50 px-2.5 focus-within:border-ebios-700 focus-within:ring-2 focus-within:ring-ebios-300">
        <div className="flex min-h-9 items-center gap-2 pointer-coarse:min-h-11">
        <Search size={15} className="shrink-0 text-gray-600 pointer-events-none" aria-hidden="true" />
        <label htmlFor={inputId} className="sr-only cursor-text whitespace-nowrap text-sm text-gray-600 @min-[13rem]:not-sr-only @min-[13rem]:whitespace-nowrap @min-[13rem]:shrink-0">{t.a11y.globalSearch}</label>
        <input
          ref={inputRef}
          id={inputId}
          type="search"
          value={query}
          onChange={handleChange}
          onKeyDown={handleKeyDown}
          onFocus={() => { setFocused(true); if (results && totalCount > 0) setOpen(true) }}
          onBlur={() => setFocused(false)}
          autoComplete="off"
          role="combobox"
          aria-expanded={listeOuverte}
          aria-autocomplete="list"
          aria-haspopup="listbox"
          aria-keyshortcuts={enLigne ? undefined : 'Meta+K Control+K'}
          aria-controls={listeOuverte ? listboxId : undefined}
          aria-activedescendant={optionActive}
          className="min-w-0 flex-1 border-0! bg-transparent! py-1.5 text-sm font-medium text-gray-900 outline-hidden
                     [&::-webkit-search-cancel-button]:appearance-none"
        />
        {loading && (
          <span className="text-gray-600 text-xs" aria-hidden="true">…</span>
        )}
        {!enLigne && !query && !loading && (
          <span className="text-gray-600 text-xs">⌘K</span>
        )}
        {query && (
          <button type="button" onClick={effacer} aria-label={t.a11y.globalSearchClear} title={t.a11y.globalSearchClear}
            className="-mr-1.5 inline-flex size-7 shrink-0 items-center justify-center rounded-md text-gray-700 hover:bg-gray-200 pointer-coarse:size-11">
            <X size={16} aria-hidden="true" />
          </button>
        )}
        </div>
      </div>

      {listeOuverte && (
        <div
          ref={dropdownRef}
          id={listboxId}
          role="listbox"
          aria-label={t.a11y.globalSearch}
          className={`mt-1 overflow-y-auto rounded-xl border border-gray-200 bg-white ${
            enLigne ? 'max-h-[60dvh]' : 'absolute top-full right-0 z-50 max-h-[min(32rem,calc(100dvh-5rem))] w-[min(40rem,100%)] shadow-xl'}`}
        >
          {totalCount === 0 ? (
            <div className="px-4 py-3 text-sm text-gray-600 italic wrap-break-word">{t.a11y.globalSearchNoResults.replace('{q}', query)}</div>
          ) : groupes.map((g, gi) => {
            const debut = groupes.slice(0, gi).reduce((n, x) => n + x.lignes.length, 0)
            return (
              <div key={g.cle} role="group" aria-labelledby={`${uid}-${g.cle}`}>
                <div id={`${uid}-${g.cle}`} role="presentation" className="flex items-center gap-1.5 border-y border-gray-100 bg-gray-50 px-4 py-1.5 text-xs font-semibold uppercase tracking-wide text-gray-600">
                  <g.Icone size={13} aria-hidden="true" /> {g.titre}
                </div>
                {g.lignes.map((l, i) => {
                  const idx = debut + i
                  return (
                    <button
                      key={l.cle}
                      id={optionId(idx)}
                      type="button"
                      role="option"
                      aria-selected={cursor === idx}
                      onClick={() => aller(l.href)}
                      className={`flex min-h-11 w-full items-start gap-3 px-4 py-2.5 text-left hover:bg-ebios-50 ${cursor === idx ? 'bg-ebios-50 outline-2 -outline-offset-2 outline-ebios-700 dark:outline-ebios-300' : ''}`}
                    >
                      <span className="min-w-0 flex-1 wrap-break-word">
                        <span className="block text-sm font-medium text-gray-900">{l.titre}</span>
                        {l.detail && <span className="block text-xs text-gray-600">{l.detail}</span>}
                      </span>
                      <span className={`shrink-0 rounded-full px-2 py-0.5 text-xs font-medium ${l.cls}`}>{l.etiquette}</span>
                    </button>
                  )
                })}
              </div>
            )
          })}
        </div>
      )}
    </div>
  )
}
