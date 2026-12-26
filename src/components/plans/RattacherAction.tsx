'use client'

// ─── « Rattacher à une action » (R2, R3) ─────────────────────────────────────
// Un constat ou un incident encore sans action : on cherche l'action qui traite déjà le sujet, puis on y ajoute un
// ajustement portant le lien exact vers l'objet source. L'objet source n'est pas modifié.
import { useState } from 'react'
import { useTranslation } from '@/lib/i18n/context'
import { isApiErrorCode } from '@/lib/api-error'
import ActionsProches, { type ActionProche } from '@/components/ActionsProches'
import FenetreModale from '@/components/FenetreModale'
import type { PlanActionLien } from '@/lib/plan-action'

export default function RattacherAction({ orgId, item, lien, onClose, onRattache }: {
  orgId: string
  item: { titre: string; description: string | null; echeance?: string | Date | null }
  lien: PlanActionLien
  onClose: () => void
  onRattache: () => void
}) {
  const { t } = useTranslation()
  const l = t.plansActions.liste, f = t.plansActions.fiche
  const [recherche, setRecherche] = useState(item.titre)
  const [choix, setChoix] = useState<ActionProche | null>(null)
  const [envoi, setEnvoi] = useState(false)
  const [erreur, setErreur] = useState<string | null>(null)

  async function rattacher() {
    if (!choix || envoi) return
    setEnvoi(true); setErreur(null)
    const res = await fetch(`/api/organizations/${orgId}/plans-actions/${choix.id}/ajustements`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ intitule: item.titre, ...(item.description ? { motif: item.description } : {}), ...(item.echeance ? { echeanceSouhaitee: new Date(item.echeance).toISOString().slice(0, 10) } : {}), lien }),
    }).catch(() => null)
    setEnvoi(false)
    if (res?.ok) { onRattache(); return }
    const d = (await res?.json().catch(() => null)) as { error?: string } | null
    setErreur(isApiErrorCode(d?.error) ? t.apiErrors[d.error] : f.erreur)
  }

  return (
    <FenetreModale titre={l.rattacher} onClose={onClose} className="max-w-lg space-y-4 p-4 sm:p-6">
      <div>
        <h2 className="text-xl font-bold text-gray-900">{l.rattacher}</h2>
        <p className="mt-1 text-sm text-gray-600">{l.rattacherAide}</p>
      </div>
      <p className="text-sm text-gray-700 wrap-break-word"><span className="block text-gray-600">{l.sujet}</span><span className="font-medium text-gray-900">{item.titre}</span></p>
      {!choix && (
        <label className="flex flex-col gap-1 text-sm font-medium text-gray-700">
          {l.rechercher}
          <input type="search" value={recherche} onChange={e => setRecherche(e.target.value)} className="input min-h-11 bg-white text-base font-normal" />
        </label>
      )}
      <ActionsProches orgId={orgId} titre={recherche} selection={choix} onSelection={setChoix} recherche />
      {erreur && <p role="alert" className="text-sm text-red-700">{erreur}</p>}
      <div className="flex flex-wrap justify-end gap-2">
        <button type="button" onClick={onClose} className="btn-secondary min-h-11 text-sm">{f.annuler}</button>
        <button type="button" onClick={rattacher} disabled={!choix || envoi} className="btn-primary min-h-11 text-sm">{l.rattacherBouton}</button>
      </div>
    </FenetreModale>
  )
}
