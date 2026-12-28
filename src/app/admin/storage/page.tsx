'use client'

import { useEffect } from 'react'
import { useSession } from 'next-auth/react'
import { useRouter } from 'next/navigation'
import Navbar from '@/components/Navbar'
import EspaceParametres from '@/components/EspaceParametres'
import EnTetePage from '@/components/ui/EnTetePage'
import StorageUsagePanel from '@/components/StorageUsagePanel'
import BackupManagementPanel from '@/components/BackupManagementPanel'
import { useTranslation } from '@/lib/i18n/context'
import { isAdminRole, type UserRole } from '@/lib/permissions'

export default function AdminStoragePage() {
  const { data: session, status } = useSession()
  const router = useRouter()
  const { t } = useTranslation()
  const role = (session?.user as { role?: UserRole } | undefined)?.role
  const authorized = isAdminRole(role ?? 'ANALYSTE')
  const isSuperAdmin = role === 'SUPER_ADMIN'

  useEffect(() => {
    if (status === 'authenticated' && !authorized) router.replace('/dashboard')
  }, [status, authorized, router])

  if (status !== 'authenticated' || !authorized) {
    return <div className="min-h-screen bg-gray-50 dark:bg-gray-900"><Navbar /></div>
  }

  return (
    <div className="min-h-screen bg-gray-50 dark:bg-gray-900">
      <Navbar />
      <main id="main-content" className="cadre py-8">
        <EspaceParametres actif="stockage" className="space-y-6">
        <EnTetePage illustration="G5" titre={t.parametres.entrees.stockage.nom} sousTitre={t.admin.storage.intro} />
        <section className="card p-4 sm:p-6">
          <StorageUsagePanel />
        </section>
        {isSuperAdmin && (
          <section className="card p-4 sm:p-6">
            <BackupManagementPanel />
          </section>
        )}
      </EspaceParametres>
      </main>
    </div>
  )
}
