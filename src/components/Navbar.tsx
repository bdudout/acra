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
import { useRef, useState, useEffect } from 'react'
import { ROLE_COLORS, isAdminRole, type UserRole } from '@/lib/permissions'
import { buildNav, activeNavHref, navPathFor, type NavKey, type NavGroupId, type NavModules } from '@/lib/navigation'
import { peekNavModules, loadNavModules, setCachedNavModules, clearNavModulesCache } from '@/lib/nav-modules-cache'
import { useTranslation } from '@/lib/i18n/context'
import { useBranding } from '@/components/BrandingProvider'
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

export default function Navbar() {
  const { data: session } = useSession()
  const pathname = usePathname()
  const { t } = useTranslation()
  const branding = useBranding()
  const [menuOpen, setMenuOpen] = useState(false)
  const [mobileNavOpen, setMobileNavOpen] = useState(false)
  // Un seul groupe déroulant ouvert à la fois (identifiant), + sa position viewport.
  // Les menus sont rendus en `fixed` pour ÉCHAPPER au clipping de la barre
  // (overflow-x-auto force overflow-y:auto, ce qui masquerait le menu déroulé).
  const [openGroup, setOpenGroup] = useState<NavGroupId | null>(null)
  const [groupPos, setGroupPos]   = useState<{ top: number; left: number } | null>(null)
  const menuRef    = useRef<HTMLDivElement>(null)
  const menuBtnRef = useRef<HTMLButtonElement>(null)
  const navRowRef  = useRef<HTMLDivElement>(null)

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
    fetch('/api/modules').then(r => r.ok ? r.json() : null)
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
          role: d.role,
        }
        setModules(next)
        setCachedNavModules(next, navUserId)
      } })
      .catch(() => {})
  }, [session?.user]) // eslint-disable-line react-hooks/exhaustive-deps

  // Modèle de navigation (logique pure) : mode cyber (EBIOS inline + menu GRC) ou
  // mode GRC (cyber replié en sous-menu, domaines GRC groupés en tête).
  const { entries } = buildNav(userRole, modules)

  // Fermer les menus sur clic extérieur
  useEffect(() => {
    function handleClickOutside(e: MouseEvent) {
      const target = e.target as Node
      if (menuRef.current && !menuRef.current.contains(target)) setMenuOpen(false)
      // Les menus de groupe sont des enfants DOM de la rangée (même en `fixed`),
      // donc un clic dedans reste « à l'intérieur » : on ne ferme que le vrai extérieur.
      if (navRowRef.current && !navRowRef.current.contains(target)) setOpenGroup(null)
    }
    document.addEventListener('mousedown', handleClickOutside)
    return () => document.removeEventListener('mousedown', handleClickOutside)
  }, [])

  // Fermer les menus sur Escape (et rendre le focus au déclencheur du menu utilisateur)
  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (e.key !== 'Escape') return
      if (menuOpen) { setMenuOpen(false); menuBtnRef.current?.focus() }
      if (openGroup) setOpenGroup(null)
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [menuOpen, openGroup])

  // Les menus de groupe sont positionnés en `fixed` d'après le bouton : on les referme
  // au scroll/resize pour éviter tout décalage (plutôt que de les suivre).
  useEffect(() => {
    if (!openGroup) return
    const close = () => setOpenGroup(null)
    window.addEventListener('scroll', close, true)
    window.addEventListener('resize', close)
    return () => { window.removeEventListener('scroll', close, true); window.removeEventListener('resize', close) }
  }, [openGroup])

  // Ouvre/ferme un groupe en recalculant sa position viewport à l'ouverture.
  function toggleGroup(id: NavGroupId, btn: HTMLElement) {
    const willOpen = openGroup !== id
    if (willOpen) {
      const r = btn.getBoundingClientRect()
      setGroupPos({ top: Math.round(r.bottom + 4), left: Math.round(r.left) })
    }
    setOpenGroup(willOpen ? id : null)
  }

  function navClass(active: boolean) {
    return `px-3 py-1.5 rounded-lg text-sm font-medium transition-colors ${
      active ? 'bg-ebios-100 text-ebios-700' : 'text-gray-600 hover:bg-gray-100'
    }`
  }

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
      className={`${navClass(active)} flex min-w-0 items-center gap-2 px-3 py-2.5`}>
      <item.Icon size={17} className="shrink-0" aria-hidden="true" />
      <span className="truncate">{item.label}</span>
      {pending > 0 && badge(pending, t.nav.enAttenteN.replace('{n}', String(pending)))}
    </Link>
  }

  return (
    <nav
      className="bg-white border-b border-gray-200 sticky top-0 z-40"
      aria-label={t.a11y.mainNav}
    >
      {/* Rangée du haut : logo + recherche, sélecteur d'organisation et menu utilisateur */}
      <div className="max-w-6xl mx-auto px-4 flex items-center h-14 gap-4">

        {/* Logo */}
        <Link
          href="/dashboard"
          className="flex items-center gap-2 mr-4 shrink-0"
          aria-label={branding.nom}
        >
          <Image src="/logo-head.png" alt="" width={365} height={384} priority className="h-10 w-auto" />
          <span className="hidden sm:inline leading-none">
            <span className="block font-bold text-ebios-700 dark:text-ebios-300">{branding.nom}</span>
            <span className="block text-[10px] font-normal text-gray-500 tracking-wide lowercase">{branding.baseline}</span>
          </span>
        </Link>

        {/* Pousse la zone droite au bout de la rangée */}
        <div className="flex-1" />

        {/* Recherche globale */}
        <div className="hidden md:block"><GlobalSearch /></div>

        {/* Zone droite */}
        <div className="flex items-center gap-2">
          {/* Sélecteur d'organisation (masqué si une seule organisation accessible) */}
          <div className="hidden md:block"><OrgSwitcher /></div>
          {/* Ce qui attend la personne (moteur des relances en aperçu), avec compteur. */}
          <ATraiterLien />
          <button
            type="button"
            onClick={() => setMobileNavOpen(v => !v)}
            aria-expanded={mobileNavOpen}
            aria-controls="mobile-main-navigation"
            aria-label={t.nav.mobileMenu}
            className="inline-flex items-center justify-center rounded-lg p-2 text-gray-700 hover:bg-gray-100 md:hidden"
          >
            {mobileNavOpen ? <X size={20} aria-hidden="true" /> : <Menu size={20} aria-hidden="true" />}
          </button>
          {validationsPending > 0 && (
            <Link href="/validations" className="hidden sm:inline-flex items-center gap-1 rounded-full bg-amber-100 px-2.5 py-1 text-xs font-medium text-amber-900 hover:bg-amber-200 dark:bg-amber-900/40 dark:text-amber-100">
              <ShieldCheck size={14} aria-hidden="true" />{t.doubleValidation.badge.replace('{n}', String(validationsPending))}
            </Link>
          )}
          {/* Menu utilisateur (le badge de rôle est dans l'en-tête du menu) */}
          <div className="relative" ref={menuRef}>
            <button
              ref={menuBtnRef}
              onClick={() => setMenuOpen(v => !v)}
              aria-expanded={menuOpen}
              aria-haspopup="menu"
              aria-label={t.a11y.userMenuFor.replace('{name}', session?.user?.name || session?.user?.email || t.a11y.account)}
              className="flex items-center gap-1.5 px-2.5 py-1.5 text-sm text-gray-700 hover:text-gray-900 hover:bg-gray-100
                         rounded-lg transition-colors"
            >
              <User size={16} aria-hidden="true" />
              <span className="hidden sm:inline font-medium text-sm">
                {session?.user?.name?.split(' ')[0] || session?.user?.email?.split('@')[0] || t.a11y.account}
              </span>
              <ChevronDown size={14} className="text-gray-400" aria-hidden="true" />
            </button>

            {menuOpen && (
              <div
                role="menu"
                aria-label={t.a11y.userMenu}
                className="absolute right-0 top-full mt-1 bg-white border border-gray-200
                           rounded-xl shadow-lg p-1 z-50 w-52 min-w-max"
              >
                {/* Nom + email compact en haut */}
                <div className="px-3 py-2 border-b border-gray-100">
                  <div className="text-sm font-medium text-gray-800">{session?.user?.name || t.a11y.account}</div>
                  <div className="text-xs text-gray-500 truncate">{session?.user?.email}</div>
                  <span className={`inline-block mt-1.5 text-xs px-2 py-0.5 rounded-full font-medium ${ROLE_COLORS[userRole]}`}>
                    {t.roles[userRole] ?? userRole}
                  </span>
                </div>

                <Link
                  href="/profile"
                  role="menuitem"
                  className="flex items-center gap-2 px-3 py-2 text-sm text-gray-700
                             hover:bg-gray-50 rounded-lg"
                  onClick={() => setMenuOpen(false)}
                >
                  <User size={16} aria-hidden="true" />
                  {t.nav.profile}
                </Link>

                {!isLecteur && (
                  <Link
                    href="/configuration"
                    role="menuitem"
                    className={`flex items-center gap-2 px-3 py-2 text-sm rounded-lg ${
                      pathname === '/configuration'
                        ? 'bg-ebios-50 text-ebios-700 font-medium'
                        : 'text-gray-700 hover:bg-gray-50'
                    }`}
                    onClick={() => setMenuOpen(false)}
                  >
                    <Settings size={16} aria-hidden="true" />
                    {t.nav.configuration}
                  </Link>
                )}

                {!isLecteur && (
                  <Link
                    href="/validations"
                    role="menuitem"
                    className={`flex items-center gap-2 px-3 py-2 text-sm rounded-lg ${
                      pathname === '/validations'
                        ? 'bg-ebios-50 text-ebios-700 font-medium'
                        : 'text-gray-700 hover:bg-gray-50'
                    }`}
                    onClick={() => setMenuOpen(false)}
                  >
                    <ShieldCheck size={16} aria-hidden="true" />
                    {t.doubleValidation.menu}{validationsPending > 0 && ` (${validationsPending})`}
                  </Link>
                )}

                {/* File de validation des propositions MCP (écritures assistées par
                    un agent, human-in-the-loop). Réservée aux rôles éditeurs ;
                    l'autorisation fine est vérifiée côté serveur. */}
                {!isLecteur && (
                  <Link
                    href="/mcp-propositions"
                    role="menuitem"
                    className={`flex items-center gap-2 px-3 py-2 text-sm rounded-lg ${
                      pathname === '/mcp-propositions'
                        ? 'bg-ebios-50 text-ebios-700 font-medium'
                        : 'text-gray-700 hover:bg-gray-50'
                    }`}
                    onClick={() => setMenuOpen(false)}
                  >
                    <ListChecks size={16} aria-hidden="true" />
                    {t.nav.mcpProposals}
                  </Link>
                )}

                {/* Activité MCP : assistants connectés, clés MCP (création, révocation). Administrateur de l'organisation. */}
                {isAdmin && (
                  <Link
                    href="/mcp-activite"
                    role="menuitem"
                    className={`flex items-center gap-2 px-3 py-2 text-sm rounded-lg ${
                      pathname === '/mcp-activite'
                        ? 'bg-ebios-50 text-ebios-700 font-medium'
                        : 'text-gray-700 hover:bg-gray-50'
                    }`}
                    onClick={() => setMenuOpen(false)}
                  >
                    <Bot size={16} aria-hidden="true" />
                    {t.nav.mcpActivite}
                  </Link>
                )}

                {/* L'espace /admin (instance) est réservé au super-admin ; un ADMIN
                    ne gère que /configuration (méthodologie). */}
                {isSuperAdmin && (
                  <Link
                    href="/admin"
                    role="menuitem"
                    className={`flex items-center gap-2 px-3 py-2 text-sm rounded-lg ${
                      pathname.startsWith('/admin')
                        ? 'bg-ebios-50 text-ebios-700 font-medium'
                        : 'text-gray-700 hover:bg-gray-50'
                    }`}
                    onClick={() => setMenuOpen(false)}
                  >
                    <KeyRound size={16} aria-hidden="true" />
                    {t.nav.admin}
                  </Link>
                )}

                {/* Le sélecteur de thème (peu utilisé) vit dans « Mon profil »,
                    pas dans ce menu — cf. recette comité. */}
                <hr className="my-1 border-gray-100" aria-hidden="true" />

                <button
                  role="menuitem"
                  onClick={() => { setMenuOpen(false); clearNavModulesCache(); signOut({ callbackUrl: '/' }) }}
                  className="w-full text-left flex items-center gap-2 px-3 py-2 text-sm
                             text-gray-700 hover:bg-gray-50 rounded-lg"
                >
                  <LogOut size={16} aria-hidden="true" />
                  {t.nav.logout}
                </button>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Rangée du bas : entrées de navigation (liens directs + groupes déroulants).
          La disposition (cyber inline vs domaines GRC groupés) vient de buildNav. */}
      <div id="mobile-main-navigation" className={`${mobileNavOpen ? 'block' : 'hidden'} border-t border-gray-100 bg-white md:hidden`}>
        <div className="max-w-6xl mx-auto grid grid-cols-2 gap-1 px-3 py-3">
          <div className="col-span-2 px-1 pb-2"><OrgSwitcher /></div>
          {entries.map(entry => entry.kind === 'link'
            ? mobileLink(entry.key)
            : <div key={`mobile-group:${entry.id}`} role="group" aria-label={NAV_GROUP_META[entry.id].label}
                className="col-span-2 grid grid-cols-2 gap-1 border-t border-gray-100 pt-2 first:border-0 first:pt-0">
                <h2 className="col-span-2 px-3 py-1 text-xs font-semibold uppercase tracking-wide text-gray-500">
                  {NAV_GROUP_META[entry.id].label}
                </h2>
                {entry.items.map(mobileLink)}
              </div>
          )}
        </div>
      </div>
      <div className="hidden border-t border-gray-100 md:block">
        <div ref={navRowRef} className="max-w-6xl mx-auto px-4 flex items-center gap-1 h-11 overflow-x-auto">

          {entries.map(entry => {
            if (entry.kind === 'link') {
              const item = NAV_META[entry.key]
              const active = isActive(item.href)
              return (
                <Link
                  key={`link:${entry.key}`}
                  href={item.href}
                  className={`${navClass(active)} inline-flex items-center gap-1.5 shrink-0`}
                  aria-current={active ? 'page' : undefined}
                >
                  <item.Icon size={16} aria-hidden="true" />
                  <span>{item.label}</span>
                </Link>
              )
            }

            // Groupe déroulant (domaine).
            const meta = NAV_GROUP_META[entry.id]
            const groupActive = entry.items.some(k => isActive(NAV_META[k].href))
            const open = openGroup === entry.id
            const pending = entry.items.includes('derogations') ? derogPending : 0
            return (
              <div key={`group:${entry.id}`} className="relative shrink-0">
                <button
                  onClick={e => toggleGroup(entry.id, e.currentTarget)}
                  aria-expanded={open}
                  aria-haspopup="menu"
                  className={`${navClass(groupActive)} inline-flex items-center gap-1.5`}
                >
                  <meta.Icon size={16} aria-hidden="true" />
                  <span>{meta.label}</span>
                  {pending > 0 && badge(pending, t.nav.enAttenteN.replace('{n}', String(pending)))}
                  <ChevronDown size={14} className="text-gray-400" aria-hidden="true" />
                </button>

                {open && (
                  <div
                    role="menu"
                    aria-label={meta.label}
                    style={{ top: groupPos?.top, left: groupPos?.left }}
                    className="fixed bg-white border border-gray-200
                               rounded-xl shadow-lg p-1 z-50 w-56 max-h-96 overflow-y-auto"
                  >
                    {entry.items.map(key => {
                      const item = NAV_META[key]
                      const active = isActive(item.href)
                      return (
                        <Link
                          key={key}
                          href={item.href}
                          role="menuitem"
                          onClick={() => setOpenGroup(null)}
                          className={`flex items-center gap-2 px-3 py-2 text-sm rounded-lg ${
                            active ? 'bg-ebios-50 text-ebios-700 font-medium' : 'text-gray-700 hover:bg-gray-50'
                          }`}
                          aria-current={active ? 'page' : undefined}
                        >
                          <item.Icon size={16} aria-hidden="true" />
                          <span className="flex-1">{item.label}</span>
                          {key === 'derogations' && derogPending > 0 && badge(derogPending, t.nav.enAttenteN.replace('{n}', String(derogPending)))}
                        </Link>
                      )
                    })}
                  </div>
                )}
              </div>
            )
          })}
        </div>
      </div>
    </nav>
  )
}
