'use client'

/**
 * ExpressAnalyseButton — bouton + modal de création d'une analyse « Flash ».
 *
 * Mode Flash (démarche Club EBIOS) : crée une analyse et débloque d'emblée tous
 * les ateliers (atelierCourant = 5) pour un parcours rapide guidé
 * A1 → A2 → A3 → A4 (réduit) → A5, appuyé sur la capitalisation et limité aux
 * scénarios les plus pertinents. La matrice reste celle configurée par l'admin.
 *
 * Utilisé sur : /dashboard, /analyses
 */

import { Zap } from 'lucide-react'
import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { useTranslation } from '@/lib/i18n/context'
import { useModalA11y } from '@/lib/use-modal-a11y'

interface Props {
  /** Variante visuelle : 'button' pour le header, 'link' pour la liste d'accès rapide */
  variant?: 'button' | 'link'
}

function ExpressDialog({ onClose, children }: { onClose: () => void; children: React.ReactNode }) {
  const { dialogProps } = useModalA11y({ onClose })
  return (
    <div
      className="fixed inset-0 bg-black/40 flex items-center justify-center z-50 p-4"
      onClick={onClose}
    >
      <div
        {...dialogProps}
        aria-labelledby="express-analyse-title"
        className="bg-white rounded-2xl shadow-xl max-w-md w-full max-h-[calc(100dvh-2rem)] overflow-y-auto p-6"
        onClick={ev => ev.stopPropagation()}
      >
        {children}
      </div>
    </div>
  )
}

export default function ExpressAnalyseButton({ variant = 'button' }: Props) {
  const { t } = useTranslation()
  const router = useRouter()
  const e = t.analyses
  const quickLabel = t.dashboard.quickExpress

  const [showModal, setShowModal]   = useState(false)
  const [nom, setNom]               = useState('')
  const [loading, setLoading]       = useState(false)
  const [error, setError]           = useState('')

  function openModal() {
    setNom('')
    setError('')
    setShowModal(true)
  }

  async function handleSubmit(ev: React.FormEvent) {
    ev.preventDefault()
    if (!nom.trim()) { setError(e.expressRequired); return }
    setLoading(true)
    setError('')
    try {
      // Créer l'analyse
      const res = await fetch('/api/analyses', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ nom: nom.trim(), demarcheFlash: true }),
      })
      const data = await res.json()
      if (!res.ok) {
        // Jamais de code technique brut : message traduit connu, sinon libellé d'erreur générique.
        const known = typeof data.error === 'string' ? (t.apiErrors as Record<string, string>)[data.error] : undefined
        throw new Error(known ?? t.error)
      }
      const id = data.analyse.id
      // Débloquer tous les ateliers pour le mode express
      await fetch(`/api/analyses/${id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ atelierCourant: 5 }),
      })
      router.push(`/analyses/${id}/atelier/1?mode=flash`)
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : t.error)
      setLoading(false)
    }
  }

  return (
    <>
      {variant === 'button' ? (
        <button
          onClick={openModal}
          className="btn-secondary flex items-center gap-2 text-sm"
          title={e.expressSubtitle}
        >
          <Zap size={15} aria-hidden="true" /> {e.expressBtn}
        </button>
      ) : (
        <button
          onClick={openModal}
          className="flex items-center gap-2 px-2 py-1.5 pointer-coarse:min-h-11 rounded-lg hover:bg-gray-50 text-sm text-gray-700 w-full text-left"
        >
          <Zap size={15} className="inline align-[-0.15em] mr-1" aria-hidden="true" />{quickLabel}
        </button>
      )}

      {showModal && (
        <ExpressDialog onClose={() => setShowModal(false)}>
            <div className="flex items-center gap-3 mb-4">
              <span className="text-3xl"><Zap size={28} aria-hidden="true" /></span>
              <div>
                <h2 id="express-analyse-title" className="text-lg font-bold text-gray-900">{e.expressTitle}</h2>
                <p className="text-sm text-gray-500">{e.expressSubtitle}</p>
              </div>
            </div>

            <div className="bg-amber-50 border border-amber-200 rounded-xl p-3 mb-5">
              <p className="text-xs text-amber-800">{e.expressInfo}</p>
            </div>

            {error && (
              <div className="bg-red-50 border border-red-200 text-red-700 rounded-xl px-4 py-2 text-sm mb-4">
                {error}
              </div>
            )}

            <form onSubmit={handleSubmit} className="space-y-4">
              <div>
                <label className="label">
                  {t.newAnalysis.name} <span className="text-red-500">*</span>
                </label>
                <input
                  type="text"
                  required
                  value={nom}
                  onChange={ev => setNom(ev.target.value)}
                  className="input"
                  placeholder={e.expressNamePh}
                />
              </div>
              <div className="flex gap-3 pt-1">
                <button
                  type="button"
                  onClick={() => setShowModal(false)}
                  className="btn-secondary flex-1"
                >
                  {t.newAnalysis.cancelBtn}
                </button>
                <button
                  type="submit"
                  disabled={loading}
                  className="btn-primary flex-1 bg-amber-700 hover:bg-amber-800 disabled:opacity-50"
                >
                  {loading ? e.expressStarting : e.expressStart}
                </button>
              </div>
            </form>
        </ExpressDialog>
      )}
    </>
  )
}
