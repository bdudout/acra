import { getServerSession } from 'next-auth'
import { redirect } from 'next/navigation'
import { authOptions } from '@/lib/auth'
import { getAnalyseScope } from '@/lib/org-context.server'
import { canCreateAnalyse, type UserRole } from '@/lib/permissions'
import { superAdminSansOrganisation } from '@/lib/choisir-organisation'
import { getServerT } from '@/lib/i18n'
import Link from 'next/link'
import { ArrowRight } from 'lucide-react'
import { getOrgConfig, optionsStructure } from '@/lib/org-config.server'
import { importsDisponibles } from '@/lib/imports-disponibles'
import Navbar from '@/components/Navbar'
import EspaceParametres from '@/components/EspaceParametres'
import EnTetePage from '@/components/ui/EnTetePage'
import ChoisirOrganisation from '@/components/ChoisirOrganisation'

export const dynamic = 'force-dynamic'

// Tous les imports de fichiers, au même endroit : chaque carte ouvre l'écran qui réalise l'import.
export default async function ImporterPage() {
  const session = await getServerSession(authOptions)
  if (!session?.user) redirect('/auth/signin')
  const { id, role: roleCompte = 'ANALYSTE' } = session.user as { id: string; role?: UserRole }
  const scope = await getAnalyseScope(id, roleCompte)
  if (superAdminSansOrganisation(roleCompte, scope.activeOrgId)) return <ChoisirOrganisation />
  if (!scope.activeOrgId || !scope.role) redirect('/dashboard')
  const role = scope.role as UserRole
  const [t, cfg, structure] = await Promise.all([getServerT(), getOrgConfig(scope.activeOrgId), optionsStructure(scope.activeOrgId)])
  const p = t.parametres
  const imports = importsDisponibles({ role, roleCompte, peutCreerAnalyse: canCreateAnalyse({ id, role }, structure), modules: cfg })
  return (
    <div className="min-h-screen bg-gray-50">
      <Navbar />
      <main id="main-content" className="cadre py-8">
        <EspaceParametres actif="importer" roleOrg={role}>
          <EnTetePage titre={p.entrees.importer.nom} sousTitre={p.importsIntro} />
          {imports.length === 0 && <p className="card p-6 text-base text-gray-600">{p.importsAucun}</p>}
          <ul className="grid gap-3 md:grid-cols-2">
            {imports.map(({ cle, href }) => (
              <li key={cle}>
                <Link href={href} className="card group flex h-full items-start justify-between gap-3 p-4 hover:border-ebios-300">
                  <span className="min-w-0">
                    <span className="block font-semibold text-gray-900">{p.imports[cle].nom}</span>
                    <span className="mt-1 block text-sm text-gray-600">{p.imports[cle].desc}</span>
                  </span>
                  <ArrowRight size={18} className="mt-1 shrink-0 text-ebios-700" aria-hidden="true" />
                </Link>
              </li>
            ))}
          </ul>
        </EspaceParametres>
      </main>
    </div>
  )
}
