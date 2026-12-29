'use client'

// ─── Espace « Paramètres » : le même menu sur tous les écrans de réglage ──────
// Colonne à gauche sur grand écran ; bouton repliable en dessous de 1280 px, pour laisser la place aux tableaux.
// Le menu ne montre que ce que les droits permettent (lib/parametres-nav) ; les écrans et API gardent leurs contrôles.
import Link from 'next/link'
import { useEffect, useId, useState, type ReactNode } from 'react'
import { useSession } from 'next-auth/react'
import { ChevronDown, Search } from 'lucide-react'
import { useTranslation } from '@/lib/i18n/context'
import { peekNavModules, loadNavModules, NAV_MODULES_CHANGES } from '@/lib/nav-modules-cache'
import { filtrerParametres, menuParametres, sectionConfiguration, type CleParametre, type SectionConfiguration } from '@/lib/parametres-nav'
import type { UserRole } from '@/lib/permissions'

export default function EspaceParametres({ actif, onSection, roleOrg, className = '', children }: {
  actif: CleParametre
  /** Page /configuration : change de section sans recharger. */
  onSection?: (s: SectionConfiguration) => void
  /** Rôle dans l'organisation active, s'il est déjà connu de la page. */
  roleOrg?: UserRole | null
  className?: string
  children: ReactNode
}) {
  const { t } = useTranslation()
  const p = t.parametres
  const { data: session } = useSession()
  const compte = session?.user as { id?: string; role?: UserRole } | undefined
  const roleCompte: UserRole = compte?.role ?? 'ANALYSTE'
  const [roleLu, setRoleLu] = useState<UserRole | null>(() => peekNavModules()?.role ?? null)
  const [demo, setDemo] = useState(false)
  const [ouvert, setOuvert] = useState(false)
  const [recherche, setRecherche] = useState('')
  const uid = useId()

  const compteId = compte?.id
  useEffect(() => {
    if (roleOrg) return
    const role = compteId ? loadNavModules(compteId)?.role : undefined
    if (role) setRoleLu(role)
    const lire = () => { fetch('/api/modules').then(r => (r.ok ? r.json() : null)).then(d => { if (d?.role) setRoleLu(d.role) }).catch(() => {}) }
    lire()
    window.addEventListener(NAV_MODULES_CHANGES, lire)
    return () => window.removeEventListener(NAV_MODULES_CHANGES, lire)
  }, [roleOrg, compteId])
  useEffect(() => {
    if (roleCompte !== 'SUPER_ADMIN') return
    fetch('/api/demo/status').then(r => (r.ok ? r.json() : null)).then(s => setDemo(!!s?.demo)).catch(() => {})
  }, [roleCompte])

  const menu = menuParametres({ roleOrg: roleOrg ?? roleLu ?? roleCompte, roleCompte, demo })
  const visibles = filtrerParametres(menu, recherche, k => `${p.entrees[k].nom} ${p.entrees[k].mots}`, s => p.sections[s])

  const suivre = (e: React.MouseEvent, href: string) => {
    setOuvert(false)
    const section = href.startsWith('/configuration?section=') ? href.split('=')[1] : null
    if (!onSection || !section || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return
    e.preventDefault()
    window.history.pushState(null, '', href)
    onSection(sectionConfiguration(section, true))
  }

  return (
    <div className="xl:grid xl:grid-cols-[14.5rem_minmax(0,1fr)] xl:items-start xl:gap-8">
      <nav aria-label={p.titre} className="mb-6 xl:sticky xl:top-32 xl:mb-0 xl:max-h-[calc(100dvh-9rem)] xl:overflow-y-auto">
        <button type="button" onClick={() => setOuvert(v => !v)} aria-expanded={ouvert} aria-controls={`${uid}-menu`}
          className="flex min-h-11 w-full items-center gap-2 rounded-xl border border-gray-200 bg-white px-4 py-2 text-left xl:hidden">
          <span className="min-w-0 flex-1 text-sm text-gray-600">{p.titre} <span aria-hidden="true">›</span> <span className="font-semibold text-gray-900">{p.entrees[actif].nom}</span></span>
          <ChevronDown size={18} aria-hidden="true" className={`shrink-0 text-gray-600 transition-transform motion-reduce:transition-none ${ouvert ? 'rotate-180' : ''}`} />
        </button>
        <div id={`${uid}-menu`} className={`${ouvert ? 'mt-2 rounded-xl border border-gray-200 bg-white p-3' : 'hidden'} xl:mt-0 xl:block xl:border-0 xl:bg-transparent xl:p-0 xl:pr-1`}>
          <div className="relative mb-3">
            <Search size={16} aria-hidden="true" className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-gray-500" />
            <input type="search" value={recherche} onChange={e => setRecherche(e.target.value)} placeholder={p.rechercher} aria-label={p.rechercher} className="input pl-9" />
          </div>
          {visibles.length === 0 && <p role="status" className="px-3 py-2 text-sm text-gray-600">{p.aucun}</p>}
          <div className="gap-x-6 sm:columns-2 lg:columns-3 xl:columns-1">
            {visibles.map(s => (
              <div key={s.cle} role="group" aria-labelledby={`${uid}-${s.cle}`} className="mb-4 break-inside-avoid">
                <p id={`${uid}-${s.cle}`} className="px-3 pb-1 text-sm font-semibold text-gray-900">{p.sections[s.cle]}</p>
                {s.entrees.map(e => (
                  <Link key={e.cle} href={e.href} onClick={ev => suivre(ev, e.href)} aria-current={e.cle === actif ? 'page' : undefined}
                    className={`flex min-h-9 items-center rounded-lg px-3 py-1.5 text-sm pointer-coarse:min-h-11 ${e.cle === actif ? 'bg-ebios-100 font-semibold text-ebios-700' : 'text-gray-700 hover:bg-gray-100'}`}>
                    <span className="min-w-0 wrap-break-word">{p.entrees[e.cle].nom}</span>
                  </Link>
                ))}
              </div>
            ))}
          </div>
        </div>
      </nav>
      <div className={`min-w-0 ${className}`}>{children}</div>
    </div>
  )
}
