import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth'
import { Suspense } from 'react'
import { redirect } from 'next/navigation'
import Navbar from '@/components/Navbar'
import { peutEcrireRegistreRisques, type UserRole } from '@/lib/permissions'
import { getAnalyseScope } from '@/lib/org-context.server'
import { getOrgConfig } from '@/lib/org-config.server'
import { getEffectiveScaleConfig } from '@/lib/configuration-server'
import Cartographie from '@/components/Cartographie'

export const dynamic = 'force-dynamic'
export const revalidate = 0

export default async function CartographiePage() {
  const session = await getServerSession(authOptions)
  if (!session?.user) redirect('/auth/signin')
  const userId = (session.user as { id: string }).id
  const userRole = ((session.user as { role?: string }).role ?? 'ANALYSTE') as UserRole

  const scope = await getAnalyseScope(userId, userRole)
  const orgConfig = await getOrgConfig(scope.activeOrgId)
  if (!orgConfig.registreRisquesActive) redirect('/dashboard')
  // Matrice configurée (mêmes échelles/seuils que /configuration) pour une heat map fidèle.
  const scaleConfig = await getEffectiveScaleConfig(scope.activeOrgId)

  return (
    <div className="min-h-screen bg-gray-50 dark:bg-gray-900">
      <Navbar />
      <main id="main-content" className="cadre py-8">
        <Suspense fallback={null}><Cartographie canPublish={peutEcrireRegistreRisques(scope.role)} scaleConfig={scaleConfig} /></Suspense>
      </main>
    </div>
  )
}
