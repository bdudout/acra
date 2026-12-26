'use client'

// ─── Vignette d'une analyse (liste /analyses) ─────────────────────────────────
//
// Carte récapitulative d'une analyse EBIOS : statut, atelier courant, compteurs
// (sources de risque, scénarios, risques, mesures) et niveaux de risque
// classés selon l'échelle de leur organisation. Cliquable → ouvre l'analyse.

import { CheckCircle2, Landmark, Settings } from 'lucide-react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useTranslation } from '@/lib/i18n/context'
import { compterNiveaux, traduirePalier, type NiveauDeRisque } from '@/lib/risk-scale'
import { couleurPalier } from '@/components/PastilleNiveau'
import { cleLibelleMethode, estFinalisee, parcoursEnAteliers } from '@/lib/dashboard-statut'
import { avancementAnalyse, cleLibelleStatut } from '@/lib/analyse-statut-affichage'

interface Analyse {
  id: string
  nom: string
  statut: string
  /** Date d'approbation : une TERMINE approuvée s'affiche « Approuvée » (fusion visuelle). */
  approuveLe?: Date | string | null
  atelierCourant: number
  /** Méthode d'analyse ; absente = EBIOS RM. Les étapes « Atelier n/5 » ne valent que pour EBIOS RM. */
  methode?: string | null
  updatedAt: Date | string
  isSocle?: boolean
  risques: { niveauRisque: number; niveauResiduel: number | null; strategie: string; niveau: NiveauDeRisque | null }[]
  mesures: { statut: string; priorite: number }[]
  _count: { sourcesRisque: number; scenariosStrategiques: number; risques: number; mesures: number }
}

interface Props {
  analyses: Analyse[]
  /** Paliers de l'échelle affichée, du plus bas au plus haut. */
  niveaux: NiveauDeRisque[]
}

const STRAT_COLORS: Record<string, string> = {
  REDUIRE: '#3b82f6',
  ACCEPTER: '#22c55e',
  TRANSFERER: '#f59e0b',
  REFUSER: '#ef4444',
  SURVEILLER: '#8b5cf6',
}

export default function AnalysesChart({ analyses, niveaux }: Props) {
  const { t } = useTranslation()
  const router = useRouter()
  const c = t.dashboard.chart
  const nom = (n: NiveauDeRisque) => traduirePalier(n.label, t.niveauxRisque)

  if (analyses.length === 0) return null

  // Limiter l'affichage à 8 analyses pour lisibilité
  const shown = analyses.slice(0, 8)
  const maxRisques = Math.max(...shown.map(a => a._count.risques), 1)

  const colonnes: [string, string][] = [
    [c.colAnalyse, 'text-left pr-3'], [c.colProgress, 'text-left px-2'], [c.colSR, 'text-right px-2'], [c.colScenarios, 'text-right px-2'],
    [c.colRisks, 'text-left px-2'], [nom(niveaux[niveaux.length - 1]), 'text-right px-2'], [c.colProfile, 'text-left pl-3'],
  ]
  // Téléphone : chaque ligne devient une carte, chaque valeur porte le nom de sa colonne (rôles ARIA explicites : `display` les efface).
  const cellule = 'max-sm:flex max-sm:min-h-6 max-sm:items-center max-sm:justify-between max-sm:gap-3 sm:py-3 sm:px-2'
  const intitule = (texte: string) => <span aria-hidden="true" className="text-sm text-gray-600 sm:hidden">{texte}</span>

  return (
    <div className="space-y-4">
      {/* Tableau comparatif */}
      <div className="sm:overflow-x-auto">
        <table role="table" className="w-full text-sm max-sm:block">
          <thead role="rowgroup" className="max-sm:sr-only">
            <tr role="row" className="border-b border-gray-200">
              {colonnes.map(([nom, cls]) => <th key={nom} role="columnheader" scope="col" className={`py-2 text-xs font-semibold text-gray-600 ${cls}`}>{nom}</th>)}
            </tr>
          </thead>
          <tbody role="rowgroup" className="divide-y divide-gray-200 max-sm:block">
            {shown.map(a => {
              const fini = estFinalisee(a.statut)
              const enAteliers = parcoursEnAteliers(a.methode)
              const pct = avancementAnalyse(a.statut, a.atelierCourant)
              const profil = compterNiveaux(a.risques.map(r => r.niveau), niveaux).reverse()
              const critiques = profil[0].nombre

              return (
                <tr
                  key={a.id}
                  role="row"
                  className="hover:bg-gray-50 cursor-pointer transition-colors max-sm:block max-sm:space-y-1 max-sm:py-3"
                  onClick={() => router.push(`/analyses/${a.id}`)}
                  title={c.openAnalysis.replace('{nom}', a.nom)}
                >
                  <td role="cell" className="max-sm:block max-sm:pb-1 sm:min-w-40 sm:py-3 sm:pr-3">
                    <div className="flex items-start gap-1.5">
                      <Link href={`/analyses/${a.id}`} onClick={e => e.stopPropagation()} className="min-w-0 font-medium text-ebios-700 text-sm wrap-break-word hover:underline max-sm:text-base">
                        {a.nom}
                      </Link>
                      {a.isSocle && (
                        <span className="text-xs shrink-0" title={t.a11y.baselineAnalysis}><Landmark size={18} aria-hidden="true" /></span>
                      )}
                    </div>
                    <div className={`text-sm mt-0.5 ${fini ? 'text-green-700' : 'text-gray-600'}`}>
                      {fini ? <><CheckCircle2 size={12} className="inline align-[-0.15em] mr-1" aria-hidden="true" />{t.statusLabels[cleLibelleStatut(a.statut, !!a.approuveLe)] ?? c.statusDone}</> : !enAteliers ? (t.methodes as Record<string, string>)[cleLibelleMethode(a.methode)] : <><Settings size={12} className="inline align-[-0.15em] mr-1" aria-hidden="true" />{`${c.statusAtelier} ${a.atelierCourant}/5`}</>}
                    </div>
                  </td>
                  <td role="cell" className={cellule}>
                    {intitule(c.colProgress)}
                    {!fini && !enAteliers ? <span className="text-gray-600">—</span> : <div className="flex items-center gap-2">
                      <div className="w-16 bg-gray-200 rounded-full h-2 shrink-0 xl:w-20">
                        <div
                          className={`h-2 rounded-full ${pct === 100 ? 'bg-green-600' : 'bg-ebios-500'}`}
                          style={{ width: `${pct}%` }}
                        />
                      </div>
                      <span className="w-9 text-right text-sm tabular-nums text-gray-600">{pct}%</span>
                    </div>}
                  </td>
                  <td role="cell" className={`${cellule} sm:text-right`}>
                    {intitule(c.colSR)}
                    <span className="text-sm font-medium tabular-nums text-gray-700">{a._count.sourcesRisque}</span>
                  </td>
                  <td role="cell" className={`${cellule} sm:text-right`}>
                    {intitule(c.colScenarios)}
                    <span className="text-sm font-medium tabular-nums text-gray-700">{a._count.scenariosStrategiques}</span>
                  </td>
                  <td role="cell" className={cellule}>
                    {intitule(c.colRisks)}
                    {/* Barre proportionnelle */}
                    <div className="flex items-center gap-1.5">
                      <div className="w-10 bg-gray-200 rounded-full h-2 shrink-0">
                        <div
                          className="h-2 rounded-full bg-ebios-500"
                          style={{ width: `${(a._count.risques / maxRisques) * 100}%` }}
                        />
                      </div>
                      <span className="text-sm font-medium tabular-nums text-gray-700">{a._count.risques}</span>
                    </div>
                  </td>
                  <td role="cell" className={`${cellule} sm:text-right`}>
                    {intitule(nom(niveaux[niveaux.length - 1]))}
                    {critiques > 0 ? (
                      <span className="inline-block text-sm font-bold px-2 py-0.5 rounded-full bg-red-100 text-red-700">
                        {critiques}
                      </span>
                    ) : (
                      <span className="text-sm text-gray-600">—</span>
                    )}
                  </td>
                  <td role="cell" className={`${cellule} sm:pl-3`}>
                    {intitule(c.colProfile)}
                    {a.risques.length > 0 ? (
                      <div className="flex gap-0.5 items-center" role="img"
                        aria-label={profil.filter(n => n.nombre > 0).map(n => `${nom(n)} : ${n.nombre}`).join(', ')}>
                        {/* Stacked mini-bar */}
                        {profil.filter(n => n.nombre > 0).map(n => (
                          <div
                            key={n.rang}
                            title={`${n.nombre} ${nom(n)}`}
                            className="h-4 rounded-xs shrink-0"
                            style={{ width: `${(n.nombre / a.risques.length) * 64}px`, backgroundColor: couleurPalier(n), minWidth: '6px' }}
                          />
                        ))}
                      </div>
                    ) : (
                      <span className="text-sm text-gray-600 italic">{c.noRisk}</span>
                    )}
                  </td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>

      {/* Légende */}
      <div className="flex flex-wrap gap-x-4 gap-y-1 pt-3 border-t border-gray-200 text-sm text-gray-600">
        {[...niveaux].reverse().map(n => (
          <div key={n.rang} className="flex items-center gap-1.5">
            <div className="w-3 h-3 rounded-xs" style={{ backgroundColor: couleurPalier(n) }} />
            <span>{nom(n)}</span>
          </div>
        ))}
        <div className="sm:ml-auto">{c.srLegend}</div>
      </div>
    </div>
  )
}
