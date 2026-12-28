import { getServerSession } from 'next-auth'
import { authOptions } from './auth'

/** Écrans de la plateforme (/admin/organizations, instance, sécurité, e-mails, journaux, démo) : super-administrateur seul. */
export async function estSuperAdministrateur(): Promise<boolean> {
  const session = await getServerSession(authOptions)
  return (session?.user as { role?: string } | undefined)?.role === 'SUPER_ADMIN'
}
