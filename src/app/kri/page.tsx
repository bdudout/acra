import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth'
import { redirect } from 'next/navigation'
import Navbar from '@/components/Navbar'
import { peutDefinirKri, peutMesurerKri, type UserRole, optionsDefinition } from '@/lib/permissions'
import { getAnalyseScope } from '@/lib/org-context.server'
import { getOrgConfig } from '@/lib/org-config.server'
import KriManager from '@/components/KriManager'

export const dynamic = 'force-dynamic'
export const revalidate = 0

export default async function KriPage() {
  const session = await getServerSession(authOptions)
  if (!session?.user) redirect('/auth/signin')
  const userId = (session.user as { id: string }).id
  const userRole = ((session.user as { role?: string }).role ?? 'ANALYSTE') as UserRole

  const scope = await getAnalyseScope(userId, userRole)
  const orgConfig = await getOrgConfig(scope.activeOrgId)
  if (!orgConfig.kriActive) redirect('/dashboard')

  // Définition = 2ᵉ ligne (gouvernance) ; saisie de mesure = 1ʳᵉ ligne. Rôle EFFECTIF dans l'organisation active,
  // comme les gardes de l'API /api/kri.
  const canDefine = peutDefinirKri(scope.role, optionsDefinition(orgConfig))
  const canMeasure = peutMesurerKri(scope.role)

  return (
    <div className="min-h-screen bg-gray-50 dark:bg-gray-900">
      <Navbar />
      <main id="main-content" className="cadre py-8">
        <KriManager canDefine={canDefine} canMeasure={canMeasure} />
      </main>
    </div>
  )
}
