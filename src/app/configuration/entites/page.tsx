import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth'
import { redirect } from 'next/navigation'
import EspaceParametres from '@/components/EspaceParametres'
import { superAdminSansOrganisation } from '@/lib/choisir-organisation'
import ChoisirOrganisation from '@/components/ChoisirOrganisation'
import Navbar from '@/components/Navbar'
import EnTetePage from '@/components/ui/EnTetePage'
import { getServerT } from '@/lib/i18n'
import { getAnalyseScope, getEffectiveRoleForOrg } from '@/lib/org-context.server'
import { isAdminRole, type UserRole } from '@/lib/permissions'
import EntitesRolesManager from '@/components/EntitesRolesManager'
import EntitySyncManager from '@/components/EntitySyncManager'
import ReferentielEntites from '@/components/ReferentielEntites'
import PetiteStructureGuide from '@/components/PetiteStructureGuide'
import { isDemoInstance } from '@/lib/demo-server'

export const dynamic = 'force-dynamic'
export const revalidate = 0

// Gestion des entités (sous-organisations) & rôles — réservé à l'ADMIN de l'org.
export default async function ConfigurationEntitesPage() {
  const session = await getServerSession(authOptions)
  if (!session?.user) redirect('/auth/signin')
  const userId = (session.user as { id: string }).id
  const instanceRole = ((session.user as { role?: string }).role ?? 'ANALYSTE') as UserRole

  const scope = await getAnalyseScope(userId, instanceRole)
  const orgId = scope.activeOrgId
  if (superAdminSansOrganisation(instanceRole, orgId)) return <ChoisirOrganisation />
  if (!orgId) redirect('/dashboard')
  // Rôle EFFECTIF dans l'org active : réservé à l'admin.
  const role = await getEffectiveRoleForOrg(userId, instanceRole, orgId)
  if (!role || !isAdminRole(role)) redirect('/configuration')

  const t = await getServerT()
  // Site de démonstration : connecteur d'annuaire fermé, plafonds d'entités et d'invitations annoncés.
  const demo = await isDemoInstance()

  return (
    <div className="min-h-screen bg-gray-50">
      <Navbar />
      <main id="main-content" className="cadre py-8">
        <EspaceParametres actif="entites">
        <EnTetePage illustration="B6"
          titre={t.parametres.entrees.entites.nom}
          sousTitre={t.entites.subtitle}
        />
        {/* Cumul des rôles RSSI / RM / analyste : expliqué là où l'on attribue les rôles. */}
        <PetiteStructureGuide />
        <div className="mt-6"><EntitesRolesManager orgId={orgId} demo={demo} /></div>
        <div className="mt-6"><ReferentielEntites /></div>
        {/* Connecteur d'annuaire : réglage rare, replié. */}
        <div className="mt-6"><EntitySyncManager orgId={orgId} demo={demo} ouvertParDefaut={demo} /></div>
        </EspaceParametres>
      </main>
    </div>
  )
}
