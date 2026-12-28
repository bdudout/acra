// ─── Nouvelle session après un changement de mot de passe ───
// Le changement révoque toutes les sessions du compte, y compris celle de l'écran en cours. On en ouvre une
// nouvelle ; si ce n'est pas possible (second facteur demandé, par exemple), la page de connexion prend le relais.
import { signIn, signOut } from 'next-auth/react'

export async function rouvrirSession(email: string | null | undefined, password: string): Promise<boolean> {
  const r = email ? await signIn('credentials', { email, password, redirect: false }).catch(() => undefined) : undefined
  if (r && !r.error) return true
  await signOut({ callbackUrl: '/auth/signin' })
  return false
}
