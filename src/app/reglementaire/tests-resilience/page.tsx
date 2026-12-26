import { notFound, redirect } from 'next/navigation'
import { getServerT } from '@/lib/i18n'
import { testsResilienceContext } from '@/lib/tests-resilience.server'
import EnTetePage from '@/components/ui/EnTetePage'
import Navbar from '@/components/Navbar'
import TestsResilienceManager from '@/components/TestsResilienceManager'

export const dynamic = 'force-dynamic'
export const revalidate = 0

// Programme de tests de résilience opérationnelle numérique (DORA art. 24 à 26).
// Module « reporting réglementaire » inactif ou rôle sans lecture globale → 404.
export default async function TestsResiliencePage() {
  const access = await testsResilienceContext()
  if (!access.ok) {
    if (access.status === 401) redirect('/auth/signin')
    notFound()
  }
  const t = await getServerT()
  return (
    <div className="min-h-screen bg-gray-50 dark:bg-gray-900">
      <Navbar />
      <main id="main-content" className="cadre py-8">
        <EnTetePage titre={t.testsResilience.title} sousTitre={t.testsResilience.subtitle} />
        <TestsResilienceManager />
      </main>
    </div>
  )
}
