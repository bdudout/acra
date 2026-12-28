import { notFound, redirect } from 'next/navigation'
import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth'
import Navbar from '@/components/Navbar'
import ChoisirOrganisation from '@/components/ChoisirOrganisation'
import Nis2Preparation from '@/components/Nis2Preparation'
import { getServerLocale } from '@/lib/i18n'
import { getAnalyseScope, getEffectiveRoleForOrg } from '@/lib/org-context.server'
import { getOrgConfigs } from '@/lib/org-config.server'
import { superAdminSansOrganisation } from '@/lib/choisir-organisation'
import { isAdminRole, peutGererConformite, peutLireConformite, type UserRole } from '@/lib/permissions'
import { listReferentiels } from '@/lib/referentiel.server'
import { prisma } from '@/lib/prisma'
import { chargerPreparations, resumeGroupe, rolesParOrganisation } from '@/lib/nis2-preparation.server'

export const dynamic = 'force-dynamic'
export const revalidate = 0

/** Organisations par page de la vue groupe. */
const PAR_PAGE = 50

/** Préparation NIS 2 (docs/specs/preparation-nis2.md) : organisation active, ou `?org=` pour une autre organisation accessible. */
export default async function Nis2Page({ searchParams }: { searchParams: Promise<{ org?: string | string[]; page?: string | string[] }> }) {
  const session = await getServerSession(authOptions)
  if (!session?.user) redirect('/auth/signin')
  const userId = (session.user as { id: string }).id
  const instanceRole = ((session.user as { role?: string }).role ?? 'ANALYSTE') as UserRole
  const { org, page } = await searchParams
  const scope = await getAnalyseScope(userId, instanceRole)
  const demandee = typeof org === 'string' && org ? org : null
  if (!demandee && superAdminSansOrganisation(instanceRole, scope.activeOrgId)) return <ChoisirOrganisation />
  const orgId = demandee ?? scope.activeOrgId
  if (!orgId) redirect('/dashboard')
  // Rôle EFFECTIF dans l'organisation affichée ; hors périmètre ou sans droit de lecture : introuvable.
  const role = demandee ? await getEffectiveRoleForOrg(userId, instanceRole, demandee) : scope.role
  if (!role || !peutLireConformite(role)) { if (demandee) notFound(); redirect('/dashboard') }

  // Vue groupe (R8) : organisations du périmètre que la personne GÈRE, option active. Évaluations chargées pour la seule page affichée.
  const visibles = [...new Set([orgId, ...scope.scope.visibleOrgIds])]
  const [roles, configs, locale] = await Promise.all([rolesParOrganisation(instanceRole, scope.memberships, visibles), getOrgConfigs(visibles), getServerLocale()])
  if (!configs.get(orgId)?.nis2Active) notFound()
  const gerees = visibles.filter(id => { const r = roles.get(id); return !!r && peutGererConformite(r) && configs.get(id)?.nis2Active })
  const pages = Math.ceil(gerees.length / PAR_PAGE)
  const numero = Math.min(Math.max(1, Math.trunc(Number(page)) || 1), Math.max(1, pages))
  const lignes = gerees.length > 1
    ? (await prisma.organization.findMany({ where: { id: { in: gerees } }, orderBy: [{ path: 'asc' }, { id: 'asc' }], skip: (numero - 1) * PAR_PAGE, take: PAR_PAGE, select: { id: true } })).map(o => o.id)
    : []
  const vues = new Map((await chargerPreparations([orgId, ...lignes], configs)).map(v => [v.orgId, v]))
  const vue = vues.get(orgId)
  if (!vue) notFound()
  const peutGerer = peutGererConformite(role)
  const referentiels = peutGerer
    ? (await listReferentiels(orgId, locale)).filter(r => r.actif && r.code !== 'CUSTOM').map(r => ({ code: r.code, nom: r.nom }))
    : []
  const groupe = lignes.length ? { page: numero, pages, lignes: lignes.flatMap(id => { const v = vues.get(id); return v ? [resumeGroupe(v)] : [] }) } : null

  return (
    <div className="min-h-screen bg-gray-50">
      <Navbar />
      <main id="main-content" className="cadre py-8">
        <Nis2Preparation key={orgId} vue={vue} active={orgId === scope.activeOrgId} peutGerer={peutGerer} estAdmin={isAdminRole(role)}
          referentiels={referentiels} groupe={groupe} />
      </main>
    </div>
  )
}
