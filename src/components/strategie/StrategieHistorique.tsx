'use client'

// ─── Stratégie : historique après validation (lot S1b) ───────────────────────
// Évolutions tracées après validation (type, avant / après lisible, justification, auteur, date) et écart entre le
// cadre validé et le cadre courant (`ecartCadre`, calculé par l'API). API : /api/strategies/[id]/historique.
import { useEffect, useState } from 'react'
import { CARTES } from '@/components/tableau-cartes'
import { useTranslation } from '@/lib/i18n/context'
import { resumeValeurs, type ContexteResume } from '@/lib/strategie-ui'
import type { EcartCadre } from '@/lib/strategie'

interface Evolution { id: string; type: string; avant: unknown; apres: unknown; justification: string; auteurNom: string | null; createdAt: string }
interface Historique {
  statut: string; valideeLe: string | null; evolutions: Evolution[]
  ecart: Pick<EcartCadre, 'identique'> & { axes: Record<'ajoutes' | 'modifies' | 'supprimes', { id: string; titre?: string; apres?: { titre: string } }[]>; objectifs: Record<'ajoutes' | 'modifies' | 'supprimes', { id: string; titre?: string; apres?: { titre: string } }[]> }
  rattachementsDepuisValidation: unknown[]
}

export default function StrategieHistorique({ id, axes, elements }: { id: string; axes: Map<string, string>; elements: Map<string, string> }) {
  const { t, locale } = useTranslation()
  const s = t.strategie
  const h = s.ui.historique
  const [data, setData] = useState<Historique | null>(null)

  useEffect(() => {
    fetch(`/api/strategies/${id}/historique`).then(r => (r.ok ? r.json() : null)).then(setData).catch(() => {})
  }, [id])

  if (!data) return <p className="text-sm text-gray-600 dark:text-gray-400">{s.ui.chargement}</p>
  if (!data.valideeLe) return <p className="text-sm text-gray-600 dark:text-gray-300">{h.nonValidee}</p>

  const ctx: ContexteResume = { champs: s.ui.champs, sources: s.ui.sources, provenances: s.provenances, axes, elements, locale, gabarit: s.ui.gabaritChamp }
  const groupes = [
    [h.axesAjoutes, data.ecart.axes.ajoutes], [h.axesModifies, data.ecart.axes.modifies], [h.axesSupprimes, data.ecart.axes.supprimes],
    [h.objectifsAjoutes, data.ecart.objectifs.ajoutes], [h.objectifsModifies, data.ecart.objectifs.modifies], [h.objectifsSupprimes, data.ecart.objectifs.supprimes],
  ] as const

  return (
    <div className="space-y-6">
      <section className="card p-4 sm:p-6" aria-labelledby="historique-evolutions">
        <h2 id="historique-evolutions" className="text-xl font-semibold text-gray-900 dark:text-gray-100 mb-3">{h.titre}</h2>
        {data.evolutions.length === 0 ? <p className="text-sm text-gray-600 dark:text-gray-300">{h.vide}</p> : (
          <div>
            <table className={CARTES.table}>
              <thead className="border-b border-gray-200 text-left text-sm text-gray-600 dark:border-gray-700 dark:text-gray-300 max-lg:hidden">
                <tr>{[h.colDate, h.colType, h.colAvant, h.colApres, h.colJustification, h.colAuteur].map(c => <th key={c} scope="col" className="px-3 py-2 font-semibold">{c}</th>)}</tr>
              </thead>
              <tbody className={CARTES.tbody}>
                {data.evolutions.map(e => (
                  <tr key={e.id} className={`${CARTES.tr} max-lg:px-0`}>
                    <td data-libelle={h.colDate} className={`${CARTES.td} ${CARTES.libelle}`}>{new Date(e.createdAt).toLocaleString(locale)}</td>
                    <td data-libelle={h.colType} className={`${CARTES.td} ${CARTES.libelle}`}>{(s.evolutions as Record<string, string>)[e.type] ?? e.type}</td>
                    <td data-libelle={h.colAvant} className={`${CARTES.td} ${CARTES.libelle} ${CARTES.large} wrap-break-word`}>{resumeValeurs(e.avant, ctx)}</td>
                    <td data-libelle={h.colApres} className={`${CARTES.td} ${CARTES.libelle} ${CARTES.large} wrap-break-word`}>{resumeValeurs(e.apres, ctx)}</td>
                    <td data-libelle={h.colJustification} className={`${CARTES.td} ${CARTES.libelle} ${CARTES.large} wrap-break-word`}>{e.justification || '—'}</td>
                    <td data-libelle={h.colAuteur} className={`${CARTES.td} ${CARTES.libelle}`}>{e.auteurNom ?? '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <section className="card p-4 sm:p-6 space-y-2" aria-labelledby="historique-ecart">
        <h2 id="historique-ecart" className="text-xl font-semibold text-gray-900 dark:text-gray-100">{h.ecart}</h2>
        {data.ecart.identique ? <p className="text-sm text-gray-600 dark:text-gray-300">{h.identique}</p> : groupes.filter(([, l]) => l.length > 0).map(([titre, l]) => (
          <div key={titre}>
            <h3 className="text-base font-semibold text-gray-700 dark:text-gray-300">{titre}</h3>
            <ul className="list-disc ml-5 text-sm">{l.map(x => <li key={x.id}>{x.apres?.titre ?? x.titre ?? x.id}</li>)}</ul>
          </div>
        ))}
        <p className="text-sm text-gray-600 dark:text-gray-300">{h.rattachesDepuis.replace('{n}', String(data.rattachementsDepuisValidation.length))}</p>
      </section>
    </div>
  )
}
