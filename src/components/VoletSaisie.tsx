'use client'

// ─── Volet de saisie ──────────────────────────────────────────────────────────
// VoletDetail qui ne perd pas une saisie : Échap, voile, Fermer et Annuler demandent confirmation s'il reste des
// modifications non enregistrées. À monter seulement quand il est ouvert. Incidents (qualification, risques), homologations.
import { useState, type ReactNode } from 'react'
import { AlertTriangle } from 'lucide-react'
import VoletDetail from '@/components/ui/VoletDetail'
import ConfirmDialog from '@/components/ConfirmDialog'
import { useTranslation } from '@/lib/i18n/context'

export default function VoletSaisie({ titre, sousTitre, modifie, onClose, pied, children }: {
  titre: ReactNode
  sousTitre?: ReactNode
  /** Vrai s'il reste une saisie non enregistrée. */
  modifie: boolean
  onClose: () => void
  /** Actions du volet ; `fermer` est à donner au bouton Annuler. */
  pied?: (fermer: () => void) => ReactNode
  children: ReactNode | ((fermer: () => void) => ReactNode)
}) {
  const { t } = useTranslation()
  const c = t.tierIdentity
  const [confirme, setConfirme] = useState(false)
  const fermer = () => { if (modifie) setConfirme(true); else onClose() }
  return (
    <VoletDetail largeur="large" titre={titre} sousTitre={sousTitre} onClose={fermer} pied={pied?.(fermer)}>
      {typeof children === 'function' ? children(fermer) : children}
      {confirme && (
        <ConfirmDialog title={c.quitterTitre} message={c.quitterTexte} confirmLabel={c.quitterOk} variant="warning" icon={<AlertTriangle size={24} aria-hidden="true" />}
          onCancel={() => setConfirme(false)} onConfirm={() => { setConfirme(false); onClose() }} />
      )}
    </VoletDetail>
  )
}
