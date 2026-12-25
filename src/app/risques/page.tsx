import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth'
import { redirect } from 'next/navigation'
import { prisma } from '@/lib/prisma'
import Link from 'next/link'
import Navbar from '@/components/Navbar'
import { analyseWhereClause, type UserRole } from '@/lib/permissions'
import { getAnalyseScope } from '@/lib/org-context.server'
import { getServerT } from '@/lib/i18n'
import { getRiskTier } from '@/lib/risk-scale'
import EnTetePage from '@/components/ui/EnTetePage'
import RisquesClient, { type RisqueRow } from '@/components/RisquesClient'

// Désactiver le cache Next.js pour toujours afficher les données fraîches
export const dynamic = 'force-dynamic'
export const revalidate = 0

interface PageProps {
  searchParams: Promise<{ niveau?: string }>
}

export default async function RisquesPage({ searchParams }: PageProps) {
  const session = await getServerSession(authOptions)
  if (!session?.user) redirect('/auth/signin')

  const t = await getServerT()
  const userId = (session.user as any).id
  const userRole: UserRole = (session.user as any).role ?? 'ANALYSTE'
  const __org = await getAnalyseScope(userId, userRole)

  const { niveau } = await searchParams

  // Récupérer toutes les analyses accessibles avec leurs risques et mesures
  const analyses = await prisma.analyse.findMany({
    where: analyseWhereClause(userId, __org.role, __org.scope),
    select: {
      id: true,
      nom: true,
      organisation: true,
      methode: true,
      organization: { select: { nom: true } },
      risques: {
        select: {
          id: true,
          nom: true,
          description: true,
          gravite: true,
          vraisemblance: true,
          niveauRisque: true,
          strategie: true,
          niveauResiduel: true,
        },
        orderBy: { niveauRisque: 'desc' },
      },
      mesures: {
        select: { id: true, risqueId: true },
      },
    },
    orderBy: { updatedAt: 'desc' },
  })

  // Vue consolidée : périmètre couvrant plusieurs organisations → entité d'origine.
  const consolidated = (__org.scope.visibleOrgIds?.length ?? 0) > 1

  // Aplatir tous les risques avec leur contexte d'analyse
  const allRisques: RisqueRow[] = analyses.flatMap(a =>
    a.risques.map(r => ({
      analyseId:     a.id,
      analyseNom:    a.nom,
      analyseOrg:    a.organisation,
      methode:       (a as { methode?: string }).methode ?? 'EBIOS_RM',
      entite:        consolidated ? (a.organization?.nom ?? null) : null,
      risqueId:      r.id,
      nom:           r.nom,
      description:   r.description,
      gravite:       r.gravite,
      vraisemblance: r.vraisemblance,
      niveauRisque:  r.niveauRisque,
      strategie:     r.strategie,
      niveauResiduel: r.niveauResiduel ?? null,
      mesuresCount:  a.mesures.filter(m => m.risqueId === r.id).length,
    }))
  )

  // Trier par criticité décroissante
  allRisques.sort((a, b) => b.niveauRisque - a.niveauRisque)

  // Appliquer le filtre niveau (URL param) — classification unique via getRiskTier
  const activeNiveau = niveau || 'all'
  let filtered = allRisques
  if (niveau === 'critique' || niveau === 'eleve' || niveau === 'modere' || niveau === 'faible') {
    filtered = allRisques.filter(r => getRiskTier(r.niveauRisque) === niveau)
  }

  // Compteurs par niveau
  const counts = {
    all:      allRisques.length,
    critique: allRisques.filter(r => getRiskTier(r.niveauRisque) === 'critique').length,
    eleve:    allRisques.filter(r => getRiskTier(r.niveauRisque) === 'eleve').length,
    modere:   allRisques.filter(r => getRiskTier(r.niveauRisque) === 'modere').length,
    faible:   allRisques.filter(r => getRiskTier(r.niveauRisque) === 'faible').length,
  }

  const FILTERS_NIVEAU = [
    { key: 'all',      href: '/risques',             label: t.risques.filterAll,      count: counts.all, pastille: '' },
    { key: 'critique', href: '/risques?niveau=critique', label: t.risques.filterCritique, count: counts.critique, pastille: 'bg-red-600' },
    { key: 'eleve',    href: '/risques?niveau=eleve',    label: t.risques.filterEleve,    count: counts.eleve, pastille: 'bg-orange-500' },
    { key: 'modere',   href: '/risques?niveau=modere',   label: t.risques.filterModere,   count: counts.modere, pastille: 'bg-yellow-400' },
    { key: 'faible',   href: '/risques?niveau=faible',   label: t.risques.filterFaible,   count: counts.faible, pastille: 'bg-green-600' },
  ]

  return (
    <div className="min-h-screen bg-gray-50">
      <Navbar />
      <main id="main-content" className="cadre py-8">

        <EnTetePage titre={t.risques.title} sousTitre={t.risques.subtitle} />

        {/* Filtres par niveau de risque */}
        <nav aria-label={t.risques.levelLabel} className="flex flex-wrap items-center gap-2 mb-4">
          <span className="w-full text-sm font-medium text-gray-600 sm:w-auto">{t.risques.levelLabel}</span>
          {FILTERS_NIVEAU.map(f => (
            <Link
              key={f.key}
              href={f.href}
              aria-current={activeNiveau === f.key ? 'page' : undefined}
              className={`inline-flex items-center gap-2 rounded-full border px-3 py-1.5 text-sm transition-colors pointer-coarse:min-h-11 ${
                activeNiveau === f.key
                  ? 'border-ebios-600 bg-ebios-100 font-semibold text-ebios-800'
                  : 'border-gray-300 bg-white text-gray-700 hover:bg-gray-50'
              }`}
            >
              {f.pastille && <span aria-hidden="true" className={`size-2.5 rounded-full ${f.pastille}`} />}
              {f.label}
              <span className="font-semibold tabular-nums">{f.count}</span>
            </Link>
          ))}
        </nav>

        {/* Table + recherche (client) */}
        <RisquesClient
          risques={filtered}
          total={allRisques.length}
          colAnalyse={t.risques.colAnalyse}
          colRisque={t.risques.colRisque}
          colScore={t.risques.colScore}
          colStrategie={t.risques.colStrategie}
          colResiduel={t.risques.colResiduel}
          colMesures={t.risques.colMesures}
          goToAtelier={t.risques.goToAtelier}
          noRisks={t.risques.noRisks}
          searchPh={t.risques.searchPh}
          countShown={t.risques.countShown}
          countShownFor={t.risques.countShownFor}
        />
      </main>
    </div>
  )
}
