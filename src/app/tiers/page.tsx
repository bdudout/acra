import { Building2, Handshake, Radar } from 'lucide-react'
import Link from 'next/link'
import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth'
import { redirect } from 'next/navigation'
import { prisma } from '@/lib/prisma'
import Navbar from '@/components/Navbar'
import EnTetePage from '@/components/ui/EnTetePage'
import { analyseWhereClause, type UserRole } from '@/lib/permissions'
import { getAnalyseScope } from '@/lib/org-context.server'
import { getServerT } from '@/lib/i18n'
import { menace, zoneOf } from '@/lib/ecosystem-radar'
import { consolidateTiers } from '@/lib/tiers'
import { joinTiersToTic } from '@/lib/tiers-tic-link'
import { getOrgConfig } from '@/lib/org-config.server'
import type { ArrangementTic } from '@/lib/registre-tic'
import TiersClient, { type TiersRow } from '@/components/TiersClient'

// Toujours afficher des données fraîches
export const dynamic = 'force-dynamic'
export const revalidate = 0

export default async function TiersPage() {
  const session = await getServerSession(authOptions)
  if (!session?.user) redirect('/auth/signin')

  const t = await getServerT()
  const userId = (session.user as { id: string }).id
  const userRole: UserRole = ((session.user as { role?: string }).role ?? 'ANALYSTE') as UserRole
  const __org = await getAnalyseScope(userId, userRole)

  // Parties prenantes (écosystème) de toutes les analyses accessibles
  const analyses = await prisma.analyse.findMany({
    where: analyseWhereClause(userId, __org.role, __org.scope),
    select: {
      id: true,
      nom: true,
      organisation: true,
      organization: { select: { nom: true } },
      partiesPrenantes: {
        select: {
          id: true, nom: true, type: true, description: true,
          exposition: true, fiabilite: true,
          dependance: true, penetration: true, maturite: true, confiance: true,
          critique: true,
        },
      },
    },
    orderBy: { updatedAt: 'desc' },
  })

  // Vue consolidée : périmètre couvrant plusieurs organisations → entité d'origine.
  const consolidated = (__org.scope.visibleOrgIds?.length ?? 0) > 1

  const tiers: TiersRow[] = analyses.flatMap(a =>
    a.partiesPrenantes.map(pp => {
      const m = menace(pp.exposition, pp.fiabilite)
      return {
        id:          pp.id,
        analyseId:   a.id,
        analyseNom:  a.nom,
        analyseOrg:  a.organisation,
        entite:      consolidated ? (a.organization?.nom ?? null) : null,
        nom:         pp.nom,
        type:        pp.type,
        description: pp.description,
        exposition:  pp.exposition,
        fiabilite:   pp.fiabilite,
        dependance:  pp.dependance,
        penetration: pp.penetration,
        maturite:    pp.maturite,
        confiance:   pp.confiance,
        critique:    pp.critique,
        menace:      m,
        zone:        zoneOf(m),
      }
    })
  )

  return (
    <div className="min-h-screen bg-gray-50">
      <Navbar />
      <main id="main-content" className="cadre py-8">
        <EnTetePage
          className="mb-4!"
          titre={<><Handshake size={28} className="mr-2 inline align-[-0.05em]" aria-hidden="true" />{t.tiers.title}</>}
          sousTitre={t.tiers.subtitle}
          actions={<>
            <Link href="/tiers/entites" className="btn-secondary inline-flex items-center gap-1.5 text-sm">
              <Building2 size={16} aria-hidden="true" /> {t.tiers.explication.bouton}
            </Link>
            <Link href="/ecosysteme" className="btn-secondary inline-flex items-center gap-1.5 text-sm">
              <Radar size={16} aria-hidden="true" /> {t.tiers.cartoLink}
            </Link>
          </>}
        />

        {/* Service tiers (relation étudiée dans une analyse) ou entité de tiers (personne morale) : aide repliée. */}
        <details className="mb-6 text-base text-gray-700 dark:text-gray-200">
          <summary className="min-h-6 cursor-pointer text-sm font-medium text-ebios-700 pointer-coarse:py-3 dark:text-ebios-300">{t.tiers.explication.titre}</summary>
          <div className="mt-2 max-w-3xl space-y-2 border-l-2 border-gray-300 pl-4 dark:border-gray-600">
            <p><Handshake size={16} className="mr-1 inline align-[-0.1em]" aria-hidden="true" />{t.tiers.explication.service}</p>
            <p><Building2 size={16} className="mr-1 inline align-[-0.1em]" aria-hidden="true" />{t.tiers.explication.entite}</p>
          </div>
        </details>

        <TiersClient tiers={await withTicFlags(consolidateTiers(tiers), __org.activeOrgId)} canMerge={userRole !== 'LECTEUR'} />
      </main>
    </div>
  )
}

// Marque les tiers présents au registre TIC (DORA) de l'organisation active — jonction
// par nom normalisé (cf. lib/tiers-tic-link). Silencieux si le module réglementaire est
// inactif ou hors organisation.
async function withTicFlags(
  tiers: Awaited<ReturnType<typeof consolidateTiers>>,
  orgId: string | null,
) {
  if (!orgId) return tiers
  const cfg = await getOrgConfig(orgId)
  if (!cfg.reglementaireActive) return tiers
  const rows = await prisma.arrangementTic.findMany({
    where: { organizationId: orgId },
    select: { reference: true, prestataireNom: true, criticite: true, typeService: true },
  })
  const enrichis = joinTiersToTic(tiers, rows as unknown as ArrangementTic[])
  return enrichis.map(e => ({
    ...e,
    estTic: e.estTic,
    ticCriticite: e.tic[0]?.criticite ?? null,
  }))
}
