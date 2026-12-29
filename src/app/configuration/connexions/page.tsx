import { getServerSession } from 'next-auth'
import { redirect } from 'next/navigation'
import { authOptions } from '@/lib/auth'
import { getAnalyseScope } from '@/lib/org-context.server'
import { isAdminRole, type UserRole } from '@/lib/permissions'
import { superAdminSansOrganisation } from '@/lib/choisir-organisation'
import { getServerT } from '@/lib/i18n'
import Navbar from '@/components/Navbar'
import EspaceParametres from '@/components/EspaceParametres'
import EnTetePage from '@/components/ui/EnTetePage'
import ChoisirOrganisation from '@/components/ChoisirOrganisation'
import AccesReserve from '@/components/AccesReserve'
import ApiKeysManager from '@/components/ApiKeysManager'
import WebhooksManager from '@/components/WebhooksManager'
import { isDemoInstance } from '@/lib/demo-server'

export const dynamic = 'force-dynamic'

// Clés d'API et webhooks de l'organisation active — ADMIN (contrôle répété par /api/config/api-keys et /api/config/webhooks).
export default async function ConnexionsPage() {
  const session = await getServerSession(authOptions)
  if (!session?.user) redirect('/auth/signin')
  const { id, role: roleCompte = 'ANALYSTE' } = session.user as { id: string; role?: UserRole }
  const scope = await getAnalyseScope(id, roleCompte)
  if (superAdminSansOrganisation(roleCompte, scope.activeOrgId)) return <ChoisirOrganisation />
  if (!scope.activeOrgId || !scope.role || !isAdminRole(scope.role as UserRole)) return <AccesReserve />
  const t = await getServerT()
  // Site de démonstration : aucune sortie réelle, clés et webhooks fermés (cf. lib/demo-garde-fous).
  const demo = await isDemoInstance()
  return (
    <div className="min-h-screen bg-gray-50">
      <Navbar />
      <main id="main-content" className="cadre py-8">
        <EspaceParametres actif="cles" roleOrg={scope.role as UserRole} className="space-y-6">
          <EnTetePage titre={t.parametres.entrees.cles.nom} sousTitre={t.parametres.connexionsIntro} />
          <ApiKeysManager demo={demo} />
          <WebhooksManager demo={demo} />
        </EspaceParametres>
      </main>
    </div>
  )
}
