import { getServerSession } from 'next-auth'
import { redirect } from 'next/navigation'
import { authOptions } from '@/lib/auth'
import Navbar from '@/components/Navbar'
import ATraiterClient from '@/components/ATraiterClient'
import EnTetePage from '@/components/ui/EnTetePage'
import { getServerT } from '@/lib/i18n'

export const dynamic = 'force-dynamic'

// Page « À traiter » : ce qui attend la personne connectée (moteur des relances en aperçu, lib/relances.server).
export default async function ATraiterPage() {
  const session = await getServerSession(authOptions)
  if (!session?.user) redirect('/auth/signin')
  const t = await getServerT()
  return (
    <div className="min-h-screen bg-gray-50 dark:bg-gray-900">
      <Navbar />
      <main id="main-content" className="cadre py-8">
        <EnTetePage titre={t.aTraiter.titre} sousTitre={t.aTraiter.intro} />
        <ATraiterClient />
      </main>
    </div>
  )
}
