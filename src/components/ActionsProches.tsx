'use client'

// ─── « Compléter avant de créer » (docs/specs/plan-action-unique.md, R1) ─────
// Pendant la saisie du titre d'une action, montre les actions OUVERTES proches (GET plans-actions/proches). En choisir
// une n'écrit rien : le formulaire hôte garde la main, change le libellé de son bouton principal en « Compléter » et
// envoie `completer` (ou l'ajustement). Sans suggestion, ou si le serveur refuse, le formulaire reste inchangé.
import { useEffect, useRef, useState } from 'react'
import { useTranslation } from '@/lib/i18n/context'

export interface ActionProche { id: string; titre: string; porteur: string | null; echeance: string | null; statut: string; score: number }

const DELAI_MS = 350
const LONGUEUR_MIN = 4

export default function ActionsProches({ orgId, titre, selection, onSelection, recherche = false }: {
  /** Organisation de l'objet ; absente : organisation active de la session. */
  orgId?: string
  /** Titre en cours de saisie. */
  titre: string
  selection: ActionProche | null
  onSelection: (a: ActionProche | null) => void
  /** Recherche volontaire (rattachement) : dit qu'aucune action n'est proche, et n'offre pas d'en créer une. */
  recherche?: boolean
}) {
  const { t, locale } = useTranslation()
  const p = t.plansActions.proches
  const [resultat, setResultat] = useState<{ q: string; actions: ActionProche[] } | null>(null)
  const orgSession = useRef<string | null>(null)
  const q = titre.trim()
  const choisie = selection !== null

  useEffect(() => {
    if (choisie || q.length < LONGUEUR_MIN) return
    let annule = false
    const minuterie = setTimeout(async () => {
      try {
        let org = orgId ?? orgSession.current
        if (!org) {
          const r = await fetch('/api/org/active')
          org = r.ok ? ((await r.json()) as { activeOrgId?: string | null }).activeOrgId ?? null : null
          orgSession.current = org
        }
        if (!org || annule) return
        const r = await fetch(`/api/organizations/${encodeURIComponent(org)}/plans-actions/proches?titre=${encodeURIComponent(q)}`)
        const d = r.ok ? ((await r.json()) as { actions?: ActionProche[] }) : null
        if (!annule) setResultat({ q, actions: Array.isArray(d?.actions) ? d.actions : [] })
      } catch {
        if (!annule) setResultat(null)
      }
    }, DELAI_MS)
    return () => { annule = true; clearTimeout(minuterie) }
  }, [q, orgId, choisie])

  // Les propositions précédentes restent affichées pendant la frappe (pas de clignotement), sauf titre trop court.
  const actions = q.length >= LONGUEUR_MIN ? resultat?.actions ?? [] : []
  const vide = recherche && resultat?.q === q && actions.length === 0
  const detail = (a: ActionProche) => [
    a.porteur ?? t.plansActions.sansPorteur,
    a.echeance ? new Date(a.echeance).toLocaleDateString(locale, { timeZone: 'UTC' }) : t.plansActions.sansEcheance,
    (t.plansActions.statuts as Record<string, string>)[a.statut] ?? a.statut,
  ].join(' · ')
  const lien = 'inline-flex min-h-6 items-center text-left text-sm font-medium text-ebios-700 hover:underline pointer-coarse:min-h-11'
  const affiche = choisie || actions.length > 0 || vide

  return (
    <div className={affiche ? 'my-2 border-l-2 border-gray-300 pl-3 text-sm' : undefined}>
      <p role="status" className="font-medium text-gray-900 wrap-break-word">
        {selection ? p.choisie.replace('{titre}', selection.titre) : actions.length > 1 ? p.plusieurs.replace('{n}', String(actions.length)) : actions.length === 1 ? p.une : vide ? p.aucune : ''}
      </p>
      {selection ? (
        <>
          <p className="text-gray-600">{p.choisieAide} {p.intituleVisible}</p>
          <button type="button" onClick={() => onSelection(null)} className={lien}>{recherche ? p.changer : p.creer}</button>
        </>
      ) : actions.length > 0 && (
        <>
          {!recherche && <p className="text-gray-600">{p.aide}</p>}
          <ul className="mt-1 divide-y divide-gray-200">
            {actions.map(a => (
              <li key={a.id} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 py-1.5">
                <span className="min-w-0 flex-1 basis-48">
                  <span className="block text-gray-900 wrap-break-word">{a.titre}</span>
                  <span className="block text-gray-600">{detail(a)}</span>
                </span>
                <button type="button" aria-label={t.plansActions.fiche.actionNom.replace('{action}', p.completer).replace('{titre}', a.titre)} onClick={() => onSelection(a)} className={lien}>{p.completer}</button>
              </li>
            ))}
          </ul>
        </>
      )}
    </div>
  )
}
