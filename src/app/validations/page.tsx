'use client'

// Page « Validations en attente » (double validation, quatre yeux) : demandes que l'utilisateur peut trancher, et les
// siennes (annulables). L'autorisation fine est vérifiée côté serveur à chaque décision (lib/double-validation.server).

import Navbar from '@/components/Navbar'
import EnTetePage from '@/components/ui/EnTetePage'
import DemandesValidation from '@/components/DemandesValidation'
import { useTranslation } from '@/lib/i18n/context'

export default function ValidationsPage() {
  const { t } = useTranslation()
  const v = t.doubleValidation
  return (
    <div className="min-h-screen bg-gray-50 dark:bg-gray-900">
      <Navbar />
      <main id="main-content" className="cadre py-8">
        <EnTetePage titre={v.pageTitre} sousTitre={<p className="max-w-3xl">{v.pageAide}</p>} />
        <DemandesValidation />
      </main>
    </div>
  )
}
