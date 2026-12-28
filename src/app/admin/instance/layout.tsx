import { redirect } from 'next/navigation'
import { estSuperAdministrateur } from '@/lib/garde-plateforme.server'

// Un administrateur d'organisation n'y trouvait que ses clés d'API et webhooks : ils ont désormais leur écran.
export default async function Layout({ children }: { children: React.ReactNode }) {
  if (!(await estSuperAdministrateur())) redirect('/configuration/connexions')
  return <>{children}</>
}
