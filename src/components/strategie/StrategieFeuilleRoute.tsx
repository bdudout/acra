'use client'

// ─── Stratégie : onglet « Feuille de route » (lot S4) ────────────────────────
// Grille axe × trimestre (tableau HTML, sans librairie de graphe) des échéances d'objectifs et d'actions rattachées
// VISIBLES (liste /api/actions déjà filtrée par rôle), colonne « Sans échéance », troncature signalée ; barre
// d'avancement par axe (% d'actions terminées, retards, objectifs échus) ; liens d'export PPTX et PDF.
// Calcul : lib/strategie-feuille-route (pur).
import { useEffect, useMemo, useRef, useState } from 'react'
import { FileText, Presentation } from 'lucide-react'
import { useTranslation } from '@/lib/i18n/context'
import { feuilleDeRouteStrategie, TRIMESTRES_MAX, type ActionFeuilleSource, type AxeFeuilleSource, type Jalon } from '@/lib/strategie-feuille-route'

export interface StrategieFeuilleRouteProps {
  id: string
  periodeDebut: string | null
  periodeFin: string | null
  axes: AxeFeuilleSource[]
  actions: ActionFeuilleSource[]
}

export default function StrategieFeuilleRoute({ id, periodeDebut, periodeFin, axes, actions }: StrategieFeuilleRouteProps) {
  const { t, locale } = useTranslation()
  const f = t.strategie.feuilleRoute
  const feuille = useMemo(() => feuilleDeRouteStrategie({ periodeDebut, periodeFin, axes }, actions, new Date()), [periodeDebut, periodeFin, axes, actions])
  // Trimestre en cours : repéré et amené à l'écran quand la grille est plus large que la page.
  const maintenant = new Date().toISOString()
  const grille = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const g = grille.current, c = g?.querySelector<HTMLElement>('[aria-current="date"]'), axe = g?.querySelector<HTMLElement>('th')
    if (g && c) g.scrollLeft = c.offsetLeft - (axe?.offsetWidth ?? 0)
  }, [feuille.trimestres.length])
  // Fuseau du navigateur, lu après le montage : l'export affiche les mêmes jours que l'écran.
  const [tz, setTz] = useState('UTC')
  useEffect(() => { setTz(Intl.DateTimeFormat().resolvedOptions().timeZone) }, [])
  const horsGrille = feuille.axes.some(a => a.horsGrille.length > 0)
  const date = (d: string | null) => (d ? new Date(d).toLocaleDateString(locale, { timeZone: 'UTC' }) : '')
  const detail = (a: { terminees: number; total: number }) => f.avancementDetail.replace('{faits}', String(a.terminees)).replace('{total}', String(a.total))

  const jalons = (liste: Jalon[], avecDate = false) => (liste.length === 0 ? null : (
    <ul className="space-y-1">
      {liste.map(j => (
        <li key={`${j.kind}-${j.id}`} className={`text-sm ${j.enRetard ? 'text-red-700 dark:text-red-300 font-medium' : 'text-gray-700 dark:text-gray-200'}`}>
          <span aria-hidden="true" className={j.kind === 'objectif' ? 'text-ebios-600 mr-1' : 'text-gray-500 dark:text-gray-400 mr-1'}>{j.kind === 'objectif' ? '◆' : '•'}</span>
          <span className="sr-only">{j.kind === 'objectif' ? f.objectif : f.action} : </span>
          {j.titre}
          {avecDate && j.echeance && <span className="text-gray-500"> ({date(j.echeance)})</span>}
          {j.enRetard && <span className="sr-only"> ({f.retard})</span>}
        </li>
      ))}
    </ul>
  ))

  const lienExport = 'btn-secondary text-sm inline-flex items-center gap-1.5'
  const g = feuille.global
  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-xl font-semibold text-gray-900 dark:text-gray-100">{f.titre}</h2>
          <p className="mt-1 text-sm text-gray-600 dark:text-gray-300">{f.intro}</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <a className={lienExport} href={`/api/strategies/${id}/export?format=pptx&lang=${locale}&tz=${encodeURIComponent(tz)}`} download><Presentation size={14} aria-hidden="true" />{f.exporterPptx}</a>
          <a className={lienExport} href={`/api/strategies/${id}/export?format=pdf&lang=${locale}&tz=${encodeURIComponent(tz)}`} download><FileText size={14} aria-hidden="true" />{f.exporterPdf}</a>
        </div>
      </div>

      <section aria-labelledby="avancement-titre" className="card space-y-4 p-4 sm:p-6">
        <h3 id="avancement-titre" className="text-base font-semibold text-gray-900 dark:text-gray-100">
          {f.avancementGlobal} : {g.pct == null ? f.nd : `${g.pct} %`} <span className="font-normal text-gray-600 dark:text-gray-300">— {detail(g)}</span>
        </h3>
        {feuille.axes.length === 0 && <p className="text-sm text-gray-500">{t.strategie.ui.aucunAxe}</p>}
        <ul className="space-y-2">
          {feuille.axes.map(a => {
            const pct = a.avancement.pct
            return (
              <li key={a.id} className="grid sm:grid-cols-[minmax(8rem,14rem)_1fr_auto] gap-x-3 gap-y-1 items-center text-sm">
                <span className="font-medium text-gray-800 dark:text-gray-100">{a.titre}</span>
                <div role="progressbar" aria-label={`${f.avancement} — ${a.titre}`} aria-valuemin={0} aria-valuemax={100} aria-valuenow={pct ?? undefined}
                  aria-valuetext={pct == null ? f.nd : `${pct} % — ${detail(a.avancement)}`} className="h-2.5 rounded-sm bg-gray-200 dark:bg-gray-700 overflow-hidden">
                  <div className={`h-full ${pct != null && pct >= 75 ? 'bg-green-600' : pct != null && pct >= 30 ? 'bg-amber-500' : 'bg-ebios-600'}`} style={{ width: `${pct ?? 0}%` }} />
                </div>
                <span className="text-sm text-gray-600 dark:text-gray-300">
                  {pct == null ? f.nd : `${pct} %`} — {detail(a.avancement)}
                  {a.avancement.enRetard > 0 && <span className="text-red-700 dark:text-red-300"> · {f.enRetard.replace('{n}', String(a.avancement.enRetard))}</span>}
                  {a.avancement.objectifsEchus > 0 && <span className="text-amber-700 dark:text-amber-300"> · {f.objectifsEchus.replace('{n}', String(a.avancement.objectifsEchus))}</span>}
                </span>
              </li>
            )
          })}
        </ul>
      </section>

      {feuille.tronquee && <p role="status" className="text-sm text-amber-700 dark:text-amber-300">{f.tronquee.replace('{total}', String(feuille.trimestresTotal)).replace('{max}', String(TRIMESTRES_MAX))}</p>}
      {feuille.trimestres.length === 0 && feuille.axes.length > 0 && <p className="text-sm text-gray-500">{f.grilleVide}</p>}
      {feuille.axes.length > 0 && (
        <div ref={grille} tabIndex={0} role="region" aria-label={f.titre} className="relative overflow-x-auto rounded-md border border-gray-200 dark:border-gray-700">
          <table className="min-w-full text-left align-top">
            <caption className="sr-only">{f.titre}</caption>
            <thead className="bg-gray-50 dark:bg-gray-800">
              <tr>
                <th scope="col" className="sticky left-0 z-10 bg-gray-50 dark:bg-gray-800 px-3 py-2 text-sm font-semibold text-gray-600 dark:text-gray-300">{f.colAxe}</th>
                {feuille.trimestres.map(q => (
                  <th key={q.cle} scope="col" aria-current={q.debut <= maintenant && maintenant <= q.fin ? 'date' : undefined}
                    className="px-3 py-2 text-sm font-semibold text-gray-600 dark:text-gray-300 whitespace-nowrap aria-[current=date]:bg-ebios-50 aria-[current=date]:text-ebios-700 dark:aria-[current=date]:bg-ebios-500/20 dark:aria-[current=date]:text-ebios-200">
                    {f.trimestre.replace('{q}', String(q.trimestre)).replace('{annee}', String(q.annee))}
                  </th>
                ))}
                <th scope="col" className="px-3 py-2 text-sm font-semibold text-gray-600 dark:text-gray-300 whitespace-nowrap">{f.sansEcheance}</th>
                {horsGrille && <th scope="col" className="px-3 py-2 text-sm font-semibold text-gray-600 dark:text-gray-300 whitespace-nowrap">{f.horsPeriode}</th>}
              </tr>
            </thead>
            <tbody>
              {feuille.axes.map(a => (
                <tr key={a.id} className="border-t border-gray-200 dark:border-gray-700 align-top">
                  <th scope="row" className="sticky left-0 z-10 bg-gray-50 dark:bg-gray-800 max-w-40 px-3 py-2 text-sm font-medium text-gray-800 dark:text-gray-100 min-w-[8rem]">{a.titre}</th>
                  {feuille.trimestres.map(q => <td key={q.cle} className="px-3 py-2 min-w-[9rem]">{jalons(a.cellules[q.cle])}</td>)}
                  <td className="px-3 py-2 min-w-[9rem]">{jalons(a.sansEcheance)}</td>
                  {horsGrille && <td className="px-3 py-2 min-w-[9rem]">{jalons(a.horsGrille, true)}</td>}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  )
}
