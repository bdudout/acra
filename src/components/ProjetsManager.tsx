'use client'

// ─── Onglet Projets : liste des projets 360 (analyses PROJET_360) ────────────
// Recherche rapide, filtre par statut et tri par colonne (lib/projets-liste) ; le lancement d'un projet se fait dans
// sa page dédiée (/projets/nouveau) ; le portefeuille (domaines × projets) reste disponible en export Excel.

import { useId, useMemo, useState } from 'react'
import Link from 'next/link'
import { ArrowDown, ArrowUp, Download, Plus } from 'lucide-react'
import { useTranslation } from '@/lib/i18n/context'
import EnTetePage from '@/components/ui/EnTetePage'
import { BoutonTris, CARTES } from '@/components/tableau-cartes'
import ModuleGuide from '@/components/ModuleGuide'
import AssocierAnalyseCyber from '@/components/projet360/AssocierAnalyseCyber'
import VueListeToggle, { useModeVue } from '@/components/VueListeToggle'
import { Cloud, CloudLightning, CloudSun, Sun, type LucideIcon } from 'lucide-react'
import { filtrerTrierProjets, type TriProjets } from '@/lib/projets-liste'
import Illustration from '@/components/ui/Illustration'

export interface ProjetRow { id: string; nom: string; statut: string; risques: number; updatedAt: string; analyses?: { id: string; nom: string }[]
  /** Météo réglée par le chef de projet (lib/projet-meteo) et date de mise en service (AAAA-MM-JJ). */
  meteo?: string | null; miseEnService?: string | null }

const METEO_ICONE: Record<string, LucideIcon> = { SOLEIL: Sun, SOLEIL_NUAGE: CloudSun, NUAGE: Cloud, ORAGE: CloudLightning }
const METEO_COULEUR: Record<string, string> = { SOLEIL: 'text-amber-500', SOLEIL_NUAGE: 'text-amber-400', NUAGE: 'text-gray-500', ORAGE: 'text-red-600' }
const field = 'block min-h-10 w-full rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm dark:bg-gray-800 dark:border-gray-600'
const pastille = 'inline-block rounded-full bg-gray-100 px-2.5 py-0.5 text-sm text-gray-700 dark:bg-gray-700 dark:text-gray-200'

export default function ProjetsManager({ projets, canCreate, titre, sousTitre }: { projets: ProjetRow[]; canCreate: boolean; /** Titre et sous-titre rendus côté serveur (vocabulaire de l'organisation). */ titre?: string; sousTitre?: string }) {
  const { t, locale } = useTranslation()
  const p = t.projets
  const statusLabels = t.statusLabels as Record<string, string>
  const [q, setQ] = useState('')
  const [statut, setStatut] = useState('')
  const [tri, setTri] = useState<TriProjets>('updatedAt')
  const [trisOuverts, setTrisOuverts] = useState(false)
  const idEntete = useId()
  const [sens, setSens] = useState<'asc' | 'desc'>('desc')
  // Présentation : liste simple (défaut) ou cartes détaillées, mémorisée par navigateur.
  const [modeVue, setModeVue] = useModeVue('acra-vue-projets', 'liste')
  const meteos = t.projet360.presentation.meteo as Record<string, string>
  // Analyses liées depuis cette page (le bouton « Associer une analyse cyber » disparaît une fois l'association faite).
  const [liees, setLiees] = useState<Record<string, { id: string; nom: string }[]>>({})
  const lignes = useMemo(() => projets.map(pr => (liees[pr.id] ? { ...pr, analyses: [...(pr.analyses ?? []), ...liees[pr.id]] } : pr)), [projets, liees])
  const statuts = useMemo(() => [...new Set(lignes.map(pr => pr.statut))], [lignes])
  const visibles = useMemo(() => filtrerTrierProjets(lignes, { q, statut, tri, sens }), [lignes, q, statut, tri, sens])

  // Premier clic : sens naturel de la colonne (texte croissant, nombres et dates décroissants) ; clic suivant : inverse.
  function trierPar(col: TriProjets) {
    if (col === tri) setSens(s => (s === 'asc' ? 'desc' : 'asc'))
    else { setTri(col); setSens(col === 'nom' || col === 'statut' ? 'asc' : 'desc') }
  }
  const entete = (col: TriProjets, label: string) => (
    <th className={`${CARTES.th} px-4 py-3`} aria-sort={tri === col ? (sens === 'asc' ? 'ascending' : 'descending') : 'none'}>
      <button type="button" onClick={() => trierPar(col)} aria-label={p.sortBy.replace('{col}', label)} className="inline-flex min-h-6 items-center gap-1 text-left hover:text-gray-900 dark:hover:text-gray-100 max-lg:min-h-11">
        {label}{tri === col && (sens === 'asc' ? <ArrowUp size={12} aria-hidden="true" /> : <ArrowDown size={12} aria-hidden="true" />)}
      </button>
    </th>
  )

  return (
    <div>
      <EnTetePage titre={titre ?? p.title} sousTitre={<p className="max-w-3xl">{sousTitre ?? p.subtitle}</p>}
        actions={canCreate && <Link href="/projets/nouveau" className="btn-primary text-sm inline-flex min-h-10 items-center gap-1.5"><Plus size={16} aria-hidden="true" />{p.launch}</Link>} />
      <div className="space-y-4">
      <ModuleGuide guide={p.guide} replie />
      {projets.length > 0 && (
        <div className="flex flex-wrap items-end gap-3">
          <label className="w-full text-sm text-gray-700 dark:text-gray-300 sm:w-72">{p.search}
            <input aria-label={p.search} type="search" value={q} placeholder={p.searchPlaceholder} onChange={e => setQ(e.target.value)} className={`${field} mt-1`} />
          </label>
          <label className="w-full text-sm text-gray-700 dark:text-gray-300 sm:w-56">{p.statutFilter}
            <select aria-label={p.statutFilter} value={statut} onChange={e => setStatut(e.target.value)} className={`${field} mt-1`}>
              <option value="">{p.allStatuts}</option>
              {statuts.map(s => <option key={s} value={s}>{statusLabels[s] ?? s}</option>)}
            </select>
          </label>
          <div className="flex flex-wrap items-center gap-2 sm:ml-auto">
            <VueListeToggle mode={modeVue} onChange={setModeVue} />
            <a href={`/api/projets/portefeuille?format=xlsx&lang=${locale}`} className="btn-secondary text-sm inline-flex min-h-10 items-center gap-1.5"><Download size={16} aria-hidden="true" />{p.exportPortefeuille}</a>
          </div>
        </div>
      )}
      {/* Pas de zone de défilement : elle couperait le menu « Associer une analyse cyber ». */}
      <div className="card">
        {projets.length === 0 ? <div className="p-6 text-center text-base text-gray-600"><Illustration id="V8" />{p.empty}</div> : visibles.length === 0 ? <div className="p-6 text-center text-base text-gray-600"><Illustration id="V12" />{p.noMatch}</div> : modeVue === 'detail' ? (
          <div className="grid gap-4 p-4 sm:grid-cols-2 xl:grid-cols-3">
            {visibles.map(pr => {
              const Meteo = pr.meteo ? METEO_ICONE[pr.meteo] : null
              return (
                <article key={pr.id} aria-label={pr.nom} className="rounded-xl border border-gray-200 p-4 dark:border-gray-700">
                  <div className="flex items-start justify-between gap-2">
                    <Link href={`/projets/${pr.id}`} className="font-semibold text-ebios-700 hover:underline wrap-break-word">{pr.nom}</Link>
                    {Meteo && <Meteo size={24} aria-hidden="true" className={`shrink-0 ${METEO_COULEUR[pr.meteo!] ?? 'text-gray-500'}`} />}
                  </div>
                  <p className="mt-1.5"><span className={pastille}>{statusLabels[pr.statut] ?? pr.statut}</span></p>
                  {pr.meteo && <p className="mt-2 text-sm font-medium text-gray-700 dark:text-gray-200">{meteos[pr.meteo] ?? pr.meteo}</p>}
                  <dl className="mt-3 grid grid-cols-2 gap-2 text-sm">
                    <div><dt className="text-gray-500">{p.colRisques}</dt><dd className="font-semibold tabular-nums text-gray-800 dark:text-gray-100">{pr.risques}</dd></div>
                    <div><dt className="text-gray-500">{t.projet360.presentation.miseEnService}</dt><dd className="font-semibold text-gray-800 dark:text-gray-100">{pr.miseEnService ? new Date(`${pr.miseEnService}T00:00:00`).toLocaleDateString(locale) : '—'}</dd></div>
                  </dl>
                  <div className="mt-3 text-sm">
                    {(pr.analyses ?? []).map(a => <Link key={a.id} href={`/analyses/${a.id}`} className="block text-ebios-700 hover:underline">{a.nom}</Link>)}
                    {canCreate && (pr.analyses ?? []).length === 0 && <AssocierAnalyseCyber compact projetId={pr.id} canCreate={canCreate} onLinked={a => setLiees(m => ({ ...m, [pr.id]: [...(m[pr.id] ?? []), a] }))} />}
                  </div>
                  <p className="mt-3 text-sm text-gray-500">{p.colMaj} {new Date(pr.updatedAt).toLocaleDateString(locale)}</p>
                </article>
              )
            })}
          </div>
        ) : (
          <>
          <div className="p-3 lg:hidden"><BoutonTris ouvert={trisOuverts} onBascule={() => setTrisOuverts(o => !o)} controle={idEntete} /></div>
          <table className={CARTES.table}>
            <thead id={idEntete} className={CARTES.thead(trisOuverts)}><tr className={CARTES.trEntete}>
              {entete('nom', p.colNom)}{entete('statut', p.colStatut)}{entete('risques', p.colRisques)}
              <th className={`${CARTES.th} px-4 py-3 max-lg:hidden`}>{p.colAnalyses}</th>
              {entete('updatedAt', p.colMaj)}
            </tr></thead>
            <tbody className={CARTES.tbody}>
              {visibles.map(pr => (
                <tr key={pr.id} className={`${CARTES.tr} dark:divide-gray-700`}>
                  <td className={`${CARTES.td} ${CARTES.large} lg:px-4 font-semibold`}><Link href={`/projets/${pr.id}`} className="text-base text-ebios-700 hover:underline wrap-break-word">{pr.nom}</Link></td>
                  <td data-libelle={p.colStatut} className={`${CARTES.td} ${CARTES.libelle} lg:px-4`}><span className={pastille}>{statusLabels[pr.statut] ?? pr.statut}</span></td>
                  <td data-libelle={p.colRisques} className={`${CARTES.td} ${CARTES.libelle} lg:px-4 tabular-nums`}>{pr.risques}</td>
                  <td data-libelle={p.colAnalyses} className={`${CARTES.td} ${CARTES.libelle} ${CARTES.large} lg:px-4`}>
                    <ul className="space-y-0.5">
                      {(pr.analyses ?? []).map(a => <li key={a.id}><Link href={`/analyses/${a.id}`} className="text-ebios-700 hover:underline">{a.nom}</Link></li>)}
                    </ul>
                    {canCreate && (pr.analyses ?? []).length === 0 && (
                      <AssocierAnalyseCyber compact projetId={pr.id} canCreate={canCreate}
                        onLinked={a => setLiees(m => ({ ...m, [pr.id]: [...(m[pr.id] ?? []), a] }))} />
                    )}
                  </td>
                  <td data-libelle={p.colMaj} className={`${CARTES.td} ${CARTES.libelle} lg:px-4 text-gray-600`}>{new Date(pr.updatedAt).toLocaleDateString(locale)}</td>
                </tr>
              ))}
            </tbody>
          </table>
          </>
        )}
      </div>
      </div>
    </div>
  )
}
