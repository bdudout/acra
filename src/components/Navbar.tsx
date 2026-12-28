'use client'

// ─── Barre de navigation principale ───────────────────────────────────────────
//
// Navbar de l'app : construit les groupes de modules affichés selon les modules
// actifs de l'organisation (buildNav + nav-modules-cache pour éviter le flash),
// intègre la recherche globale, le sélecteur d'organisation et le rôle courant.
// Les modules dépendent de la config résolue (lib/navigation).

import { signOut, useSession } from 'next-auth/react'
import Image from 'next/image'
import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { useRef, useState, useEffect, type ReactNode } from 'react'
import { isAdminRole, type UserRole } from '@/lib/permissions'
import { buildNav, activeNavHref, navPathFor, type NavKey, type NavGroupId, type NavModules } from '@/lib/navigation'
import { peekNavModules, loadNavModules, setCachedNavModules, clearNavModulesCache, NAV_MODULES_CHANGES } from '@/lib/nav-modules-cache'
import { useTranslation } from '@/lib/i18n/context'
import { useBranding } from '@/components/BrandingProvider'
import { useDropdownMenu } from '@/components/useDropdownMenu'
import { useMenuFlottant } from '@/components/useMenuFlottant'
import GlobalSearch from './GlobalSearch'
import OrgSwitcher from './OrgSwitcher'
import ATraiterLien from '@/components/ATraiterLien'
import { VALIDATIONS_CHANGEES } from '@/components/DemandesValidation'
import {
  LayoutDashboard, FolderKanban, AlertTriangle, Shield, Network, ShieldCheck,
  User, ChevronDown, Settings, KeyRound, LogOut, FileWarning, Workflow, BookMarked,
  Map, BarChart3, Siren, ClipboardCheck, ClipboardList, Search, TrendingUp, Landmark,
  LayoutGrid, Radar, ScrollText, FileText, ListChecks, Bot, CalendarRange, Menu, X, Gauge, Briefcase, type LucideIcon,
  BadgeCheck, BrainCircuit, Target,
} from 'lucide-react'

/** Classes d'une entrée de la barre : le domaine actif est souligné (pas seulement coloré). */
const classeBarre = (active: boolean) => `inline-flex h-full shrink-0 items-center gap-1.5 whitespace-nowrap border-b-2 px-3 text-sm focus-visible:-outline-offset-2 ${
  active ? 'border-ebios-700 font-semibold text-ebios-700 dark:border-ebios-300' : 'border-transparent font-medium text-gray-700 hover:border-gray-300 hover:text-gray-900 dark:hover:text-white'
}`

/** Domaine déroulant de la barre : menu dimensionné par ses libellés, clavier complet, un seul ouvert à la fois. */
function DomaineNav({ Icone, libelle, actif, pastille, entrees }: {
  Icone: LucideIcon; libelle: string; actif: boolean; pastille: ReactNode
  entrees: { href: string; Icon: LucideIcon; label: string; active: boolean; pastille: ReactNode }[]
}) {
  const { open, close, rootRef, menuRef, triggerProps, menuProps } = useMenuFlottant('debut')
  return (
    <div ref={rootRef} className="h-full shrink-0">
      <button type="button" {...triggerProps} aria-current={actif ? 'true' : undefined} className={classeBarre(actif)}>
        <Icone size={16} aria-hidden="true" />
        <span>{libelle}</span>
        {pastille}
        <ChevronDown size={14} className="text-gray-600" aria-hidden="true" />
      </button>
      {open && (
        <div {...menuProps} ref={menuRef} className="menu-flottant w-max">
          {entrees.map(e => (
            <Link key={e.href} href={e.href} role="menuitem" onClick={() => close(false)} aria-current={e.active ? 'page' : undefined}
              className={`menu-element ${e.active ? 'bg-ebios-50 font-semibold text-ebios-700' : 'text-gray-700'}`}>
              <e.Icon size={16} className="mt-0.5 shrink-0" aria-hidden="true" />
              <span className="min-w-0 flex-1">{e.label}</span>
              {e.pastille}
            </Link>
          ))}
        </div>
      )}
    </div>
  )
}

export default function Navbar() {
  const { data: session } = useSession()
  const pathname = usePathname()
  const { t } = useTranslation()
  const branding = useBranding()
  const { open: compteOuvert, close: fermerCompte, rootRef: compteRef, triggerProps: compteBouton, menuProps: compteMenu } = useDropdownMenu()
  const [mobileNavOpen, setMobileNavOpen] = useState(false)
  const mobileBtnRef = useRef<HTMLButtonElement>(null)

  // Modules GRC actifs (état effectif) → alimentent le modèle de navigation.
  // Initialisé depuis le cache MÉMOIRE (peek) : null au 1er rendu (SSR + 1re
  // hydratation → mode cyber par défaut, cohérent avec le HTML SSR), mais déjà
  // renseigné lors des RE-montages (navigation SPA) → plus de « réorganisation »
  // des entrées à chaque clic. Cf. lib/nav-modules-cache.
  const [modules, setModules] = useState<NavModules>(
    () => peekNavModules() ?? { registre: false, incidents: false, controles: false, audit: false, kri: false, reglementaire: false, profilsOperationnels: false, projets: false },
  )
  // Rôle EFFECTIF dans l'organisation active (/api/modules) : un ADMIN ou RSSI d'organisation au rôle de compte « Analyste »
  // voit ses modules. Le rôle de compte ne sert qu'avant la réponse, et pour l'espace d'instance (super-admin).
  // Affichage seulement : les droits sont vérifiés par le serveur.
  const roleCompte: UserRole = (session?.user as { role?: UserRole } | undefined)?.role ?? 'ANALYSTE'
  const userRole: UserRole = modules.role ?? roleCompte
  const isAdmin        = isAdminRole(userRole)
  const isSuperAdmin   = roleCompte === 'SUPER_ADMIN'
  const isLecteur      = userRole === 'LECTEUR'

  // File d'attente du valideur : dérogations en attente de l'action de l'utilisateur
  // (avis RSSI, double regard, validation métier) → badge sur le groupe qui la contient.
  const [derogPending, setDerogPending] = useState(0)
  const isDerogActor = userRole === 'RSSI' || userRole === 'DIRECTION_METIER' || isAdmin
  useEffect(() => {
    if (!isDerogActor || !session?.user) return
    fetch('/api/derogations')
      .then(r => r.ok ? r.json() : null)
      .then(d => { if (d && typeof d.pending === 'number') setDerogPending(d.pending) })
      .catch(() => {})
  }, [isDerogActor, session?.user]) // eslint-disable-line react-hooks/exhaustive-deps

  // Double validation (quatre yeux) : demandes que l'utilisateur peut trancher → pastille vers /validations.
  // Relu au changement de page et après chaque décision prise dans la file (événement émis par DemandesValidation).
  const [validationsPending, setValidationsPending] = useState(0)
  useEffect(() => {
    if (isLecteur || !session?.user) return
    const lire = () => {
      fetch('/api/validations')
        .then(r => r.ok ? r.json() : null)
        .then(d => { if (d && typeof d.enAttente === 'number') setValidationsPending(d.enAttente) })
        .catch(() => {})
    }
    lire()
    window.addEventListener(VALIDATIONS_CHANGEES, lire)
    return () => window.removeEventListener(VALIDATIONS_CHANGEES, lire)
  }, [isLecteur, session?.user, pathname])

  // Rechargement complet : réhydrater depuis localStorage AVANT le fetch, pour
  // afficher la bonne mise en page au plus tôt (sans attendre le réseau).
  // Recette 2026-12-16 E-K2 : cache lié au compte connecté (jamais celui d'un autre compte du même navigateur).
  const navUserId = (session?.user as { id?: string } | undefined)?.id ?? null
  useEffect(() => {
    if (!navUserId) return
    const cached = loadNavModules(navUserId)
    if (cached) setModules(cached)
  }, [navUserId])
  useEffect(() => {
    if (!session?.user) return
    const lire = () => fetch('/api/modules').then(r => r.ok ? r.json() : null)
      .then(d => { if (d) {
        const next: NavModules = {
          registre:      Boolean(d.registreRisquesActive),
          incidents:     Boolean(d.incidentsActive),
          controles:     Boolean(d.controlePermanentActive),
          audit:         Boolean(d.auditInterneActive),
          kri:           Boolean(d.kriActive),
          reglementaire: Boolean(d.reglementaireActive),
          profilsOperationnels: Boolean(d.profilsOperationnelsActive),
          projets: Boolean(d.projets360Active),
          homologations: Boolean(d.homologationsActive),
          recertification: Boolean(d.recertificationActive),
          registreIa: Boolean(d.registreIaActive),
          campagnesRcsa: Boolean(d.campagnesRcsaActive),
          appetence: Boolean(d.appetenceActive),
          rapportsGrc: Boolean(d.rapportsGrcActive),
          rapportsAccessibles: Boolean(d.rapportsAccessibles),
          strategie: Boolean(d.strategieActive),
          soaLectureSeule: Boolean(d.soaLectureSeuleActive),
          nis2: Boolean(d.nis2Visible),
          role: d.role,
        }
        setModules(next)
        setCachedNavModules(next, navUserId)
      } })
      .catch(() => {})
    void lire()
    window.addEventListener(NAV_MODULES_CHANGES, lire)
    return () => window.removeEventListener(NAV_MODULES_CHANGES, lire)
  }, [session?.user]) // eslint-disable-line react-hooks/exhaustive-deps

  // Modèle de navigation (logique pure) : mode cyber (EBIOS inline + menu GRC) ou
  // mode GRC (cyber replié en sous-menu, domaines GRC groupés en tête).
  const { entries } = buildNav(userRole, modules)

  // Échap ferme la navigation mobile et rend le focus à son bouton (sauf si un menu ou la recherche l'a déjà traité).
  useEffect(() => {
    if (!mobileNavOpen) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || e.defaultPrevented) return
      setMobileNavOpen(false); mobileBtnRef.current?.focus()
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [mobileNavOpen])

  // Une route est active si elle est exacte ou parente de la route courante.
  // Hrefs réellement affichés (liens + éléments de menus) : la correspondance la plus précise l'emporte.
  const shownKeys = entries.flatMap(e => (e.kind === 'link' ? [e.key] : e.items))
  // Seul le lien le plus précis est actif (évite que « Réglementaire » reste allumé sur « Suivi régulateur »).
  const isActive = (href: string) => href === currentHref

  // Métadonnées d'affichage (icône + libellé i18n) de chaque lien. Défini DANS le
  // composant car les libellés sont traduits (règle i18n du projet).
  const NAV_META: Record<NavKey, { href: string; Icon: LucideIcon; label: string }> = {
    dashboard:     { href: '/dashboard',     Icon: LayoutDashboard, label: t.nav.dashboard },
    analyses:      { href: '/analyses',      Icon: FolderKanban,    label: isLecteur ? t.nav.analysesReader : t.nav.analyses },
    risques:       { href: '/risques',       Icon: AlertTriangle,   label: t.nav.risks },
    tiers:         { href: '/tiers',         Icon: Network,         label: t.nav.tiers },
    actions:       { href: '/actions',       Icon: Shield,          label: t.nav.actions },
    plansActions:  { href: '/plans-actions', Icon: ListChecks,      label: t.nav.plansActions },
    conformite:    { href: '/conformite',    Icon: ShieldCheck,     label: t.nav.conformite },
    nis2:          { href: '/conformite/nis2', Icon: ListChecks,   label: t.nav.nis2 },
    referentiels:  { href: '/referentiels',  Icon: BookMarked,      label: t.nav.referentiels },
    documents:     { href: '/documents',     Icon: FileText,        label: t.nav.documents },
    derogations:   { href: '/derogations',   Icon: FileWarning,     label: t.nav.derogations },
    registre:      { href: '/registre',      Icon: BookMarked,      label: t.nav.registre },
    campagnes:     { href: '/campagnes',     Icon: ClipboardList,   label: t.nav.campagnes },
    cartographie:  { href: '/cartographie',  Icon: Map,             label: t.nav.cartographie },
    pilotage:      { href: '/pilotage',      Icon: BarChart3,       label: t.nav.pilotage },
    processus:     { href: '/processus',     Icon: Workflow,        label: t.nav.processus },
    incidents:     { href: '/incidents',     Icon: Siren,           label: t.nav.incidents },
    controles:     { href: '/controles',     Icon: ClipboardCheck,  label: t.nav.controles },
    campagnesControle: { href: '/controles/campagnes', Icon: ClipboardList, label: t.nav.campagnesControle },
    programme:     { href: '/plans', Icon: CalendarRange, label: t.nav.programme },
    questionnaires: { href: '/controles/questionnaires', Icon: ClipboardList, label: t.nav.questionnaires },
    audit:         { href: '/audit',         Icon: Search,          label: t.nav.audit },
    kri:           { href: '/kri',           Icon: TrendingUp,      label: t.nav.kri },
    reglementaire: { href: '/reglementaire', Icon: Landmark,        label: t.nav.reglementaire },
    registreTic:   { href: '/registre-tic',  Icon: ScrollText,      label: t.nav.registreTic },
    suiviRegulateur: { href: '/reglementaire/suivi-regulateur', Icon: Landmark, label: t.nav.suiviRegulateur },
    ropa:          { href: '/rgpd',          Icon: ShieldCheck,     label: t.nav.ropa },
    profilsOperationnels: { href: '/maturite', Icon: ShieldCheck, label: t.nav.profilsOperationnels },
    projets:       { href: '/projets',       Icon: Briefcase,       label: t.nav.projets },
    appetence:     { href: '/appetence',     Icon: Gauge,           label: t.nav.appetence },
    strategie:     { href: '/strategie',     Icon: Target,          label: t.nav.strategie },
    rapports:      { href: '/rapports',      Icon: FileText,        label: t.nav.rapports },
    testsResilience: { href: '/reglementaire/tests-resilience', Icon: ClipboardCheck, label: t.nav.testsResilience },
    homologations: { href: '/homologations', Icon: BadgeCheck, label: t.nav.homologations },
    registreIa:    { href: '/registre-ia',   Icon: BrainCircuit,    label: t.nav.registreIa },
  }

  const currentHref = activeNavHref(navPathFor(pathname), shownKeys.map(k => NAV_META[k].href))

  // Métadonnées des groupes déroulants (icône + libellé de domaine).
  const NAV_GROUP_META: Record<NavGroupId, { Icon: LucideIcon; label: string }> = {
    pilotage:    { Icon: BarChart3,      label: t.nav.grpPilotage },
    grc:         { Icon: LayoutGrid,     label: t.nav.grc },
    cyber:       { Icon: Radar,          label: t.nav.grpCyber },
    controle:    { Icon: ClipboardCheck, label: t.nav.grpControle },
    registre:    { Icon: BookMarked,     label: t.nav.grpRegistre },
    reglementaire: { Icon: Landmark,     label: t.nav.grpReglementaire },
    gouvernance: { Icon: ShieldCheck,    label: t.nav.grpGouvernance },
    analyses:    { Icon: Radar,          label: t.nav.grpAnalyses },
    controleAudit: { Icon: ClipboardCheck, label: t.nav.grpControleAudit },
    conformiteReglementaire: { Icon: ShieldCheck, label: t.nav.grpConformiteReglementaire },
    conformite:  { Icon: ShieldCheck,    label: t.nav.grpConformite },
  }

  const badge = (n: number, label: string) => (
    <span
      className="ml-1 inline-flex items-center justify-center min-w-[18px] h-[18px] px-1 rounded-full bg-amber-700 text-white text-[10px] font-bold"
      aria-label={label}
    >{n}</span>
  )

  const mobileLink = (key: NavKey) => {
    const item = NAV_META[key]
    const active = isActive(item.href)
    const pending = key === 'derogations' ? derogPending : 0
    return <Link key={key} href={item.href} onClick={() => setMobileNavOpen(false)} aria-current={active ? 'page' : undefined}
      className={`flex min-h-11 items-center gap-3 rounded-lg px-3 py-2 text-base ${active ? 'bg-ebios-100 font-semibold text-ebios-700' : 'text-gray-700 hover:bg-gray-100'}`}>
      <item.Icon size={17} className="shrink-0" aria-hidden="true" />
      <span className="min-w-0 wrap-break-word">{item.label}</span>
      {pending > 0 && badge(pending, t.nav.enAttenteN.replace('{n}', String(pending)))}
    </Link>
  }

  const pastilleDerog = derogPending > 0 ? badge(derogPending, t.nav.enAttenteN.replace('{n}', String(derogPending))) : null

  // Menu du compte : préférences, tâches, administration. Chaque entrée garde sa condition de droit ; un groupe vide disparaît.
  const groupesCompte = (): { titre: string; entrees: { href: string; Icon: LucideIcon; label: string; active: boolean }[] }[] => [
    { titre: t.nav.menuPreferences, entrees: [
      { href: '/profile', Icon: User, label: t.nav.profile, active: pathname === '/profile' },
      ...(!isLecteur ? [{ href: '/configuration', Icon: Settings, label: t.nav.configuration, active: pathname === '/configuration' }] : []),
    ] },
    { titre: t.nav.menuTaches, entrees: !isLecteur ? [
      { href: '/validations', Icon: ShieldCheck, label: `${t.doubleValidation.menu}${validationsPending > 0 ? ` (${validationsPending})` : ''}`, active: pathname === '/validations' },
      // File de validation des propositions MCP (écritures assistées par un agent) : rôles éditeurs ; autorisation fine côté serveur.
      { href: '/mcp-propositions', Icon: ListChecks, label: t.nav.mcpProposals, active: pathname === '/mcp-propositions' },
    ] : [] },
    { titre: t.nav.menuAdministration, entrees: [
      // Activité MCP : assistants connectés, clés MCP (création, révocation). Administrateur de l'organisation.
      ...(isAdmin ? [{ href: '/mcp-activite', Icon: Bot, label: t.nav.mcpActivite, active: pathname === '/mcp-activite' }] : []),
      // L'espace /admin (instance) est réservé au super-admin ; un ADMIN ne gère que /configuration (méthodologie).
      ...(isSuperAdmin ? [{ href: '/admin', Icon: KeyRound, label: t.nav.admin, active: pathname.startsWith('/admin') }] : []),
    ] },
  ].filter(g => g.entrees.length > 0)

  return (
    <nav
      className="bg-white border-b border-gray-200 sticky top-0 z-40"
      aria-label={t.a11y.mainNav}
    >
      {/* Rangée du haut : logo + recherche, sélecteur d'organisation et menu utilisateur */}
      <div className="cadre relative flex items-center h-14 gap-4">

        {/* Logo */}
        <Link
          href="/dashboard"
          className="flex items-center gap-2 lg:mr-4 shrink-0"
          aria-label={branding.nom}
        >
          <Image src="/logo-head.png" alt="" width={365} height={384} priority className="h-10 w-auto" />
          <span className="hidden sm:inline leading-none">
            <span className="block font-bold text-ebios-700 dark:text-ebios-300">{branding.nom}</span>
            <span className="block text-[10px] font-normal text-gray-500 tracking-wide lowercase md:max-lg:hidden">{branding.baseline}</span>
          </span>
        </Link>

        {/* Recherche globale : prend la place libre et pousse la zone droite au bout de la rangée */}
        <div className="flex min-w-0 flex-1 justify-end">
          <div className="hidden w-full min-w-0 justify-end md:flex"><GlobalSearch /></div>
        </div>

        {/* Zone droite */}
        <div className="flex items-center gap-2">
          {/* Sélecteur d'organisation (masqué si une seule organisation accessible) */}
          <div className="hidden md:block"><OrgSwitcher /></div>
          {/* Ce qui attend la personne (moteur des relances en aperçu), avec compteur. */}
          <ATraiterLien />
          <button
            ref={mobileBtnRef}
            type="button"
            onClick={() => setMobileNavOpen(v => !v)}
            aria-expanded={mobileNavOpen}
            aria-controls="mobile-main-navigation"
            aria-label={t.nav.mobileMenu}
            className="inline-flex items-center justify-center rounded-lg size-11 text-gray-700 hover:bg-gray-100 md:hidden"
          >
            {mobileNavOpen ? <X size={20} aria-hidden="true" /> : <Menu size={20} aria-hidden="true" />}
          </button>
          {validationsPending > 0 && (
            <Link href="/validations" className="hidden sm:inline-flex items-center gap-1 rounded-full bg-amber-100 px-2.5 py-1 text-xs font-medium text-amber-900 hover:bg-amber-200 dark:bg-amber-900/40 dark:text-amber-100">
              <ShieldCheck size={14} aria-hidden="true" />{t.doubleValidation.badge.replace('{n}', String(validationsPending))}
            </Link>
          )}
          {/* Menu utilisateur (le rôle est dans l'en-tête du menu, en texte neutre) */}
          <div className="relative" ref={compteRef}>
            <button
              type="button"
              {...compteBouton}
              aria-label={t.a11y.userMenuFor.replace('{name}', session?.user?.name || session?.user?.email || t.a11y.account)}
              className="flex min-h-9 items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-sm text-gray-700 transition-colors
                         hover:bg-gray-100 hover:text-gray-900 dark:hover:text-white pointer-coarse:min-h-11"
            >
              <User size={16} aria-hidden="true" />
              <span className="hidden sm:inline font-medium text-sm">
                {session?.user?.name?.split(' ')[0] || session?.user?.email?.split('@')[0] || t.a11y.account}
              </span>
              <ChevronDown size={14} className="text-gray-600" aria-hidden="true" />
            </button>

            {compteOuvert && (
              <div
                {...compteMenu}
                aria-labelledby={undefined}
                aria-label={t.a11y.userMenu}
                className="absolute right-0 top-full z-50 mt-1 max-h-[calc(100dvh-4.5rem)] w-max min-w-60 max-w-[min(22rem,calc(100vw-2rem))]
                           overflow-y-auto rounded-xl border border-gray-200 bg-white p-1 shadow-lg"
              >
                <div className="px-3 py-2">
                  <div className="text-sm font-semibold text-gray-900 wrap-break-word">{session?.user?.name || t.a11y.account}</div>
                  <div className="text-xs text-gray-600 wrap-anywhere">{session?.user?.email}</div>
                  <div className="mt-1 text-xs text-gray-700">{t.nav.menuRole.replace('{role}', t.roles[userRole] ?? userRole)}</div>
                </div>

                {groupesCompte().map(g => (
                  <div key={g.titre} role="group" aria-label={g.titre} className="border-t border-gray-200 py-1">
                    <div aria-hidden="true" className="px-3 pt-1 text-xs font-semibold text-gray-600">{g.titre}</div>
                    {g.entrees.map(e => (
                      <Link key={e.href} href={e.href} role="menuitem" onClick={() => fermerCompte(false)} aria-current={e.active ? 'page' : undefined}
                        className={`menu-element ${e.active ? 'bg-ebios-50 font-semibold text-ebios-700' : 'text-gray-700'}`}>
                        <e.Icon size={16} className="mt-0.5 shrink-0" aria-hidden="true" />
                        <span className="min-w-0">{e.label}</span>
                      </Link>
                    ))}
                  </div>
                ))}

                {/* Le sélecteur de thème (peu utilisé) vit dans « Mon profil »,
                    pas dans ce menu — cf. recette comité. */}
                <div role="none" className="border-t border-gray-200 pt-1">
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => { fermerCompte(false); clearNavModulesCache(); signOut({ callbackUrl: '/' }) }}
                    className="menu-element text-gray-700"
                  >
                    <LogOut size={16} className="mt-0.5 shrink-0" aria-hidden="true" />
                    {t.nav.logout}
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Rangée du bas : entrées de navigation (liens directs + groupes déroulants).
          La disposition (cyber inline vs domaines GRC groupés) vient de buildNav. */}
      <div id="mobile-main-navigation" className={`${mobileNavOpen ? 'block' : 'hidden'} max-h-[calc(100dvh-3.5rem)] overflow-y-auto border-t border-gray-200 bg-white md:hidden`}>
        <div className="cadre flex flex-col gap-2 py-3">
          {/* Montée à l'ouverture seulement : une seule recherche à la fois dans la page. */}
          {mobileNavOpen && <GlobalSearch enLigne onNavigue={() => setMobileNavOpen(false)} />}
          <OrgSwitcher />
          {entries.map(entry => entry.kind === 'link'
            ? mobileLink(entry.key)
            : <div key={`mobile-group:${entry.id}`} role="group" aria-label={NAV_GROUP_META[entry.id].label}
                className="flex flex-col border-t border-gray-200 pt-2">
                <h2 className="px-3 py-1 text-sm font-semibold text-gray-600">
                  {NAV_GROUP_META[entry.id].label}
                </h2>
                {entry.items.map(mobileLink)}
              </div>
          )}
        </div>
      </div>
      <div className="hidden border-t border-gray-200 md:block">
        <div className="cadre flex items-center gap-1 h-11 overflow-x-auto">

          {entries.map(entry => {
            if (entry.kind === 'link') {
              const item = NAV_META[entry.key]
              const active = isActive(item.href)
              return (
                <Link key={`link:${entry.key}`} href={item.href} className={classeBarre(active)} aria-current={active ? 'page' : undefined}>
                  <item.Icon size={16} aria-hidden="true" />
                  <span>{item.label}</span>
                </Link>
              )
            }
            const meta = NAV_GROUP_META[entry.id]
            return (
              <DomaineNav key={`group:${entry.id}`} Icone={meta.Icon} libelle={meta.label}
                actif={entry.items.some(k => isActive(NAV_META[k].href))}
                pastille={entry.items.includes('derogations') ? pastilleDerog : null}
                entrees={entry.items.map(k => ({ ...NAV_META[k], active: isActive(NAV_META[k].href), pastille: k === 'derogations' ? pastilleDerog : null }))} />
            )
          })}
        </div>
      </div>
    </nav>
  )
}
