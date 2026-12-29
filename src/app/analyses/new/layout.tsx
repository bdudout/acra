// ─── Garde de la création d'analyse (recette 2026-12-16, KO-11) ─────────────────────────────────────────
// Le formulaire (page cliente) ne s'affiche qu'aux rôles qui peuvent créer une analyse dans l'organisation active —
// même règle que POST /api/analyses (`canCreateAnalyse`, rôle effectif, petite structure). Les autres rôles
// (LECTEUR, RISK_MANAGER…) voient une explication au lieu d'un formulaire refusé seulement à l'envoi.
import type { ReactNode } from 'react'
import Link from 'next/link'
import { getServerSession } from 'next-auth'
import { redirect } from 'next/navigation'
import { Lock } from 'lucide-react'
import { authOptions } from '@/lib/auth'
import Navbar from '@/components/Navbar'
import { canCreateAnalyse, type UserRole } from '@/lib/permissions'
import { getAnalyseScope } from '@/lib/org-context.server'
import { optionsStructure } from '@/lib/org-config.server'
import { getServerT } from '@/lib/i18n'

export default async function NouvelleAnalyseLayout({ children }: { children: ReactNode }) {
  const session = await getServerSession(authOptions)
  if (!session?.user) redirect('/auth/signin')
  const userId = (session.user as { id: string }).id
  const userRole: UserRole = ((session.user as { role?: UserRole }).role) ?? 'ANALYSTE'
  const scope = await getAnalyseScope(userId, userRole)
  if (canCreateAnalyse({ id: userId, role: scope.role ?? userRole }, await optionsStructure(scope.activeOrgId))) return <>{children}</>

  const t = await getServerT()
  return (
    <div className="min-h-screen bg-gray-50">
      <Navbar />
      <main id="main-content" className="max-w-2xl mx-auto px-4 py-12">
        <div className="card p-6 flex items-start gap-3">
          <Lock size={20} className="shrink-0 mt-0.5 text-gray-500 dark:text-gray-400" aria-hidden="true" />
          <div>
            <h1 className="text-lg font-semibold text-gray-900">{t.analysis.creationRefuseeTitre}</h1>
            <p className="text-sm text-gray-600 mt-1">{t.analysis.creationRefuseeTexte}</p>
            <Link href="/analyses" className="btn-secondary inline-block mt-4 text-sm">{t.analysis.backToList}</Link>
          </div>
        </div>
      </main>
    </div>
  )
}
