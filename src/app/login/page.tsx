// ─── /login : alias de la page de connexion ──────────────────────────────────
// Audit UX 2026-12-15 (A7) : /login répondait 404, y compris en retour de connexion (callbackUrl=/login).
// Sans session → page de connexion ; avec session → tableau de bord.
import { getServerSession } from 'next-auth'
import { redirect } from 'next/navigation'
import { authOptions } from '@/lib/auth'

export const dynamic = 'force-dynamic'

export default async function LoginPage() {
  const session = await getServerSession(authOptions)
  redirect(session?.user ? '/dashboard' : '/auth/signin')
}
