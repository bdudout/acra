'use client'

/**
 * SocleToggle — bouton pour marquer/démarquer une analyse comme "analyse socle".
 *
 * Une analyse socle sert de référence partagée : ses valeurs métier, biens
 * supports et sources de risque sont copiés lors de la création d'analyses
 * héritières.
 *
 * Visible uniquement pour le propriétaire de l'analyse ou un ADMIN.
 * Effectue un PATCH /api/analyses/[id] avec { isSocle: boolean }.
 *
 * Props:
 *  - analyseId : identifiant Prisma de l'analyse
 *  - isSocle   : état courant
 *  - heritiersCount : nombre d'analyses qui héritent de ce socle
 */

import { Landmark } from 'lucide-react'
import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { useTranslation } from '@/lib/i18n/context'

interface Props {
  analyseId: string
  isSocle: boolean
  heritiersCount?: number
}

export default function SocleToggle({ analyseId, isSocle, heritiersCount = 0 }: Props) {
  const { t } = useTranslation()
  const s = t.socleToggle
  const [loading, setLoading] = useState(false)
  const router = useRouter()

  async function toggle() {
    setLoading(true)
    await fetch(`/api/analyses/${analyseId}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ isSocle: !isSocle }),
    })
    router.refresh()
    setLoading(false)
  }

  return (
    <div className="flex items-center gap-3 p-4 bg-purple-50 border border-purple-200 rounded-xl">
      <div className="flex-1">
        <p className="text-sm font-semibold text-purple-900">
          <Landmark size={15} className="inline align-[-0.15em] mr-1" aria-hidden="true" />{isSocle ? s.activeTitle : s.markTitle}
        </p>
        <p className="text-xs text-purple-700 mt-0.5">
          {isSocle
            ? (heritiersCount > 0 ? s.activeDescHeritiers.replace('{n}', String(heritiersCount)) : s.activeDesc)
            : s.markDesc}
        </p>
      </div>
      <button
        onClick={toggle}
        disabled={loading}
        className={`text-xs px-3 py-1.5 rounded-lg font-medium transition-colors ${
          isSocle
            ? 'bg-purple-200 text-purple-800 hover:bg-purple-300'
            : 'bg-purple-600 text-white hover:bg-purple-700'
        }`}
      >
        {loading ? '…' : isSocle ? s.deactivate : s.activate}
      </button>
    </div>
  )
}
