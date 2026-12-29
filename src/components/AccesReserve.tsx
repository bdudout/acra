// ─── Accès réservé : dire pourquoi, au lieu de renvoyer sans un mot au tableau de bord ─────
import Link from 'next/link'
import Navbar from '@/components/Navbar'
import { Lock } from 'lucide-react'
import { getServerT } from '@/lib/i18n'

export default async function AccesReserve({ superAdmin = false }: { superAdmin?: boolean }) {
  const a = (await getServerT()).parametres.reserve
  return (
    <div className="min-h-screen bg-gray-50">
      <Navbar />
      <main id="main-content" className="cadre py-12">
        <div className="card mx-auto flex max-w-2xl items-start gap-3 p-6">
          <Lock size={22} className="mt-1 shrink-0 text-ebios-700" aria-hidden="true" />
          <div>
            <h1 className="text-xl font-semibold text-gray-900">{a.titre}</h1>
            <p className="mt-1 text-base text-gray-700">{superAdmin ? a.superAdmin : a.admin}</p>
            <div className="mt-4 flex flex-wrap gap-2">
              <Link href="/configuration" className="btn-secondary text-sm">{a.parametres}</Link>
              <Link href="/dashboard" className="btn-secondary text-sm">{a.accueil}</Link>
            </div>
          </div>
        </div>
      </main>
    </div>
  )
}
