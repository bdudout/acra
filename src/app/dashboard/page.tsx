import { getServerSession } from 'next-auth'
import { ATELIER_ICONS } from '@/lib/atelier-icons'
import { authOptions } from '@/lib/auth'
import { redirect } from 'next/navigation'
import { prisma } from '@/lib/prisma'
import Link from 'next/link'
import Navbar from '@/components/Navbar'
import { ATELIERS_META } from '@/lib/ebios-data'
import { classeurParOrganisation, niveauxDeRisque, traduirePalier } from '@/lib/risk-scale'
import { getEffectiveScaleConfigs } from '@/lib/configuration-server'
import { avancementAnalyse } from '@/lib/analyse-statut-affichage'
import AnalysesChart from '@/components/AnalysesChart'
import EcosystemRadar from '@/components/EcosystemRadar'
import { rankEcosystemTiers } from '@/lib/ecosystem-rank'

/** Nombre maximal de tiers affichés sur le radar du tableau de bord (lisibilité). */
const ECOSYSTEM_DASHBOARD_MAX = 40
import EbiosGuide from '@/components/EbiosGuide'
import LoadExampleButton from '@/components/LoadExampleButton'
import ExpressAnalyseButton from '@/components/ExpressAnalyseButton'
import NouvelleAnalyseMenu from '@/components/NouvelleAnalyseMenu'
import { getOrgConfig } from '@/lib/org-config.server'
import { isDemoInstance } from '@/lib/demo-server'
import { analyseWhereClause, canCreateAnalyse, canEditAnalyse, isAdminRole, peutGererConformite, resolveAnalyseRole, type UserRole } from '@/lib/permissions'
import { getAnalyseScope } from '@/lib/org-context.server'
import { orgIdsDonneesConformiteLisibles, rolesEffectifsParOrg } from '@/lib/conformite-lecture.server'
import { getServerT, getServerLocale } from '@/lib/i18n'
import { formatDate } from '@/lib/format'
import { sanitizeConformite, conformiteStats, deriveNonConformites } from '@/lib/conformite'
import { getFrameworkControles, FRAMEWORK_META, type FrameworkId } from '@/lib/frameworks-data'
import { avecAnciennesExigences } from '@/lib/anciennes-exigences'
import ConformiteTrackingCard, { type ConformiteCardRow } from '@/components/ConformiteTrackingCard'
import ATraiterClient from '@/components/ATraiterClient'
import { accueilRole } from '@/lib/accueil-role'
import { isGrcActive } from '@/lib/projet360'
import { compterStatutsAnalyses, statutAnalyseAffiche, estFinalisee, parcoursEnAteliers, cleLibelleMethode, CLASSES_TON, type TonStatut } from '@/lib/dashboard-statut'
import { AlertCircle, AlertTriangle, Ban, BarChart3, Building2, CheckCircle2, ClipboardList, Globe, Hand, KeyRound, Landmark, Plus, Send, Settings, ShieldCheck, TrendingUp, Upload, VenetianMask, Zap } from 'lucide-react'
import Illustration from '@/components/ui/Illustration'

// Désactiver le cache Next.js pour toujours afficher les données fraîches
/** Icône du badge de statut par teinte (n° 62). */
const ICONES_TON: Record<TonStatut, typeof Settings> = { encours: Settings, soumis: Send, finalise: CheckCircle2, rejete: Ban }

export const dynamic = 'force-dynamic'
export const revalidate = 0

export default async function DashboardPage() {
  const session = await getServerSession(authOptions)
  if (!session?.user) redirect('/auth/signin')

  const t = await getServerT()
  const locale = await getServerLocale()
  const userId = (session.user as any).id
  const userRole: UserRole = (session.user as any).role ?? 'ANALYSTE'
  const __org = await getAnalyseScope(userId, userRole)
  // Compteur « À approuver » et raccourci d'approbation : rôle EFFECTIF dans l'organisation active, comme l'API d'approbation.
  const roleEffectif = __org.role
  // L'espace /admin exige aussi le rôle de compte (app/admin/layout) : sans lui, le lien ramènerait ici.
  const lienAdmin = isAdminRole(userRole) && isAdminRole(roleEffectif)
  const peutApprouver = isAdminRole(roleEffectif) || roleEffectif === 'RSSI' || roleEffectif === 'RISK_MANAGER'
  // Entrée « Nouveau projet 360 » du menu de création : seulement si le module est actif pour l'organisation.
  const __cfg = __org.activeOrgId ? await getOrgConfig(__org.activeOrgId) : null
  const projets360Active = __cfg?.projets360Active ?? false
  // Rôle EFFECTIF dans l'organisation active (et cumul des rôles en petite structure).
  const peutCreerAnalyse = canCreateAnalyse({ id: userId, role: roleEffectif }, { petiteStructure: __cfg?.petiteStructure ?? false })

  const lignes = await prisma.analyse.findMany({
    where: analyseWhereClause(userId, __org.role, __org.scope),
    orderBy: { updatedAt: 'desc' },
    include: {
      _count: { select: { sourcesRisque: true, scenariosStrategiques: true, risques: true, mesures: true } },
      risques: { select: { niveauRisque: true, niveauResiduel: true, strategie: true, gravite: true, vraisemblance: true } },
      mesures: { select: { statut: true, priorite: true } },
      organization: { select: { nom: true } },
      cadrage: { select: { socleSecurite: true, customControles: true } },
      accesUtilisateurs: true,
      partiesPrenantes: { select: { id: true, nom: true, nomCourt: true, type: true, exposition: true, fiabilite: true, dependance: true, penetration: true, maturite: true, confiance: true, critique: true, rang: true, cle: true, parentCle: true } },
    },
  })
  // Chaque risque est classé avec l'échelle de l'organisation de son analyse ; affichage sur celle de l'organisation active.
  const echelleDe = await getEffectiveScaleConfigs([__org.activeOrgId, ...lignes.map(a => a.organizationId)])
  const classeurDe = classeurParOrganisation(echelleDe)
  const paliers = niveauxDeRisque(echelleDe(__org.activeOrgId))
  const analyses = lignes.map(a => ({ ...a, risques: a.risques.map(r => ({ ...r, niveau: classeurDe(a.organizationId)({ score: r.niveauRisque, gravite: r.gravite, vraisemblance: r.vraisemblance }) })) }))
  const plusHaut = traduirePalier(paliers[paliers.length - 1].label, t.niveauxRisque)
  const nommer = (texte: string) => texte.replace('{niveau}', plusHaut)
  const nbPlusHauts = (a: typeof analyses[number]) => a.risques.filter(r => r.niveau?.tier === 'critique').length
  // Recette n° 32 : accueil selon le rôle (Métier, Contrôleur, Auditeur, Direction métier sans analyse).
  // Rôle EFFECTIF dans l'entité active (recette n° 32, option a : un rôle par entité, pas de cumul).
  const accueil = accueilRole(roleEffectif, analyses.length, {
    incidentsActive: !!__cfg?.incidentsActive, controlePermanentActive: !!__cfg?.controlePermanentActive, auditInterneActive: !!__cfg?.auditInterneActive,
    conformiteActive: !!__cfg?.conformiteActive, registreRisquesActive: !!__cfg?.registreRisquesActive, kriActive: !!__cfg?.kriActive, grcActive: __cfg ? isGrcActive(__cfg) : false,
  })

  // Exemple prêt à ouvrir : seulement sur une instance de démo, pour un compte encore sans analyse.
  const proposerExemple = analyses.length === 0 && peutCreerAnalyse && await isDemoInstance()

  // Vue consolidée : le périmètre couvre plusieurs organisations (ex. RSSI groupe)
  // → on indique l'entité d'origine de chaque analyse.
  const consolidated = (__org.scope.visibleOrgIds?.length ?? 0) > 1

  // Liste des analyses récentes (par date) — limitée à 3
  const recent = analyses.slice(0, 3)

  // Vue d'ensemble : max 6 analyses, classées par nombre de risques au palier le plus haut, puis au suivant…
  const tierCount = (a: typeof analyses[number], tier: string) => a.risques.filter(r => r.niveau?.tier === tier).length
  const overviewAnalyses = [...analyses].sort((a, b) =>
    (['critique', 'eleve', 'modere', 'faible'] as const).reduce((d, tier) => d || tierCount(b, tier) - tierCount(a, tier), 0) ||
    b._count.risques - a._count.risques
  ).slice(0, 6)

  // Tous les tiers de toutes les analyses, pour le radar global de l'écosystème
  const allTiers = analyses.flatMap(a =>
    a.partiesPrenantes.map(pp => ({
      id: pp.id, nom: pp.nom, nomCourt: pp.nomCourt ?? undefined, type: pp.type, exposition: pp.exposition, fiabilite: pp.fiabilite,
      dependance: pp.dependance, penetration: pp.penetration, maturite: pp.maturite, confiance: pp.confiance,
      critique: pp.critique, rang: pp.rang, cle: pp.cle ?? undefined, parentCle: pp.parentCle ?? undefined,
    }))
  )

  const stats = {
    ...compterStatutsAnalyses(analyses),
    risquesCritiques: analyses.reduce((acc, a) => acc + nbPlusHauts(a), 0),
    mesuresEnRetard: analyses.reduce((acc, a) =>
      acc + a.mesures.filter(m => m.statut === 'A_FAIRE' && m.priorite === 1).length, 0),
  }

  const analysesAvecCritiques = analyses
    .filter(a => nbPlusHauts(a) > 0)
    .slice(0, 3)

  // Suivi de conformité du socle de sécurité (fiche Club EBIOS) : analyses ayant un
  // socle renseigné — priorité aux analyses SOCLE, puis au nombre de non-conformités.
  // Les non-conformités sont éditables inline (cf. ConformiteTrackingCard + API).
  // Édition : rôle EFFECTIF dans l'organisation de chaque ligne, comme les routes PATCH (vue consolidée comprise).
  const rolesParOrg = await rolesEffectifsParOrg(userId, userRole, [...new Set([...analyses.flatMap(a => a.organizationId ?? []), ...(__org.scope.visibleOrgIds ?? [])])])
  const conformiteRows: ConformiteCardRow[] = analyses
    .map((a): ConformiteCardRow | null => {
      const entries = sanitizeConformite((a as any).cadrage?.socleSecurite)
      if (entries.length === 0) return null
      const ref = ((a as any).referentielMesures ?? 'ISO27001') as FrameworkId
      const controles = avecAnciennesExigences(ref, getFrameworkControles(ref, (a as any).cadrage?.customControles as any[], locale), entries.map(e => e.ref), locale)
      const nomByRef = new Map(controles.map(c => [c.ref, c.nom]))
      const canEdit = canEditAnalyse(
        { id: userId, role: resolveAnalyseRole(userRole, a.organizationId, rolesParOrg.get(a.organizationId ?? '') ?? null) },
        { userId: (a as any).userId, accesUtilisateurs: (a as any).accesUtilisateurs },
      )
      return {
        key: a.id,
        source: 'analyse' as const,
        analyseId: a.id,
        nom: a.nom,
        isSocle: !!(a as any).isSocle,
        frameworkNom: FRAMEWORK_META[ref]?.nom ?? String(ref),
        canEdit,
        total: controles.length,
        stats: conformiteStats(entries, controles.length),
        nonConformites: deriveNonConformites(entries).map(e => ({
          ref: e.ref,
          nom: nomByRef.get(e.ref) ?? e.ref,
          statut: e.statut,
        })),
      }
    })
    .filter((x): x is ConformiteCardRow => x !== null)

  // Palier 2 — conformité au niveau ORGANISATION : entités Conformite des organisations
  // visibles, éditables inline par les rôles de gouvernance (via l'API org).
  // Rejeu 16 : ni chargées ni affichées là où l'utilisateur n'est que Lecteur ou Métier (rôle effectif par organisation).
  const orgIdsConformite = await orgIdsDonneesConformiteLisibles(userId, userRole, __org.scope.visibleOrgIds ?? [])
  const orgConformites = orgIdsConformite.length > 0
    ? await prisma.conformite.findMany({
        where: { organizationId: { in: orgIdsConformite } },
        select: { id: true, organizationId: true, referentiel: true, entries: true, organization: { select: { nom: true } } },
      })
    : []
  const orgRows: ConformiteCardRow[] = orgConformites.map(oc => {
    const entries = sanitizeConformite(oc.entries)
    const ref = (oc.referentiel ?? 'ISO27001') as FrameworkId
    const controles = avecAnciennesExigences(ref, getFrameworkControles(ref, undefined, locale), entries.map(e => e.ref), locale)
    const nomByRef = new Map(controles.map(c => [c.ref, c.nom]))
    return {
      key: `org:${oc.organizationId}:${oc.referentiel}`,
      source: 'org' as const,
      orgId: oc.organizationId,
      referentiel: oc.referentiel,
      nom: oc.organization?.nom ?? oc.organizationId,
      isSocle: false,
      frameworkNom: FRAMEWORK_META[ref]?.nom ?? String(ref),
      canEdit: peutGererConformite(rolesParOrg.get(oc.organizationId) ?? 'LECTEUR'),
      total: controles.length,
      stats: conformiteStats(entries, controles.length),
      nonConformites: deriveNonConformites(entries).map(e => ({ ref: e.ref, nom: nomByRef.get(e.ref) ?? e.ref, statut: e.statut })),
    }
  })

  const conformiteRowsAll: ConformiteCardRow[] = [...orgRows, ...conformiteRows]
    .sort((a, b) => Number(b.source === 'org') - Number(a.source === 'org') || Number(b.isSocle) - Number(a.isSocle) || b.stats.nonConforme - a.stats.nonConforme)
    .slice(0, 6)

  return (
    <div className="min-h-screen bg-gray-50">
      <Navbar />

      <main id="main-content" className="cadre py-8">
        {/* Welcome */}
        <div className="relative isolate mb-6 flex flex-wrap items-center justify-between gap-3">
          <Illustration id="T1" className="pointer-events-none absolute right-84 bottom-0 -z-10 h-[88px] w-auto max-xl:hidden!" />
          <div className="min-w-0">
            <h1 className="text-[clamp(2rem,1.5rem+1.4vw,2.375rem)] font-bold leading-tight tracking-tight text-gray-900 wrap-anywhere">
              {t.dashboard.greeting}, {session.user.name?.split(' ')[0] || t.roles.ANALYSTE} <Hand size={24} className="inline align-[-0.05em] text-amber-500" aria-hidden="true" />
            </h1>
            <div className="flex flex-wrap items-center gap-2 mt-1">
              <p className="text-gray-600">{t.dashboard.subtitle}</p>
              {roleEffectif === 'RISK_MANAGER' && (
                <span className="text-xs px-2 py-0.5 rounded-full bg-amber-100 text-amber-800 font-medium">{t.roles.RISK_MANAGER}</span>
              )}
              {roleEffectif === 'RSSI' && (
                <span className="text-xs px-2 py-0.5 rounded-full bg-purple-100 text-purple-800 font-medium">{t.roles.RSSI}</span>
              )}
              {isAdminRole(roleEffectif) && (
                <span className="text-xs px-2 py-0.5 rounded-full bg-red-100 text-red-700 font-medium">{t.roles.ADMIN}</span>
              )}
              {roleEffectif === 'LECTEUR' && (
                <span className="text-xs px-2 py-0.5 rounded-full bg-gray-100 text-gray-600 font-medium">{t.roles.LECTEUR}</span>
              )}
            </div>
          </div>
          <div className="flex gap-2">
            {peutCreerAnalyse && (
              <NouvelleAnalyseMenu
                projet360={projets360Active}
                labels={{ trigger: t.dashboard.newAnalysis, analyse: t.dashboard.newAnalysis, projet360: t.dashboard.newProjet360, importer: t.dashboard.importAnalyse }}
              />
            )}
            {lienAdmin && (
              <Link href="/admin/users" className="btn-secondary hidden sm:inline-flex items-center gap-2">
                <KeyRound size={16} aria-hidden="true" /> {t.nav.admin}
              </Link>
            )}
          </div>
        </div>

        {/* Recette n° 32 / n° 57 : actions du rôle et « À traiter » — à la place des compteurs à 0, ou au-dessus des analyses. */}
        {accueil.actions.length > 0 && (
          <section className="card p-5 mb-8" aria-labelledby="accueil-role-titre">
            <h2 id="accueil-role-titre" className="mb-3 text-xl font-semibold text-gray-900">{t.dashboard.accueilRole.titre}</h2>
            <div className="flex flex-wrap gap-2 mb-5">
              {accueil.actions.map((a, i) => (
                <Link key={a.cle} href={a.href} className={i === 0 ? 'btn-primary' : 'btn-secondary'}>{t.dashboard.accueilRole[a.cle]}</Link>
              ))}
            </div>
            <h3 className="mb-2 text-lg font-semibold text-gray-900">{t.dashboard.accueilRole.aTraiter}</h3>
            <ATraiterClient />
          </section>
        )}

        {/* Stats KPI — inutiles tant qu'il n'y a aucune analyse (cinq zéros). */}
        {accueil.centreAnalyses && analyses.length > 0 && (
          // Une seule ligne de cinq compteurs ; liste compacte sur téléphone. Couleur réservée aux valeurs qui appellent une action.
          <ul aria-label={t.dashboard.overview} className="card mb-6 grid divide-y divide-gray-200 sm:grid-cols-5 sm:divide-x sm:divide-y-0">
            {[
              { label: t.dashboard.kpi.total,      value: stats.total,             Icon: ClipboardList, ton: '',  href: '/analyses' },
              ...(peutApprouver
                ? [{ label: t.dashboard.kpi.toApprove,  value: stats.soumises,      Icon: Send,     ton: '',   href: '/analyses?filter=soumis' }]
                : [{ label: t.dashboard.kpi.inProgress, value: stats.enCours,       Icon: Settings, ton: '', href: '/analyses?filter=en_cours' }]
              ),
              { label: t.dashboard.kpi.completed,  value: stats.finalisees,        Icon: CheckCircle2,  ton: '',  href: stats.terminees === 0 && stats.approuvees > 0 ? '/analyses?filter=approuve' : stats.approuvees === 0 ? '/analyses?filter=termine' : '/analyses' },
              { label: nommer(t.dashboard.kpi.critical),   value: stats.risquesCritiques,  Icon: AlertCircle,   ton: 'text-red-700',   href: `/risques?niveau=${paliers.length}` },
              { label: t.dashboard.kpi.pending,    value: stats.mesuresEnRetard,   Icon: AlertTriangle, ton: 'text-amber-700', href: '/actions?priorite=1' },
            ].map((s, i) => (
              <li key={i} className="min-w-0">
                <Link href={s.href} className="flex h-full min-h-11 items-center gap-3 px-4 py-2.5 hover:bg-gray-50 sm:flex-col sm:items-start sm:gap-1 sm:py-4">
                  <span className="order-2 ml-auto flex items-center gap-2 sm:order-0 sm:ml-0">
                    <s.Icon className={`hidden sm:block ${s.value > 0 && s.ton ? s.ton : 'text-gray-600'}`} size={18} aria-hidden="true" />
                    <span className={`text-xl font-bold tabular-nums sm:text-3xl ${s.value > 0 && s.ton ? s.ton : 'text-gray-900'}`}>{s.value}</span>
                  </span>
                  <span className="text-sm text-gray-600">{s.label}</span>
                </Link>
              </li>
            ))}
          </ul>
        )}

        {/* Main grid */}
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <div className="lg:col-span-2 min-w-0 space-y-6">
            {analyses.length > 0 && (
              <div className="card p-5">
                <div className="flex items-center justify-between mb-4">
                  <h2 className="text-xl font-semibold text-gray-900"><BarChart3 size={22} className="inline align-[-0.15em] mr-2" aria-hidden="true" /> {t.dashboard.overview}</h2>
                  {analyses.length > 6 && (
                    <Link href="/analyses" className="text-sm text-ebios-600 hover:underline">
                      {t.dashboard.viewAll} ({stats.total}) →
                    </Link>
                  )}
                </div>
                <AnalysesChart analyses={overviewAnalyses} niveaux={paliers} />
              </div>
            )}

            {analysesAvecCritiques.length > 0 && (
              <div className="card p-5">
                <h2 className="mb-3 text-xl font-semibold text-gray-900"><AlertCircle size={20} className="inline align-[-0.15em] mr-2 text-red-600" aria-hidden="true" /> {nommer(t.dashboard.criticalTitle)}</h2>
                <div className="divide-y divide-gray-200">
                  {analysesAvecCritiques.map(a => {
                    const critiques = nbPlusHauts(a)
                    return (
                      <Link key={a.id} href={`/analyses/${a.id}/atelier/5`}
                        className="flex min-h-11 items-center gap-3 rounded-lg px-2 py-2.5 hover:bg-gray-50">
                        <div className="min-w-0 flex-1">
                          <span className="font-medium text-gray-900 wrap-break-word">{a.nom}</span>
                          <div className="text-sm text-red-700 mt-0.5">
                            {critiques} {nommer(critiques === 1 ? t.dashboard.criticalScoreSg : t.dashboard.criticalScore)}
                          </div>
                        </div>
                        <span className="shrink-0 text-sm font-medium text-red-700">{t.dashboard.treat}</span>
                      </Link>
                    )
                  })}
                </div>
              </div>
            )}

            {accueil.centreAnalyses && <div>
              <div className="flex items-center justify-between mb-4">
                <h2 className="text-xl font-semibold text-gray-900">{t.dashboard.recent}</h2>
                <Link href="/analyses" className="text-sm text-ebios-600 hover:underline">
                  {t.dashboard.viewAll} ({stats.total}) →
                </Link>
              </div>

              {analyses.length === 0 ? (
                <div className="card p-12 text-center">
                  <Illustration id="V1" />
                  {/* Recette n° 23 : un rôle qui ne crée pas d'analyses n'est pas invité à en créer — on lui dit qui contacter. */}
                  <h3 className="font-semibold text-gray-800 mb-2">{peutCreerAnalyse ? t.dashboard.noAnalyses : t.dashboard.noAnalysesPartage}</h3>
                  <p className="text-gray-500 text-sm mb-6">{peutCreerAnalyse ? t.dashboard.noAnalysesDesc : t.dashboard.noAnalysesPartageDesc}</p>
                  {/* Seuls les rôles qui peuvent créer une analyse voient l'invitation à en créer une. */}
                  {peutCreerAnalyse && (
                    <div className="flex flex-wrap items-center justify-center gap-3">
                      <Link href="/analyses/new" className="btn-primary inline-block">
                        {t.dashboard.createFirst}
                      </Link>
                      {proposerExemple && <LoadExampleButton />}
                    </div>
                  )}
                </div>
              ) : (
                <div className="space-y-2">
                  {recent.map(a => {
                    const _ai = a.atelierCourant - 1
                    const atelier = { ...ATELIERS_META[_ai], ...((t.ateliersMeta as any)[_ai] ?? {}) }
                    const critiques = nbPlusHauts(a)
                    const mesuresP1 = a.mesures.filter((m: any) => m.priorite === 1 && m.statut !== 'REALISE').length
                    const statutAff = statutAnalyseAffiche(a.statut, !!a.approuveLe)
                    return (
                      <Link key={a.id} href={`/analyses/${a.id}`}
                        className="card flex items-center gap-4 px-4 py-3 hover:shadow-md transition-shadow">
                        <div className="flex-1 min-w-0">
                          <div className="flex items-center gap-2 mb-1 flex-wrap">
                            <span className="font-medium text-gray-900 wrap-break-word">{a.nom}</span>
                            {consolidated && (a as any).organization?.nom && (
                              <span className="text-xs px-2 py-0.5 rounded-full bg-slate-100 text-slate-600 font-medium shrink-0 inline-flex items-center gap-1" title={t.nav.organization}>
                                <Building2 size={11} aria-hidden="true" /> {(a as any).organization.nom}
                              </span>
                            )}
                            {(a as any).isSocle && (
                              <span className="text-xs px-1.5 py-0.5 rounded-full bg-purple-100 text-purple-700 font-medium shrink-0" title={t.a11y.baselineAnalysis}><Landmark size={18} aria-hidden="true" /></span>
                            )}
                            <span className={`text-xs px-2 py-0.5 rounded-full shrink-0 font-medium ${CLASSES_TON[statutAff.ton]}`}>
                              {(() => { const Icon = ICONES_TON[statutAff.ton]; return <Icon size={13} className="inline align-[-0.15em] mr-1" aria-hidden="true" /> })()}{t.statusLabels[statutAff.cle] ?? statutAff.cle}
                            </span>
                            {critiques > 0 && (
                              <span className="text-xs px-2 py-0.5 rounded-full bg-red-100 text-red-700 font-medium shrink-0">
                                <AlertCircle size={15} className="inline align-[-0.15em] mr-1 text-red-600" aria-hidden="true" /> {critiques} {nommer(critiques === 1 ? t.dashboard.criticalScoreSg : t.dashboard.criticalScore)}
                              </span>
                            )}
                            {mesuresP1 > 0 && (
                              <span className="text-xs px-2 py-0.5 rounded-full bg-amber-100 text-amber-700 font-medium shrink-0">
                                <AlertTriangle size={15} className="inline align-[-0.15em] mr-1 text-amber-600" aria-hidden="true" /> {mesuresP1} {t.dashboard.p1Badge}
                              </span>
                            )}
                          </div>
                          <div className="text-sm text-gray-600 mb-2">
                            {a.organisation && `${a.organisation} · `}
                            {a.secteur && `${a.secteur} · `}
                            {t.dashboard.modified} {formatDate(a.updatedAt, locale)}
                          </div>
                          <div className="flex items-center gap-3">
                            {!estFinalisee(a.statut) && !parcoursEnAteliers(a.methode) ? <span className="flex-1 text-sm text-gray-600">{(t.methodes as Record<string, string>)[cleLibelleMethode(a.methode)]}</span> : <>
                            <div className="flex-1 bg-gray-200 rounded-full h-1.5">
                              <div className="bg-ebios-500 h-1.5 rounded-full transition-all"
                                style={{ width: `${avancementAnalyse(a.statut, a.atelierCourant)}%` }} />
                            </div>
                            <span className="text-sm text-gray-600 shrink-0">
                              {estFinalisee(a.statut) ? <><CheckCircle2 size={13} className="inline align-[-0.15em] mr-1 text-green-600" aria-hidden="true" />5/5</> : <>{(() => { const AtIcon = ATELIER_ICONS[_ai]; return AtIcon ? <AtIcon size={13} className="inline align-[-0.15em] mr-1" aria-hidden="true" /> : null })()}A{a.atelierCourant}/5</>}
                            </span></>}
                            <div className="hidden gap-3 text-sm text-gray-600 sm:flex">
                              <span title={t.dashboard.chart.srLegend}><VenetianMask size={15} className="inline align-[-0.15em] mr-1.5" aria-hidden="true" /> {a._count.sourcesRisque}</span>
                              <span title={t.dashboard.chart.colScenarios}><ClipboardList size={15} className="inline align-[-0.15em] mr-1.5" aria-hidden="true" /> {a._count.scenariosStrategiques}</span>
                              <span title={t.dashboard.chart.colRisks}><AlertTriangle size={15} className="inline align-[-0.15em] mr-1" aria-hidden="true" /> {a._count.risques}</span>
                              <span title={t.a11y.measures}><ShieldCheck size={15} className="inline align-[-0.15em] mr-1.5" aria-hidden="true" /> {a._count.mesures}</span>
                            </div>
                          </div>
                        </div>
                        <div className="text-gray-500">›</div>
                      </Link>
                    )
                  })}
                  <Link href="/analyses/new"
                    className="card px-4 py-2.5 flex items-center justify-center gap-2 text-ebios-600 hover:bg-ebios-50 border-dashed border-2 border-ebios-200 transition-colors">
                    <span className="text-xl">+</span>
                    <span className="font-medium">{t.dashboard.newAnalysis}</span>
                  </Link>
                </div>
              )}
            </div>}
          </div>

          {/* Colonne latérale */}
          <div className="min-w-0 space-y-6">
            {analyses.length > 0 && (
              <div className="card p-5">
                <h2 className="mb-3 text-xl font-semibold text-gray-900"><TrendingUp size={20} className="inline align-[-0.15em] mr-2" aria-hidden="true" /> {t.dashboard.progressTitle}</h2>
                <div className="space-y-2">
                  {ATELIERS_META.map((a, i) => {
                    const done = analyses.filter((x: any) => x.atelierCourant > i + 1 || estFinalisee(x.statut)).length
                    const pct = stats.total > 0 ? Math.round((done / stats.total) * 100) : 0
                    return (
                      <div key={a.num}>
                        <div className="mb-1 flex justify-between gap-2 text-sm text-gray-600">
                          <span>{(() => { const AtIcon = ATELIER_ICONS[i]; return AtIcon ? <AtIcon size={13} className="inline align-[-0.15em] mr-1" aria-hidden="true" /> : null })()}A{a.num} — {(t.ateliersMeta as any)[i]?.titre ?? a.titre}</span>
                          <span className="tabular-nums">{done}/{stats.total}</span>
                        </div>
                        <div className="h-2 bg-gray-200 rounded-full overflow-hidden">
                          <div className="h-2 bg-ebios-500 rounded-full" style={{ width: `${pct}%` }} />
                        </div>
                      </div>
                    )
                  })}
                </div>
              </div>
            )}

            <div className="card p-5">
              <h2 className="mb-3 text-xl font-semibold text-gray-900"><Zap size={20} className="inline align-[-0.15em] mr-2" aria-hidden="true" /> {t.dashboard.quickTitle}</h2>
              {accueil.centreAnalyses && <Link href="/analyses" className="flex items-center gap-2 px-2 py-1.5 pointer-coarse:min-h-11 rounded-lg hover:bg-gray-50 text-sm text-gray-700">
                <ClipboardList size={15} className="inline align-[-0.15em] mr-1.5" aria-hidden="true" /> {t.dashboard.quickAll}
              </Link>}
              {peutCreerAnalyse && (
                <>
                  <Link href="/analyses/new" className="flex items-center gap-2 px-2 py-1.5 pointer-coarse:min-h-11 rounded-lg hover:bg-gray-50 text-sm text-gray-700">
                    <Plus size={15} className="inline align-[-0.15em] mr-1.5" aria-hidden="true" /> {t.dashboard.quickNew}
                  </Link>
                  <ExpressAnalyseButton variant="link" />
                </>
              )}
              {stats.soumises > 0 && peutApprouver && (
                <Link href="/analyses?filter=soumis" className="flex items-center gap-2 px-2 py-1.5 pointer-coarse:min-h-11 rounded-lg hover:bg-gray-50 text-sm text-ebios-700 font-medium">
                  <Upload size={15} className="inline align-[-0.15em] mr-1.5" aria-hidden="true" /> {stats.soumises} {t.dashboard.quickApprove}
                </Link>
              )}
              {isAdminRole(roleEffectif) && accueil.centreAnalyses && (
                <Link href="/configuration" className="flex items-center gap-2 px-2 py-1.5 pointer-coarse:min-h-11 rounded-lg hover:bg-gray-50 text-sm text-gray-700">
                  <Settings size={15} className="inline align-[-0.15em] mr-1.5" aria-hidden="true" /> {t.dashboard.quickConfig}
                </Link>
              )}
              {lienAdmin && (
                <Link href="/admin/users" className="flex items-center gap-2 px-2 py-1.5 pointer-coarse:min-h-11 rounded-lg hover:bg-gray-50 text-sm text-gray-700">
                  <KeyRound size={15} className="inline align-[-0.15em] mr-1.5" aria-hidden="true" /> {t.dashboard.quickAdmin}
                </Link>
              )}
            </div>

            {accueil.centreAnalyses && <EbiosGuide />}
          </div>
        </div>

        {/* Sous les deux colonnes : cartographie des tiers et conformité côte à côte (toute la largeur si l'une manque). */}
        {(allTiers.length > 0 || conformiteRowsAll.length > 0) && (
          <div className={`mt-6 grid items-start gap-6 ${allTiers.length > 0 && conformiteRowsAll.length > 0 ? 'lg:grid-cols-2' : ''}`}>
          {/* Radar de la menace de l'écosystème — limité aux tiers PRIORITAIRES (lisibilité).
              La vue plein écran /ecosysteme affiche tous les tiers, filtrables. */}
          {allTiers.length > 0 && (
            <div className="card min-w-0 p-4 sm:p-5">
              <div className="flex items-start justify-between gap-3 mb-1">
                <h2 className="text-xl font-semibold text-gray-900"><Globe size={20} className="inline align-[-0.15em] mr-2" aria-hidden="true" /> {t.dashboard.ecosystemTitle}</h2>
                <Link href="/ecosysteme" className="text-sm text-ebios-600 dark:text-ebios-300 font-medium hover:underline whitespace-nowrap">
                  {t.dashboard.ecosystemSeeAll.replace('{n}', String(allTiers.length))} →
                </Link>
              </div>
              <p className="mb-3 text-sm text-gray-600">
                {t.dashboard.ecosystemSubtitle}
                {allTiers.length > ECOSYSTEM_DASHBOARD_MAX && <> · <span>{t.dashboard.ecosystemLimited.replace('{max}', String(ECOSYSTEM_DASHBOARD_MAX))}</span></>}
              </p>
              <EcosystemRadar parties={rankEcosystemTiers(allTiers, ECOSYSTEM_DASHBOARD_MAX)} hideHeader aggregated manageTiersHref="/ecosysteme" />
            </div>
          )}
            {/* Suivi + édition inline de la conformité du socle (fiche Club EBIOS) */}
            {conformiteRowsAll.length > 0 && <ConformiteTrackingCard rows={conformiteRowsAll} locale={locale} />}
          </div>
        )}
      </main>
    </div>
  )
}
