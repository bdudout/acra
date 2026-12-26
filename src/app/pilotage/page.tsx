import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth'
import { Suspense } from 'react'
import { redirect } from 'next/navigation'
import Navbar from '@/components/Navbar'
import { canCreateAnalyse, peutLireConformite, type UserRole } from '@/lib/permissions'
import { getAnalyseScope } from '@/lib/org-context.server'
import { getOrgConfig } from '@/lib/org-config.server'
import { isGrcActive } from '@/lib/projet360'
import PilotageGrc from '@/components/PilotageGrc'

export const dynamic = 'force-dynamic'
export const revalidate = 0

export default async function PilotagePage() {
  const session = await getServerSession(authOptions)
  if (!session?.user) redirect('/auth/signin')
  const userId = (session.user as { id: string }).id
  const userRole = ((session.user as { role?: string }).role ?? 'ANALYSTE') as UserRole

  const scope = await getAnalyseScope(userId, userRole)
  const orgConfig = await getOrgConfig(scope.activeOrgId)
  if (!isGrcActive(orgConfig)) redirect('/dashboard')

  return (
    <div className="min-h-screen bg-gray-50 dark:bg-gray-900">
      <Navbar />
      <main id="main-content" className="cadre py-8">
        <Suspense fallback={null}><PilotageGrc canCreateAnalyse={canCreateAnalyse({ id: userId, role: scope.role ?? userRole }, { petiteStructure: orgConfig.petiteStructure })} projets360={orgConfig.projets360Active} lireConformite={peutLireConformite(scope.role ?? userRole)} /></Suspense>
      </main>
    </div>
  )
}
