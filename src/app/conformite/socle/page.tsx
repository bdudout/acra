import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth'
import { redirect } from 'next/navigation'
import Link from 'next/link'
import { prisma } from '@/lib/prisma'
import Navbar from '@/components/Navbar'
import EnTetePage from '@/components/ui/EnTetePage'
import { getServerT, getServerLocale } from '@/lib/i18n'
import { getAnalyseScope } from '@/lib/org-context.server'
import { getOrgConfig } from '@/lib/org-config.server'
import { isAdminRole, peutGererConformite, type UserRole } from '@/lib/permissions'
import { usesConformiteEntity, isEntiteLevelConformite } from '@/lib/conformite-config'
import { listReferentiels } from '@/lib/referentiel.server'
import OrgConformiteEditor from '@/components/OrgConformiteEditor'
import { orgSectors } from '@/lib/sector-context.server'
import { secteurDepuisCodes } from '@/lib/secteur-catalogue'
import { recommendedFrameworksForSector } from '@/lib/frameworks-data'
import Illustration from '@/components/ui/Illustration'

export const dynamic = 'force-dynamic'
export const revalidate = 0

// Éditeur du socle de conformité au niveau organisation (ADMIN / RSSI / Risk Manager).
export default async function ConformiteSoclePage({ searchParams }: {
  searchParams: Promise<{ ref?: string }>
}) {
  const { ref: refParam } = await searchParams
  const session = await getServerSession(authOptions)
  if (!session?.user) redirect('/auth/signin')
  const userId = (session.user as { id: string }).id
  const instanceRole = ((session.user as { role?: string }).role ?? 'ANALYSTE') as UserRole
  const scope = await getAnalyseScope(userId, instanceRole)
  const orgId = scope.activeOrgId
  if (!orgId) redirect('/dashboard')
  // Rôle EFFECTIF dans l'organisation active (même règle que l'API de conformité).
  const role = scope.role ?? instanceRole
  if (!peutGererConformite(role)) redirect('/conformite')
  const cfg = await getOrgConfig(orgId)
  const t = await getServerT()
  const locale = await getServerLocale()

  const org = await prisma.organization.findUnique({ where: { id: orgId }, select: { nom: true } })

  // Référentiels ÉVALUABLES : tous les référentiels ACTIFS de l'org (livrés cyber +
  // GRC + personnalisés), hors le placeholder CUSTOM. Un référentiel personnalisé
  // doit d'abord être créé dans « Référentiels & exigences ».
  const all = await listReferentiels(orgId, locale)
  const referentiels = all
    .filter(r => r.actif && r.code !== 'CUSTOM')
    // Nom versionné dans le sélecteur (ex. « ISO/IEC 27001 (2022) »).
    .map(r => ({ code: r.code, nom: r.version ? `${r.nom} (${r.version})` : r.nom }))

  // n° 53 : référentiels recommandés pour le secteur de l'organisation (hérité), présentés en tête.
  const secteurOrg = secteurDepuisCodes((await orgSectors(orgId)).effective)
  const recommandes = (secteurOrg ? recommendedFrameworksForSector(secteurOrg) : []).filter(c => referentiels.some(r => r.code === c))

  // Consultation d'un référentiel précis (arrivée via ?ref=…) → sélecteur verrouillé.
  const lockRef = !!(refParam && referentiels.some(r => r.code === refParam))
  const applicable = cfg.conformiteActive && usesConformiteEntity(cfg.conformiteNiveau)
  const multiSuivi = isEntiteLevelConformite(cfg.conformiteNiveau)

  const retour = <Link href="/conformite" className="text-ebios-700 hover:underline">← {t.conformiteGlobal.title}</Link>

  return (
    <div className="min-h-screen bg-gray-50">
      <Navbar />
      <main id="main-content" className="cadre py-8">
          {!applicable ? (
            <><EnTetePage avant={retour} titre={t.conformiteSocle.title} />
            <div className="card p-6">
              <p className="text-gray-700 text-base">{t.conformiteSocle.nonApplicable}</p>
              <Link href="/configuration?section=options#conformite-config" className="inline-block mt-3 text-sm font-medium text-ebios-600 hover:underline">
                {t.conformiteGlobal.emptyCta} →
              </Link>
            </div></>
          ) : referentiels.length === 0 ? (
            <><EnTetePage avant={retour} titre={t.conformiteSocle.title} />
            <div className="card p-6 text-center"><Illustration id="V20" /><p className="text-gray-600 text-base">{t.conformiteSocle.aucunReferentiel}</p></div></>
          ) : (
            <>
              {/* Aide « ajouter un référentiel » : pertinente seulement quand on
                  choisit librement un référentiel (sélecteur), pas quand on
                  consulte la conformité d'un référentiel donné (lockRef). */}
              <OrgConformiteEditor
                avant={retour}
                note={isAdminRole(instanceRole) && !lockRef && (
                  <p className="max-w-4xl text-sm text-gray-600">
                    {t.conformiteSocle.customNote}{' '}
                    <Link href="/referentiels" className="font-medium text-ebios-700 hover:underline">{t.conformiteSocle.customNoteLink} →</Link>
                  </p>
                )}
                orgId={orgId}
                orgNom={org?.nom ?? '—'}
                referentiels={referentiels}
                initialRef={
                  refParam && referentiels.some(r => r.code === refParam) ? refParam
                  : recommandes.length ? recommandes[0]
                  : referentiels.some(r => r.code === 'ISO27001') ? 'ISO27001'
                  : referentiels[0].code
                }
                multiSuivi={multiSuivi}
                lockRef={lockRef}
                recommandes={recommandes}
              />
            </>
          )}
      </main>
    </div>
  )
}
