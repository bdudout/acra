'use client'

// Page « File de validation des propositions MCP ». Accessible aux utilisateurs
// authentifiés ; l'autorisation fine (édition de l'analyse cible) est vérifiée
// côté serveur à chaque acceptation/rejet.

import Navbar from '@/components/Navbar'
import EnTetePage from '@/components/ui/EnTetePage'
import McpProposalsQueue from '@/components/McpProposalsQueue'
import { useTranslation } from '@/lib/i18n/context'

export default function McpPropositionsPage() {
  const { t } = useTranslation()
  const m = t.mcpProposals
  return (
    <>
      <Navbar />
      <main id="main-content" tabIndex={-1} className="cadre min-w-0 py-8">
        <EnTetePage titre={m.pageTitle} sousTitre={m.pageSubtitle} />
        <McpProposalsQueue />
      </main>
    </>
  )
}
