'use client'

/**
 * OrgSwitcher — Sélecteur d'organisation active (multi-organisation).
 * N'apparaît que si l'utilisateur a accès à plusieurs organisations.
 * Bascule via POST /api/org/active (cookie acra_org) puis rafraîchit la vue.
 */
import { useEffect, useRef, useState } from 'react'
import { useTranslation } from '@/lib/i18n/context'
import OrgLogo from './OrgLogo'
import { clearNavModulesCache } from '@/lib/nav-modules-cache'

interface OrgOption { id: string; nom: string; path?: string; logo?: string | null }

/** Profondeur d'une organisation déduite de son chemin matérialisé (racine = 0). */
function orgDepth(path?: string): number {
  if (!path) return 0
  return Math.max(0, path.split('/').filter(Boolean).length - 1)
}

export default function OrgSwitcher() {
  const { t } = useTranslation()
  const [options, setOptions] = useState<OrgOption[]>([])
  const [activeId, setActiveId] = useState<string | null>(null)
  const [canSelectAll, setCanSelectAll] = useState(false)
  const [open, setOpen] = useState(false)
  const [busy, setBusy] = useState(false)
  const ref = useRef<HTMLDivElement>(null)

  useEffect(() => {
    let alive = true
    fetch('/api/org/active', { cache: 'no-store' })
      .then(r => (r.ok ? r.json() : null))
      .then(d => { if (alive && d) { setOptions(d.options ?? []); setActiveId(d.activeOrgId ?? null); setCanSelectAll(!!d.canSelectAll) } })
      .catch(() => {})
    return () => { alive = false }
  }, [])

  useEffect(() => {
    const onClick = (e: MouseEvent) => { if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false) }
    document.addEventListener('mousedown', onClick)
    return () => document.removeEventListener('mousedown', onClick)
  }, [])

  // Option « Toutes les organisations » (super-admin) en tête, sinon les orgs accessibles.
  const displayOptions: OrgOption[] = canSelectAll
    ? [{ id: '', nom: t.nav.allOrganizations, path: '/' }, ...options]
    : options

  // Masqué tant qu'il n'y a qu'une seule organisation : elle est active d'office (cf. resolveOrgContext).
  if (options.length < 2) return null

  const curActive = activeId ?? ''
  const active = displayOptions.find(o => o.id === curActive) ?? displayOptions[0]

  async function choose(id: string) {
    if (id === curActive) { setOpen(false); return }
    setBusy(true)
    try {
      const res = await fetch('/api/org/active', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ orgId: id }),
      })
      // Rechargement COMPLET (pas router.refresh) : la navbar est un composant
      // client qui a chargé l'état des modules au montage — un simple refresh des
      // Server Components ne la mettrait pas à jour, la navigation resterait figée
      // sur l'organisation précédente. Le changement d'org est rare → reload OK.
      // E-K2 : le menu mis en cache décrit l'organisation précédente → vidé avant le rechargement.
      if (res.ok) { setActiveId(id); setOpen(false); clearNavModulesCache(); window.location.reload() }
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="relative" ref={ref}>
      <button
        type="button"
        onClick={() => setOpen(v => !v)}
        disabled={busy}
        aria-haspopup="listbox"
        aria-expanded={open}
        title={t.nav.organization}
        className="inline-flex items-center gap-1.5 rounded-md border border-gray-200 bg-white px-2.5 py-1.5 text-sm text-gray-700 hover:bg-gray-50 dark:border-gray-600 dark:bg-gray-800 dark:text-gray-200 dark:hover:bg-gray-700"
      >
        {active && <OrgLogo id={active.id || 'all'} nom={active.nom} logo={active.logo} size={18} className="shrink-0 rounded-sm" />}
        <span className="max-w-[140px] truncate font-medium">{active?.nom}</span>
        <svg className="h-3.5 w-3.5 text-gray-500 dark:text-gray-400" viewBox="0 0 20 20" fill="currentColor" aria-hidden="true">
          <path fillRule="evenodd" d="M5.23 7.21a.75.75 0 011.06.02L10 10.94l3.71-3.71a.75.75 0 111.06 1.06l-4.24 4.25a.75.75 0 01-1.06 0L5.21 8.27a.75.75 0 01.02-1.06z" clipRule="evenodd" />
        </svg>
      </button>

      {open && (
        <div role="listbox" aria-label={t.nav.organization} className="absolute right-0 z-50 mt-1 max-h-72 w-64 overflow-auto rounded-md border border-gray-200 bg-white py-1 shadow-lg dark:border-gray-700 dark:bg-gray-800">
          <div className="px-3 py-1 text-[11px] font-semibold uppercase tracking-wide text-gray-500 dark:text-gray-400">{t.nav.organization}</div>
          {displayOptions.map(o => (
            <button
              key={o.id || 'all'}
              role="option"
              aria-selected={o.id === active?.id}
              onClick={() => choose(o.id)}
              className={`flex w-full items-center justify-between gap-2 px-3 py-1.5 text-left text-sm hover:bg-gray-50 dark:hover:bg-gray-700 ${o.id === active?.id ? 'font-semibold text-ebios-700 dark:text-ebios-300' : 'text-gray-700 dark:text-gray-200'}`}
            >
              <span className="flex min-w-0 items-center gap-2" style={{ paddingLeft: orgDepth(o.path) * 14 }}>
                <OrgLogo id={o.id || 'all'} nom={o.nom} logo={o.logo} size={18} className="shrink-0 rounded-sm" />
                <span className="truncate">{o.nom}</span>
              </span>
              {o.id === active?.id && (
                <svg className="h-4 w-4 shrink-0" viewBox="0 0 20 20" fill="currentColor" aria-hidden="true">
                  <path fillRule="evenodd" d="M16.7 5.3a1 1 0 010 1.4l-7.5 7.5a1 1 0 01-1.4 0l-3.5-3.5a1 1 0 111.4-1.4l2.8 2.79 6.8-6.79a1 1 0 011.4 0z" clipRule="evenodd" />
                </svg>
              )}
            </button>
          ))}
        </div>
      )}
    </div>
  )
}
