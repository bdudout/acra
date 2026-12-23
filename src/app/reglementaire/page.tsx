import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth'
import { redirect } from 'next/navigation'
import Navbar from '@/components/Navbar'
import { isAdminRole, peutLireDependancesCritiques, type UserRole } from '@/lib/permissions'
import { getAnalyseScope } from '@/lib/org-context.server'
import { getOrgConfig } from '@/lib/org-config.server'
import ReglementaireManager from '@/components/ReglementaireManager'
import DependancesCritiques from '@/components/DependancesCritiques'

export const dynamic = 'force-dynamic'
export const revalidate = 0

export default async function ReglementairePage() {
  const session = await getServerSession(authOptions)
  if (!session?.user) redirect('/auth/signin')
  const userId = (session.user as { id: string }).id
  const userRole = ((session.user as { role?: string }).role ?? 'ANALYSTE') as UserRole

  const scope = await getAnalyseScope(userId, userRole)
  const orgConfig = await getOrgConfig(scope.activeOrgId)
  if (!orgConfig.reglementaireActive) redirect('/dashboard')

  // L'évaluation DORA (classification) est une décision de gouvernance : rôle EFFECTIF dans l'organisation active.
  const canAssess = isAdminRole(scope.role) || scope.role === 'RISK_MANAGER' || scope.role === 'RSSI'

  return (
    <div className="min-h-screen bg-gray-50 dark:bg-gray-900">
      <Navbar />
      <main className="max-w-6xl mx-auto px-4 py-8">
        <ReglementaireManager canAssess={canAssess} />
        {/* KO-B3 : rôle EFFECTIF dans l'organisation active, même prédicat que la route (aucun appel sans droit). */}
        <DependancesCritiques peutVoir={!!scope.role && peutLireDependancesCritiques(scope.role)} />
      </main>
    </div>
  )
}
