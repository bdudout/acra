import { Building2 } from 'lucide-react'
import Link from 'next/link'
import { getServerSession } from 'next-auth'
import { redirect } from 'next/navigation'
import { authOptions } from '@/lib/auth'
import { getServerT } from '@/lib/i18n'
import Navbar from '@/components/Navbar'
import EnTetePage from '@/components/ui/EnTetePage'
import TierIdentityPanel from '@/components/TierIdentityPanel'

export const dynamic = 'force-dynamic'

// /tiers/entites — entités de tiers (personnes morales) : liste, import depuis les services tiers, liens avec les services
// tiers et les contrats TIC. Droits et activation portés par /api/tier-registry (panneau masqué si inactif).
export default async function EntitesTiersPage({ searchParams }: { searchParams: Promise<{ tier?: string }> }) {
  const session = await getServerSession(authOptions)
  if (!session?.user) redirect('/auth/signin')
  const t = await getServerT()
  // ?tier= : lien d'une relance ou d'« À traiter » — fiche du tiers ouverte d'emblée.
  const { tier } = await searchParams
  return (
    <div className="min-h-screen bg-gray-50">
      <Navbar />
      <main id="main-content" className="cadre py-8">
        <EnTetePage
          avant={<Link href="/tiers" className="text-ebios-700 hover:underline">{t.tiers.explication.retour}</Link>}
          titre={<><Building2 size={28} className="mr-2 inline align-[-0.15em]" aria-hidden="true" />{t.tiers.explication.bouton}</>}
          sousTitre={t.tierIdentity.hint}
        />
        <TierIdentityPanel sansTitre ouvrir={typeof tier === 'string' ? tier.slice(0, 64) : undefined} />
      </main>
    </div>
  )
}
