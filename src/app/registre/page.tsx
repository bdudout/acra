import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth'
import { redirect } from 'next/navigation'
import Navbar from '@/components/Navbar'
import { isAdminRole, peutEcrireRegistreRisques, peutVoirPropositionsRisquesTic, type UserRole } from '@/lib/permissions'
import { getAnalyseScope } from '@/lib/org-context.server'
import { getOrgConfig } from '@/lib/org-config.server'
import { getEffectiveScaleConfig } from '@/lib/configuration-server'
import RegistreRisques from '@/components/RegistreRisques'

export const dynamic = 'force-dynamic'
export const revalidate = 0

export default async function RegistrePage() {
  const session = await getServerSession(authOptions)
  if (!session?.user) redirect('/auth/signin')
  const userId = (session.user as { id: string }).id
  const userRole = ((session.user as { role?: string }).role ?? 'ANALYSTE') as UserRole

  const scope = await getAnalyseScope(userId, userRole)
  const orgConfig = await getOrgConfig(scope.activeOrgId)
  if (!orgConfig.registreRisquesActive) redirect('/dashboard')
  // Échelle configurée (mêmes niveaux/seuils que l'analyse et /configuration) pour la cohérence.
  const scaleConfig = await getEffectiveScaleConfig(scope.activeOrgId)

  return (
    <div className="min-h-screen bg-gray-50 dark:bg-gray-900">
      <Navbar />
      <main id="main-content" className="cadre py-8">
        <RegistreRisques canEdit={!!scope.role && peutEcrireRegistreRisques(scope.role)} canCreateProcesses={scope.role ? isAdminRole(scope.role) : false} scaleConfig={scaleConfig}
          peutVoirPropositionsTic={!!scope.role && peutVoirPropositionsRisquesTic(scope.role) && !!orgConfig.reglementaireActive} />
      </main>
    </div>
  )
}
