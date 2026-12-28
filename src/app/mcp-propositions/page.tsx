'use client'

// Page « File de validation des propositions MCP ». Accessible aux utilisateurs
// authentifiés ; l'autorisation fine (édition de l'analyse cible) est vérifiée
// côté serveur à chaque acceptation/rejet.

import Navbar from '@/components/Navbar'
import McpProposalsQueue from '@/components/McpProposalsQueue'
import Illustration from '@/components/ui/Illustration'
import { useTranslation } from '@/lib/i18n/context'

export default function McpPropositionsPage() {
  const { t } = useTranslation()
  const m = t.mcpProposals
  return (
    <>
      <Navbar />
      <main id="main-content" tabIndex={-1} className="w-full min-w-0 max-w-4xl mx-auto px-4 py-8">
        <h1 className="text-xl font-semibold text-gray-800 dark:text-gray-100 mb-1">{m.pageTitle}</h1>
        <p className="text-sm text-gray-500 dark:text-gray-400 mb-6">{m.pageSubtitle}</p>
        {/* Schéma décoratif : les trois étapes le décrivent, la dernière sous la personne et l'application. Téléphone : la liste seule. */}
        <div className="mb-6">
          <Illustration id="X1" className="aspect-24/7 w-full max-md:hidden!" />
          <ol aria-label={m.etapesTitre} className="list-decimal space-y-1 pl-5 text-base text-gray-700 md:relative md:-mt-7 md:grid md:list-none md:grid-cols-[23fr_24fr_53fr] md:gap-0 md:space-y-0 md:pl-0 md:text-center dark:text-gray-200">
            <li className="md:px-2">{m.etapeProposer}</li>
            <li className="md:px-2">{m.etapeAttendre}</li>
            <li className="md:px-2">{m.etapeAccepter}</li>
          </ol>
        </div>
        <McpProposalsQueue />
      </main>
    </>
  )
}
