'use client'

// ─── Feuille de route de toutes les actions (R6) ─────────────────────────────
// Une colonne par trimestre, plus « En retard » et « Sans échéance ». Mêmes filtres que la liste : la requête reprend
// les paramètres de l'URL. Côte à côte et défilant dans son cadre sur grand écran ; empilé sur téléphone.
import { useEffect, useMemo, useState } from 'react'
import Link from 'next/link'
import { useTranslation } from '@/lib/i18n/context'
import type { ActionItem } from '@/lib/action-items'
import type { MetaPagination } from '@/lib/pagination'
import { effectiveStatut } from '@/lib/risk-action'
import { colonnesFeuilleRoute, type ColonneFeuille } from './plan-unique'

const TAILLE = 100
const PAGES_MAX = 5

type ItemRecu = Omit<ActionItem, 'echeance'> & { echeance: string | null }

export default function FeuilleRouteActions({ filtres, version, onOuvrir }: {
  /** Paramètres de filtre de l'URL (sans page, taille, tri ni présentation). */
  filtres: string
  /** Change quand la liste doit être relue. */
  version: unknown
  /** Ouvre la fiche d'une action ; absent : pas de fiche (bilan consolidé). */
  onOuvrir?: (planId: string) => void
}) {
  const { t, locale } = useTranslation()
  const pa = t.plansActions, r = pa.feuille
  const [donnees, setDonnees] = useState<{ items: ActionItem[]; total: number } | null>(null)
  const [erreur, setErreur] = useState(false)
  const now = useMemo(() => new Date(), [])

  useEffect(() => {
    let annule = false
    ;(async () => {
      try {
        const recus: ItemRecu[] = []
        let total = 0
        for (let page = 1; page <= PAGES_MAX; page++) {
          const sp = new URLSearchParams(filtres)
          sp.set('tri', 'echeance'); sp.set('ordre', 'asc'); sp.set('taille', String(TAILLE)); sp.set('page', String(page))
          const res = await fetch(`/api/actions?${sp}`)
          if (!res.ok) throw new Error(String(res.status))
          const d = (await res.json()) as { items: ItemRecu[]; pagination?: MetaPagination }
          if (annule) return
          recus.push(...d.items)
          total = d.pagination?.total ?? recus.length
          if (page >= (d.pagination?.pages ?? 1)) break
        }
        setDonnees({ items: recus.map(i => ({ ...i, echeance: i.echeance ? new Date(i.echeance) : null })), total }); setErreur(false)
      } catch {
        if (!annule) setErreur(true)
      }
    })()
    return () => { annule = true }
  }, [filtres, version])

  const colonnes = useMemo(() => colonnesFeuilleRoute(donnees?.items ?? [], now), [donnees, now])
  if (erreur) return <p role="alert" className="text-base text-red-700">{r.erreur}</p>
  if (!donnees) return <p role="status" className="text-base text-gray-600">{t.loading}</p>
  if (colonnes.length === 0) return <p role="status" className="rounded-lg border border-gray-200 bg-white px-3 py-8 text-center text-gray-600">{pa.empty}</p>

  const titre = (c: ColonneFeuille) => c.trimestre ? r.trimestre.replace('{q}', String(c.trimestre.trimestre)).replace('{annee}', String(c.trimestre.annee))
    : c.cle === 'retard' ? r.enRetard : c.cle === 'sans' ? r.sansEcheance : r.autresDates
  const date = (d: Date) => d.toLocaleDateString(locale, { timeZone: 'UTC', day: '2-digit', month: '2-digit', year: 'numeric' })

  return (
    <>
      {donnees.total > donnees.items.length && <p role="status" className="mb-3 text-sm text-gray-700">{r.partielle.replace('{n}', String(donnees.items.length))}</p>}
      <div role="region" aria-label={r.feuille} tabIndex={0} className="card md:overflow-x-auto">
        <div className="max-md:divide-y max-md:divide-gray-200 md:flex md:min-w-full md:divide-x md:divide-gray-200">
          {colonnes.map(c => (
            <section key={c.cle} aria-labelledby={`feuille-${c.cle}`} className="min-w-0 p-4 md:w-60 md:shrink-0 md:grow">
              <h2 id={`feuille-${c.cle}`} className="mb-3 flex items-baseline justify-between gap-2 text-base font-semibold text-gray-900">
                {titre(c)} <span className="text-sm font-normal tabular-nums text-gray-600">{c.items.length}</span>
              </h2>
              {c.items.length === 0 ? <p className="text-sm text-gray-600">{r.vide}</p> : (
                <ul className="space-y-3">
                  {c.items.map(i => {
                    const classe = 'text-left text-base font-medium text-ebios-700 hover:underline wrap-break-word pointer-coarse:min-h-11'
                    return (
                      <li key={i.id} className="min-w-0">
                        {i.planActionId && onOuvrir ? <button type="button" onClick={() => onOuvrir(i.planActionId!)} className={classe}>{i.titre}</button>
                          : i.lien ? <Link href={i.lien} className={`block ${classe}`}>{i.titre}</Link>
                          : <p className="text-base font-medium text-gray-900 wrap-break-word">{i.titre}</p>}
                        <p className="text-sm text-gray-600 wrap-break-word">
                          {[i.porteur ?? pa.sansPorteur, i.echeance && date(i.echeance), c.cle !== 'retard' && pa.statuts[effectiveStatut(i, now)]].filter(Boolean).join(' · ')}
                        </p>
                      </li>
                    )
                  })}
                </ul>
              )}
            </section>
          ))}
        </div>
      </div>
    </>
  )
}
