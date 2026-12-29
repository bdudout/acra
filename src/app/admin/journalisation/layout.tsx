import AccesReserve from '@/components/AccesReserve'
import { estSuperAdministrateur } from '@/lib/garde-plateforme.server'

export default async function Layout({ children }: { children: React.ReactNode }) {
  return (await estSuperAdministrateur()) ? <>{children}</> : <AccesReserve superAdmin />
}
