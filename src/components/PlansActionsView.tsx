'use client'

// ─── Vue unifiée des plans d'action (page /actions) ───────────────────────────
//
// Table transverse agrégeant TOUTES les actions à mener, par ORIGINE métier
// (facettes : risque, conformité, contrôle, audit, régulateur, incident,
// résilience, préconisation, orpheline).
//
// Liste paginée CÔTÉ SERVEUR (lot V1, GET /api/actions?page=…) : facettes
// (origine/priorité/statut/échéance/porteur/q), filtre par entité, filtres PAR
// COLONNE façon tableur, tri et compteurs sont calculés sur le serveur avec les
// mêmes règles (lib action-items-liste) ; l'état vit dans l'URL (useListePaginee),
// deep-links historiques compris (?priorite=1, ?filtre=retard, ?statut=EN_RETARD).
// Les filtres de colonne circulent en CODES (origine, priorité, statut) et sont
// traduits ici à l'affichage. En-têtes = composant réutilisable `ColumnMenu`.
//
// Actions ORPHELINES (aucun lien source) : bandeau d'alerte + édition EN PLACE
// via l'éditeur réutilisable `PlanActionEditor` (PATCH plans-actions).
//
// Lot S2 : facettes « Catégorie » (famille de risque TIC du risque lié, sinon origine) et « Axe stratégique »
// (dont « Non rattachée ») ; menu « Rattacher à un axe » quand le serveur l'autorise (`rattachement.possible`).
//
// Lot G5a : bascule « Toutes / Mes actions » (`?mine=1`, filtre serveur sur l'utilisateur de la session), bloc compact
// des demandes de validation qui lui reviennent, badge « n j de retard » sur les actions échues.
//
// Un seul plan d'action (docs/specs/plan-action-unique.md) : une action occupe une ligne, avec toutes ses origines ; sa
// fiche s'ouvre dans un volet. Un constat ou un incident sans action se rattache à une action existante. Présentation
// « Feuille de route » (`?vue=feuille`) et export Excel reprennent les filtres de l'URL.

import { Fragment, useId, useMemo, useRef, useState } from 'react'
import Link from 'next/link'
import { useSearchParams } from 'next/navigation'
import { Clock, Download, ListFilter } from 'lucide-react'
import EnTetePage from '@/components/ui/EnTetePage'
import { useTranslation } from '@/lib/i18n/context'
import { ACTION_ORIGINES, ACTION_CATEGORIES, AXE_NON_RATTACHE, type ActionItem, type ActionOrigine, type ActionCategorie, type AxeRattache } from '@/lib/action-items'
import { isFamilleRisqueTic } from '@/lib/famille-risque-tic'
import RattacherAxeMenu, { type AxeDisponibleVue } from '@/components/RattacherAxeMenu'
import { effectiveStatut, ACTION_PRIORITES, type ActionPriorite } from '@/lib/risk-action'
import ColumnMenu from '@/components/ColumnMenu'
import PlanActionEditor from '@/components/PlanActionEditor'
import Pagination from '@/components/Pagination'
import { nextSort, type SortState, type SortDir } from '@/lib/table-sort'
import { toggleColumnValue, onlyColumnValue, clearColumnFilter, type ColumnFilters } from '@/lib/table-filter'
import FiltreEntite from '@/components/FiltreEntite'
import { useReferentielEntites } from '@/lib/use-referentiel-entites'
import { useListePaginee } from '@/lib/use-liste-paginee'
import type { MetaPagination } from '@/lib/pagination'
import { lireColonnes, ecrireColonnes, prioriteDepuisUrl, echeanceDepuisUrl, type ColonneFiltrable, type SyntheseActions } from '@/lib/action-items-liste'
import { joursDeRetard, type ValidationAFaire } from '@/lib/mes-actions'
import Illustration from '@/components/ui/Illustration'
import FicheAction from '@/components/plans/FicheAction'
import FeuilleRouteActions from '@/components/plans/FeuilleRouteActions'
import OriginesAction from '@/components/plans/OriginesAction'
import RattacherAction from '@/components/plans/RattacherAction'
import { lienExact } from '@/components/plans/plan-unique'
import type { PlanActionLien } from '@/lib/plan-action'

export interface SerializedActionItem extends Omit<ActionItem, 'echeance'> {
  echeance: string | null
}

interface ReponseActions {
  items: SerializedActionItem[]
  pagination?: MetaPagination
  synthese?: SyntheseActions
  valeurs?: Record<ColonneFiltrable, string[]>
  axes?: AxeRattache[]
  rattachement?: { possible: boolean; axes: AxeDisponibleVue[] }
  /** G5a : demandes de validation à traiter (seulement avec `mine=1`). */
  validations?: ValidationAFaire[]
}

interface Props {
  /** Organisation active — requis pour éditer une action orpheline en place. */
  orgId?: string
  /** Peut compléter une action (gouvernance des plans d'action dans l'organisation active). */
  peutGerer?: boolean
}

const PRIORITE_STYLE: Record<ActionPriorite, string> = {
  CRITIQUE: 'bg-red-100 text-red-800',
  MAJEUR: 'bg-orange-100 text-orange-800',
  MODERE: 'bg-yellow-100 text-yellow-800',
}
const STATUT_STYLE: Record<string, string> = {
  A_FAIRE: 'bg-gray-100 text-gray-700',
  EN_COURS: 'bg-blue-100 text-blue-800',
  FAIT: 'bg-green-100 text-green-800',
  // Neutre et appuyé : le jaune, l'orange et le rouge restent aux priorités.
  EN_RETARD: 'border border-gray-900 bg-white font-semibold text-gray-900 dark:border-gray-100',
}
const LIEN = 'inline-flex min-h-6 items-center text-sm font-medium text-ebios-700 hover:underline pointer-coarse:min-h-11'
const etiquette = 'flex min-w-0 flex-col gap-1 text-sm font-medium text-gray-700'
const champ = 'min-h-10 w-full rounded-lg border border-gray-300 bg-white px-3 py-3 text-base font-normal text-gray-900 pointer-coarse:min-h-11'

export default function PlansActionsView({ orgId, peutGerer = false }: Props) {
  const { t, locale } = useTranslation()
  const now = useMemo(() => new Date(), [])
  const liste = useListePaginee<ReponseActions>('/api/actions')

  // Édition en place d'une action ORPHELINE (aucune fiche source où l'ouvrir) —
  // réutilise l'éditeur commun PlanActionEditor (option 2, aussi utilisée en conformité).
  const [editId, setEditId] = useState<string | null>(null)
  const [filtresOuverts, setFiltresOuverts] = useState(false)
  const filtresId = useId()

  // Fiche d'une action, rattachement d'une ligne source, présentation.
  const [ficheId, setFicheId] = useState<string | null>(null)
  const [aRattacher, setARattacher] = useState<{ item: ActionItem; lien: PlanActionLien } | null>(null)
  const [version, setVersion] = useState(0)
  const relire = () => { setVersion(v => v + 1); liste.recharger() }
  const enFeuille = liste.param('vue') === 'feuille'
  const parametres = useSearchParams()
  const filtresUrl = useMemo(() => {
    const sp = new URLSearchParams(parametres.toString())
    for (const k of ['page', 'taille', 'vue']) sp.delete(k)
    return sp.toString()
  }, [parametres])

  // Filtres = paramètres de l'URL (deep-links historiques normalisés pour l'affichage des sélecteurs).
  const origine = liste.param('origine')
  const priorite = prioriteDepuisUrl(liste.param('priorite'))
  const statut = liste.param('statut')
  const echeance = echeanceDepuisUrl(new URLSearchParams({ echeance: liste.param('echeance'), filtre: liste.param('filtre') }))
  const porteur = liste.param('porteur')
  const categorie = liste.param('categorie')
  const axe = liste.param('axe')
  const mine = liste.param('mine') === '1'
  const validations = mine ? liste.data?.validations ?? [] : []
  const filtreEntite = { id: liste.param('entite'), sous: liste.param('sousEntites') !== '0' }
  const colParam = liste.param('col')
  const colFilters = useMemo(() => lireColonnes(colParam || null), [colParam])
  const tri = liste.param('tri')
  const sort: SortState | null = tri && tri !== 'defaut' ? { key: tri, dir: liste.param('ordre') === 'desc' ? 'desc' : 'asc' } : null
  const definirTri = (s: SortState | null) => liste.definir({ tri: s?.key ?? null, ordre: s?.dir ?? null })
  const onSort = (key: string) => definirTri(nextSort(sort, key))
  const onSortDir = (key: string, dir: SortDir) => definirTri({ key, dir })

  // Page courante réhydratée (ISO → Date).
  const visibles = useMemo<ActionItem[]>(
    () => (liste.data?.items ?? []).map((i) => ({ ...i, echeance: i.echeance ? new Date(i.echeance) : null })),
    [liste.data],
  )
  const summary = liste.data?.synthese
  // Lot S2 : libellé de catégorie (familles TIC : libellés du registre) ; options de la facette Axe ; menu de rattachement.
  const libelleCategorie = (c: ActionCategorie): string =>
    isFamilleRisqueTic(c) ? t.registre.familleTic.codes[c] : t.plansActions.categories[c]
  const axesFacette = liste.data?.axes ?? []
  const rattachement = liste.data?.rattachement
  const axesRattachables = rattachement?.possible ? rattachement.axes : []
  const montrerFacetteAxe = axesFacette.length > 0 || axesRattachables.length > 0 || !!axe
  const libelleAxe = (a: AxeRattache) => `${a.strategieTitre} — ${a.axeTitre}`
  const orphanCount = summary?.orphelines ?? 0

  // Filtres de colonne : le serveur filtre sur des CODES ; le menu affiche des libellés traduits.
  const libelle = (key: string, code: string): string => {
    switch (key) {
      case 'origine': return t.plansActions.origines[code as ActionOrigine] ?? code
      case 'priorite': return t.plansActions.priorites[code as ActionPriorite] ?? code
      case 'statut': return t.plansActions.statuts[code as keyof typeof t.plansActions.statuts] ?? code
      default: return code
    }
  }
  const codesFor = (key: string): string[] => liste.data?.valeurs?.[key as ColonneFiltrable] ?? []
  const codeDe = (key: string, label: string) => codesFor(key).find((c) => libelle(key, c) === label) ?? label
  const distinctFor = (key: string) => codesFor(key).map((c) => libelle(key, c)).sort((a, b) => a.localeCompare(b, undefined, { numeric: true, sensitivity: 'base' }))
  const allowedFor = (key: string) => (colFilters[key] ? new Set([...colFilters[key]].map((c) => libelle(key, c))) : undefined)
  const definirColonnes = (c: ColumnFilters) => liste.definir({ col: ecrireColonnes(c) })
  const onColToggle = (key: string, label: string) => definirColonnes(toggleColumnValue(colFilters, key, codeDe(key, label), codesFor(key)))
  const onColOnly = (key: string, label: string) => definirColonnes(onlyColumnValue(colFilters, key, codeDe(key, label)))
  const onColClear = (key: string) => definirColonnes(clearColumnFilter(colFilters, key))

  // Filtre par entité du référentiel (lot E5) : lien ou texte libre identique, sous-entités incluses par défaut.
  const entitesRef = useReferentielEntites()

  // Saisie du porteur : l'URL (et la requête serveur) suit après une courte pause, comme la recherche.
  const [porteurSaisi, setPorteurSaisi] = useState(porteur)
  const minuterie = useRef<ReturnType<typeof setTimeout> | null>(null)
  const saisirPorteur = (v: string) => {
    setPorteurSaisi(v)
    if (minuterie.current) clearTimeout(minuterie.current)
    minuterie.current = setTimeout(() => liste.definir({ porteur: v.trim() ? v : null }), 300)
  }
  const hasFilter = !!(origine || categorie || axe || priorite || statut || echeance || porteurSaisi.trim() || liste.recherche.trim() || Object.keys(colFilters).length)
  const clearAll = () => { if (minuterie.current) clearTimeout(minuterie.current); if (liste.recherche) liste.setRecherche(''); setPorteurSaisi(''); liste.definir({ origine: null, categorie: null, axe: null, priorite: null, statut: null, echeance: null, filtre: null, porteur: null, q: null, col: null }) }
  const chargementInitial = liste.loading && !liste.data
  // Audit UX C5 : aucune action du tout (synthèse calculée avant les filtres) → message dédié, sans KPI ni filtres.
  const aucuneAction = !chargementInitial && summary?.total === 0
  // Compteurs et filtres attendent la première réponse : affichés avant, ils disparaîtraient sous les yeux quand le plan est vide.
  const avecContenu = !chargementInitial && !aucuneAction

  const fmtDate = (d: Date | null) =>
    d ? new Intl.DateTimeFormat(locale, { day: '2-digit', month: '2-digit', year: 'numeric' }).format(d) : t.plansActions.sansEcheance
  const m = t.plansActions.mesActions
  const typesValidation = t.doubleValidation.types as Record<string, string>
  const BadgeRetard = ({ it }: { it: ActionItem }) => {
    const n = joursDeRetard(it, now)
    return n > 0 ? <span className="flex items-center gap-1 whitespace-nowrap text-sm font-semibold text-gray-900"><Clock size={14} aria-hidden="true" />{m.retard.replace('{n}', String(n))}</span> : null
  }

  const l = t.plansActions.liste, f = t.plansActions.fiche, vues = t.plansActions.feuille
  const nomAction = (action: string, titre: string) => f.actionNom.replace('{action}', action).replace('{titre}', titre)
  // Fonctions de rendu, pas des composants : le bouton survit au nouveau rendu et reprend le focus à la fermeture du volet.
  const badgeAjustements = (it: ActionItem) => {
    const { nouveaux = 0, proposes = 0 } = it.ajustements ?? {}
    const texte = nouveaux === 1 ? l.nouveau : nouveaux > 1 ? l.nouveaux.replace('{n}', String(nouveaux)) : proposes > 0 ? l.aAccepter.replace('{n}', String(proposes)) : null
    return texte && <span className="inline-block whitespace-nowrap rounded-full bg-blue-100 px-2 py-0.5 text-sm text-blue-800">{texte}</span>
  }
  /** « Mes actions » : objet qui m'est confié, déjà traité par l'action d'une autre personne. */
  const renvoi = ({ couvertePar: c }: ActionItem) => c && (
    <button type="button" onClick={() => setFicheId(c.planActionId)} className={`${LIEN} text-left`}>{l.traiteePar.replace('{titre}', c.titre)}</button>
  )
  /** Ouvrir la fiche (action), ou la source et le rattachement (constat, incident…). */
  const acces = (it: ActionItem) => {
    const planId = orgId ? it.planActionId : null
    const lien = orgId && peutGerer && !it.planActionId && it.statut !== 'FAIT' ? lienExact(it) : null
    return <>
      {planId ? <button type="button" aria-label={nomAction(f.ouvrir, it.titre)} onClick={() => setFicheId(planId)} className={LIEN}>{f.ouvrir}</button>
        : it.lien ? <Link href={it.lien} className={LIEN}>{it.lecture ? t.plansActions.voir : t.plansActions.open}</Link>
        : it.origine === 'orpheline' && orgId ? <button type="button" onClick={() => setEditId(editId === it.sourceId ? null : it.sourceId)} className={LIEN}>{t.plansActions.open}</button> : null}
      {lien && <button type="button" aria-label={nomAction(l.rattacher, it.titre)} onClick={() => setARattacher({ item: it, lien })} className={LIEN}>{l.rattacher}</button>}
    </>
  }
  const bascule = (actif: boolean, bord: string) => `min-h-10 px-4 py-2 pointer-coarse:min-h-11 ${bord} ${actif ? 'bg-ebios-700 text-white' : 'text-gray-700 hover:bg-gray-50'}`

  return (
    <div>
      {/* En-tête */}
      <EnTetePage titre={t.plansActions.title} sousTitre={<p className="max-w-3xl">{t.plansActions.subtitle}</p>}
        actions={avecContenu && (
          <a href={`/api/actions/export${filtresUrl ? `?${filtresUrl}` : ''}`} download title={l.exporterAide} className="btn-secondary inline-flex min-h-10 items-center gap-2 text-sm pointer-coarse:min-h-11">
            <Download size={16} aria-hidden="true" />{l.exporter}
          </a>
        )} />

      {/* G5a : Toutes / Mes actions (état dans l'URL). */}
      <div className="mb-6 flex flex-wrap gap-3">
      <div role="group" aria-label={m.vue} className="inline-flex rounded-lg border border-gray-300 bg-white text-sm font-medium">
        <button type="button" aria-pressed={!mine} onClick={() => liste.definir({ mine: null })}
          className={bascule(!mine, 'rounded-l-lg')}>{m.toutes}</button>
        <button type="button" aria-pressed={mine} onClick={() => liste.definir({ mine: '1' })}
          className={bascule(mine, 'rounded-r-lg border-l border-gray-300')}>{m.miennes}</button>
      </div>
      {avecContenu && (
        <div role="group" aria-label={vues.vue} className="inline-flex rounded-lg border border-gray-300 bg-white text-sm font-medium">
          <button type="button" aria-pressed={!enFeuille} onClick={() => liste.definir({ vue: null })} className={bascule(!enFeuille, 'rounded-l-lg')}>{vues.liste}</button>
          <button type="button" aria-pressed={enFeuille} onClick={() => liste.definir({ vue: 'feuille' })} className={bascule(enFeuille, 'rounded-r-lg border-l border-gray-300')}>{vues.feuille}</button>
        </div>
      )}
      </div>

      {validations.length > 0 && (
        <section className="mb-6 rounded-lg border border-blue-200 bg-blue-50 px-4 py-3 text-base">
          <h2 className="font-semibold text-blue-900 dark:text-blue-100">{m.validations.replace('{n}', String(validations.length))}</h2>
          <ul className="mt-1 space-y-0.5">
            {validations.map((v) => (
              <li key={v.id} className="flex flex-wrap items-baseline gap-2">
                <span className="text-gray-800">{typesValidation[v.type] ?? v.type} — {v.libelle}</span>
                <span className="text-sm text-gray-600">{fmtDate(new Date(v.createdAt))}</span>
                <Link href={v.lien} className={LIEN}>{m.traiter}</Link>
              </li>
            ))}
          </ul>
        </section>
      )}

      {chargementInitial && <p role="status" className="rounded-lg border border-gray-200 bg-white px-3 py-8 text-center text-gray-600">{t.pagination.chargement}</p>}
      {aucuneAction && (
        <div role="status" className="rounded-lg border border-gray-200 bg-white px-3 py-8 text-center text-gray-600">
          <Illustration id="V7" />
          <p>{mine ? m.aucuneAttribuee : t.plansActions.aucuneAction}</p>
        </div>
      )}

      {avecContenu && <>
      {/* Compteurs */}
      <dl className="mb-6 flex flex-wrap gap-x-10 gap-y-3">
        {[
          { nom: t.plansActions.kpiTotal, valeur: summary?.total ?? '—' },
          { nom: t.plansActions.kpiRetard, valeur: summary?.enRetard ?? '—' },
          { nom: t.plansActions.kpiAvancement, valeur: summary ? `${summary.tauxAvancement}%` : '—' },
        ].map(k => (
          <div key={k.nom} className="flex flex-col-reverse">
            <dt className="text-sm text-gray-600">{k.nom}</dt>
            <dd className="text-2xl font-bold tabular-nums text-gray-900">{k.valeur}</dd>
          </div>
        ))}
      </dl>

      {/* Alerte actions orphelines (non rattachées à une source) */}
      {orphanCount > 0 && (
        <button type="button" onClick={() => liste.definir({ origine: 'orpheline' })}
          className="mb-4 flex min-h-11 w-full items-center gap-2 rounded-lg border border-gray-300 bg-white px-4 py-2 text-left text-base text-gray-900 hover:bg-gray-50">
          <span aria-hidden="true">⚠</span>
          <span>{t.plansActions.orphanAlert.replace('{n}', String(orphanCount))}</span>
        </button>
      )}

      {/* Recherche toujours visible ; facettes alignées sur une grille, repliées sur téléphone et dans la feuille de route. */}
      <div className="mb-4 space-y-3">
        <div className="flex flex-wrap items-center gap-3">
          <input value={liste.recherche} onChange={(e) => liste.setRecherche(e.target.value)} type="search" placeholder={t.plansActions.searchPh} aria-label={t.plansActions.searchPh}
            className={`${champ} min-w-0 flex-1 sm:max-w-md`} />
          <button type="button" aria-expanded={filtresOuverts} aria-controls={filtresId} onClick={() => setFiltresOuverts(o => !o)}
            className={`btn-secondary inline-flex min-h-10 items-center gap-2 text-sm pointer-coarse:min-h-11 ${enFeuille ? '' : 'sm:hidden'}`}>
            <ListFilter size={16} aria-hidden="true" /> {t.filtres.title}
          </button>
          {hasFilter && <button type="button" onClick={clearAll} className={LIEN}>{t.plansActions.clear}</button>}
        </div>
        <div id={filtresId} className={`grid items-start gap-3 sm:grid-cols-2 lg:grid-cols-4 ${filtresOuverts ? '' : enFeuille ? 'hidden' : 'max-sm:hidden'}`}>
        {entitesRef.length > 0 && (
          <div className={`${etiquette} [&_select]:min-h-10 [&_select]:w-full [&_select]:rounded-lg [&_select]:px-3 [&_select]:text-base [&_select]:font-normal`}>
            <span>{t.entites.filtre.label}</span>
            <FiltreEntite entites={entitesRef} valeur={filtreEntite.id} sousEntites={filtreEntite.sous} onChange={(id, sous) => liste.definir({ entite: id || null, sousEntites: sous ? null : '0' })} />
          </div>
        )}
        <label className={etiquette}>
          <span>{t.plansActions.filterOrigine}</span>
          <select value={origine} onChange={(e) => liste.definir({ origine: e.target.value })}
            className={champ}>
            <option value="">{t.plansActions.filterAll}</option>
            {ACTION_ORIGINES.map((o) => <option key={o} value={o}>{t.plansActions.origines[o]}</option>)}
          </select>
        </label>
        <label className={etiquette}>
          <span>{t.plansActions.filterCategorie}</span>
          <select value={categorie} onChange={(e) => liste.definir({ categorie: e.target.value })}
            className={champ}>
            <option value="">{t.plansActions.filterAll}</option>
            {ACTION_CATEGORIES.map((c) => <option key={c} value={c}>{libelleCategorie(c)}</option>)}
          </select>
        </label>
        {montrerFacetteAxe && (
          <label className={etiquette}>
            <span>{t.plansActions.filterAxe}</span>
            <select value={axe} onChange={(e) => liste.definir({ axe: e.target.value })}
              className={champ}>
              <option value="">{t.plansActions.filterAll}</option>
              <option value={AXE_NON_RATTACHE}>{t.plansActions.axeAucun}</option>
              {axesFacette.map((a) => <option key={a.axeId} value={a.axeId}>{libelleAxe(a)}</option>)}
            </select>
          </label>
        )}
        <label className={etiquette}>
          <span>{t.plansActions.filterPriorite}</span>
          <select value={priorite} onChange={(e) => liste.definir({ priorite: e.target.value })}
            className={champ}>
            <option value="">{t.plansActions.filterAll}</option>
            {ACTION_PRIORITES.map((p) => <option key={p} value={p}>{t.plansActions.priorites[p]}</option>)}
          </select>
        </label>
        <label className={etiquette}>
          <span>{t.plansActions.filterStatut}</span>
          <select value={statut} onChange={(e) => liste.definir({ statut: e.target.value })}
            className={champ}>
            <option value="">{t.plansActions.filterAll}</option>
            {(['A_FAIRE', 'EN_COURS', 'FAIT', 'EN_RETARD'] as const).map((s) => (
              <option key={s} value={s}>{t.plansActions.statuts[s]}</option>
            ))}
          </select>
        </label>
        <label className={etiquette}>
          <span>{t.plansActions.filterEcheance}</span>
          <select value={echeance} onChange={(e) => liste.definir({ echeance: e.target.value, filtre: null })}
            className={champ}>
            <option value="">{t.plansActions.filterAll}</option>
            <option value="retard">{t.plansActions.echeanceRetard}</option>
            <option value="semaine">{t.plansActions.echeanceSemaine}</option>
            <option value="mois">{t.plansActions.echeanceMois}</option>
            <option value="sans">{t.plansActions.echeanceSans}</option>
          </select>
        </label>
        <label className={etiquette}>
          <span>{t.plansActions.filterPorteur}</span>
          <input value={porteurSaisi} onChange={(e) => saisirPorteur(e.target.value)} type="text"
            className={champ} />
        </label>
        </div>
      </div>

      <p className="mb-2 text-sm text-gray-600">
        {t.plansActions.resultCount.replace('{n}', String(liste.pagination?.total ?? visibles.length)).replace('{total}', String(summary?.total ?? visibles.length))}
      </p>

      {enFeuille ? <FeuilleRouteActions filtres={filtresUrl} version={version} onOuvrir={orgId ? setFicheId : undefined} /> : <>
      {/* Lecture compacte : les informations déterminantes restent visibles sans
          défilement horizontal sur téléphone. */}
      <div data-testid="actions-mobile-list" className="space-y-2 md:hidden">
        {!chargementInitial && visibles.length === 0 && <div className="rounded-lg border border-gray-200 bg-white px-3 py-8 text-center text-gray-600"><Illustration id={liste.filtree ? 'V12' : 'V7'} />{t.plansActions.empty}</div>}
        {visibles.map(it => {
          const eff = effectiveStatut(it, now)
          const isOrphan = it.origine === 'orpheline'
          const editing = editId === it.sourceId && isOrphan
          return <div key={it.id} className="card p-4">
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0"><div className="font-semibold text-gray-900 wrap-break-word">{it.titre}</div>{it.description && <div className="mt-0.5 text-sm text-gray-600 line-clamp-2">{it.description}</div>}<AxesChips axes={it.axes} libelle={libelleAxe} /></div>
              <span className={`shrink-0 rounded-full px-2 py-0.5 text-sm ${PRIORITE_STYLE[it.priorite]}`}>{t.plansActions.priorites[it.priorite]}</span>
            </div>
            <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1.5 text-sm">
              <OriginesAction origine={it.origine} origines={it.origines} />
              {isFamilleRisqueTic(it.familleRisqueTic) && <span className="text-gray-700">{libelleCategorie(it.familleRisqueTic)}</span>}
              <span className={`rounded-full px-2 py-0.5 ${STATUT_STYLE[eff]}`}>{t.plansActions.statuts[eff]}</span>
              <span className="text-gray-700">{it.porteur ?? t.plansActions.sansPorteur}</span>
              <span className="text-gray-700">{fmtDate(it.echeance)}</span>
              <BadgeRetard it={it} />
              {badgeAjustements(it)}{orgId && renvoi(it)}
            </div>
            <div className="mt-3 flex flex-wrap items-center gap-x-5 gap-y-1">
              {acces(it)}
              {axesRattachables.length > 0 && <RattacherAxeMenu action={it} axes={axesRattachables} onRattache={liste.recharger} />}
            </div>
            {editing && orgId && <div className="mt-3 border-t border-gray-100 pt-3"><PlanActionEditor orgId={orgId} action={{ id: it.sourceId, titre: it.titre, porteur: it.porteur, echeance: it.echeance ? it.echeance.toISOString() : null, priorite: it.priorite, statut: it.statut }} onSaved={() => { setEditId(null); liste.recharger() }} onCancel={() => setEditId(null)} /></div>}
          </div>
        })}
      </div>

      {/* Table complète à partir de la tablette. */}
      <div data-testid="actions-desktop-table" className="card hidden overflow-x-auto md:block">
        <table className="w-full text-base">
          <thead>
            <tr className="border-b border-gray-200 text-left text-sm text-gray-600">
              <ColumnMenu label={t.plansActions.colTitre} sortKey="titre" sort={sort} onSortCycle={onSort} onSortDir={onSortDir} onSortClear={() => definirTri(null)} />
              <ColumnMenu label={t.plansActions.colOrigine} sortKey="origine" sort={sort} onSortCycle={onSort} onSortDir={onSortDir} onSortClear={() => definirTri(null)}
                values={distinctFor('origine')} allowed={allowedFor('origine')} onToggle={onColToggle} onOnly={onColOnly} onClearFilter={onColClear} />
              <ColumnMenu label={t.plansActions.colPorteur} sortKey="porteur" sort={sort} onSortCycle={onSort} onSortDir={onSortDir} onSortClear={() => definirTri(null)}
                values={distinctFor('porteur')} allowed={allowedFor('porteur')} onToggle={onColToggle} onOnly={onColOnly} onClearFilter={onColClear} />
              <ColumnMenu label={t.plansActions.colPriorite} sortKey="priorite" sort={sort} onSortCycle={onSort} onSortDir={onSortDir} onSortClear={() => definirTri(null)}
                values={distinctFor('priorite')} allowed={allowedFor('priorite')} onToggle={onColToggle} onOnly={onColOnly} onClearFilter={onColClear} />
              <ColumnMenu label={t.plansActions.colStatut} sortKey="statut" sort={sort} onSortCycle={onSort} onSortDir={onSortDir} onSortClear={() => definirTri(null)}
                values={distinctFor('statut')} allowed={allowedFor('statut')} onToggle={onColToggle} onOnly={onColOnly} onClearFilter={onColClear} />
              <ColumnMenu label={t.plansActions.colEcheance} sortKey="echeance" sort={sort} onSortCycle={onSort} onSortDir={onSortDir} onSortClear={() => definirTri(null)} />
              <th className="px-3 py-3 font-medium"><span className="sr-only">{f.ouvrir}</span></th>
            </tr>
          </thead>
          <tbody>
            {!chargementInitial && visibles.length === 0 && (
              <tr><td colSpan={7} className="px-3 py-8 text-center text-gray-600"><Illustration id={liste.filtree ? 'V12' : 'V7'} />{t.plansActions.empty}</td></tr>
            )}
            {visibles.map((it) => {
              const eff = effectiveStatut(it, now)
              const isOrphan = it.origine === 'orpheline'
              const editing = editId === it.sourceId && isOrphan
              return (
                <Fragment key={it.id}>
                <tr className="border-b border-gray-200 last:border-0 align-top hover:bg-gray-50">
                  <td className="px-3 py-3 text-gray-900 max-w-md">
                    <div className="font-semibold">{it.titre}</div>
                    {it.description && <div className="text-sm text-gray-600 line-clamp-2">{it.description}</div>}
                    <AxesChips axes={it.axes} libelle={libelleAxe} />
                    <div className="mt-1 empty:hidden">{badgeAjustements(it)}{orgId && renvoi(it)}</div>
                  </td>
                  <td className="px-3 py-3">
                    <OriginesAction origine={it.origine} origines={it.origines} />
                    {/* Famille TIC seulement si elle est connue : la catégorie déduite répéterait l'origine. */}
                    {isFamilleRisqueTic(it.familleRisqueTic) && <div className="mt-0.5 text-sm text-gray-600">{libelleCategorie(it.familleRisqueTic)}</div>}
                  </td>
                  <td className="px-3 py-3 text-gray-700">{it.porteur ?? <span className="text-gray-600">{t.plansActions.sansPorteur}</span>}</td>
                  <td className="px-3 py-3">
                    <span className={`inline-block whitespace-nowrap rounded-full px-2 py-0.5 text-sm ${PRIORITE_STYLE[it.priorite]}`}>
                      {t.plansActions.priorites[it.priorite]}
                    </span>
                  </td>
                  <td className="px-3 py-3">
                    <span className={`inline-block whitespace-nowrap rounded-full px-2 py-0.5 text-sm ${STATUT_STYLE[eff]}`}>
                      {t.plansActions.statuts[eff]}
                    </span>
                  </td>
                  <td className="px-3 py-3 text-gray-700 whitespace-nowrap">{fmtDate(it.echeance)}<BadgeRetard it={it} /></td>
                  <td className="px-3 py-3 whitespace-nowrap">
                    <div className="flex flex-col items-start gap-1">
                    {acces(it)}
                    {axesRattachables.length > 0 && <RattacherAxeMenu action={it} axes={axesRattachables} onRattache={liste.recharger} />}
                    </div>
                  </td>
                </tr>
                {editing && orgId && (
                  <tr className="border-b border-gray-200 bg-gray-50">
                    <td colSpan={7} className="px-3 py-3">
                      <PlanActionEditor orgId={orgId}
                        action={{ id: it.sourceId, titre: it.titre, porteur: it.porteur, echeance: it.echeance ? it.echeance.toISOString() : null, priorite: it.priorite, statut: it.statut }}
                        onSaved={() => { setEditId(null); liste.recharger() }}
                        onCancel={() => setEditId(null)} />
                    </td>
                  </tr>
                )}
                </Fragment>
              )
            })}
          </tbody>
        </table>
      </div>
      <Pagination pagination={liste.pagination} onPage={(page) => liste.definir({ page })} onTaille={(taille) => liste.definir({ taille })} />
      </>}
      </>}

      {ficheId && orgId && <FicheAction orgId={orgId} planId={ficheId} onClose={() => setFicheId(null)} onChange={relire} />}
      {aRattacher && orgId && (
        <RattacherAction orgId={orgId} item={aRattacher.item} lien={aRattacher.lien} onClose={() => setARattacher(null)} onRattache={() => { setARattacher(null); relire() }} />
      )}
    </div>
  )
}

/** Axes stratégiques rattachés à une action : puces compactes (titre d'axe tronqué), stratégie en infobulle. */
function AxesChips({ axes, libelle }: { axes?: AxeRattache[]; libelle: (a: AxeRattache) => string }) {
  if (!axes?.length) return null
  return (
    <div className="mt-1 flex flex-wrap gap-1">
      {axes.map((a) => <span key={a.axeId} title={libelle(a)} className="inline-block max-w-[16rem] truncate rounded-sm border border-gray-300 px-2 py-0.5 text-sm text-gray-700">{a.axeTitre}</span>)}
    </div>
  )
}
