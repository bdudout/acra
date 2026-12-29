'use client'

// Page « Activité MCP » : suivi des assistants connectés, création et révocation des clés MCP. Réservée à
// l'administrateur de l'organisation (vérifié côté serveur par /api/mcp-activity et /api/config/api-keys).

import Navbar from '@/components/Navbar'
import EspaceParametres from '@/components/EspaceParametres'
import EnTetePage from '@/components/ui/EnTetePage'
import McpActivity from '@/components/McpActivity'
import { useTranslation } from '@/lib/i18n/context'

export default function McpActivitePage() {
  const { t } = useTranslation()
  const a = t.mcpActivite
  return (
    <>
      <Navbar />
      <main id="main-content" tabIndex={-1} className="cadre min-w-0 py-8">
        <EspaceParametres actif="assistants">
          <EnTetePage illustration="B8" titre={t.parametres.entrees.assistants.nom} sousTitre={a.sousTitre} />
          <McpActivity />
        </EspaceParametres>
      </main>
    </>
  )
}
